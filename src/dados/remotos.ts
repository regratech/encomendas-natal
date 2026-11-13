import { abaAtual, comAbaNoEndereco, entradaDaAbaDeOrigem, prepararAba } from '@/autenticacao/aba';
import type { Acesso, BuffetDaPlataforma, CadastroPendenteDoGoogle, ContaDeOutraAba, EstadoDaSessao, PapelDaConta, ResultadoDeEntrar } from '@/autenticacao/acesso';
import { areaDoCaminho, CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { ErroSemConta } from '@/dominio/erros';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import { baseDaApi, naApiDestaLoja } from './base-da-api';
import { ErroDeAcesso, ErroForaDeVenda, type Conta, type Repositorios } from './repositorios';

export type Buscar = (endereco: string, opcoes?: RequestInit) => Promise<Response>;

const SEM_CONEXAO = 'Sem conexão com o sistema. Confira se o computador da loja está ligado e na mesma rede.';
const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

/** A sessão acabou (venceu, a conta foi desativada ou alguém saiu): é preciso entrar de novo. */
export class ErroDeSessao extends ErroDeAcesso {}

const aoPerder = new Set<() => void>();
/** Avisa quando o servidor responde que a sessão acabou (as telas voltam para o acesso certo). Devolve como parar. */
export function aoPerderASessao(avisar: () => void): () => void {
  aoPerder.add(avisar);
  return () => void aoPerder.delete(avisar);
}

/**
 * Lê a resposta da API. Os erros das regras voltam com o mesmo tipo e a mesma mensagem: produto fora de venda como
 * `ErroForaDeVenda`; um erro de acesso (ex.: "E-mail ou senha incorretos.") como `ErroDeAcesso`. Sem sessão (401),
 * `ErroDeSessao`, e quem escuta `aoPerderASessao` fica sabendo (também numa recusa por falta de permissão, 403).
 */
async function lerResposta(resposta: Response): Promise<Record<string, unknown>> {
  const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (resposta.ok) return corpo;
  if (corpo.foraDeVenda) throw new ErroForaDeVenda();
  const mensagem = typeof corpo.erro === 'string' ? corpo.erro : `O sistema não respondeu (${resposta.status}).`;
  if (resposta.status === 401 && corpo.sessao) {
    for (const avisar of [...aoPerder]) avisar();
    throw new ErroDeSessao(mensagem);
  }
  // sem permissão (ex.: a sessão do administrador acabou, mas a do cliente segue no mesmo navegador): as telas
  // perguntam de novo quem entrou, e a área que perdeu o acesso volta para a tela de entrar
  if (resposta.status === 403) for (const avisar of [...aoPerder]) avisar();
  if (corpo.semConta) throw new ErroSemConta(mensagem);
  throw corpo.acesso ? new ErroDeAcesso(mensagem) : new Error(mensagem);
}

/**
 * O que toda tela manda ao servidor (16/10/2026): a área da tela (pelo caminho da página) e a vaga da aba (as sessões
 * são da aba, ver `autenticacao/aba.ts`). Fora do navegador, nada.
 */
export function cabecalhosDaTela(caminho: string | undefined = globalThis.location?.pathname): Record<string, string> {
  const aba = abaAtual();
  return { ...(caminho && { [CABECALHO_DA_AREA]: areaDoCaminho(caminho) }), ...(aba && { [CABECALHO_DA_ABA]: aba }) };
}

async function pedir(buscar: Buscar, endereco: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  let resposta: Response;
  try {
    resposta = await buscar(
      endereco,
      corpo === undefined
        ? Object.keys(cabecalhos).length
          ? { headers: cabecalhos }
          : undefined
        : { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) },
    );
  } catch {
    throw new Error(SEM_CONEXAO);
  }
  return lerResposta(resposta);
}

export const MENSAGEM_ENVIO_FALHOU = 'Não foi possível enviar o arquivo. Tente novamente.';

/**
 * Um arquivo (data URL) que a tela pôs nos argumentos vai DIRETO para o Storage antes da chamada (16/10/2026: a Vercel
 * aceita no máximo 4,5 MB por pedido). O servidor dá um endereço curto e assinado (`POST /api/envios`, conferindo quem
 * é, o tipo e o tamanho), o arquivo vai para lá, e no lugar dele segue só a referência `envio:<id>`. O servidor confere
 * o arquivo de novo antes de gravar (`server/envios.ts`).
 */
async function enviarArquivos(valor: unknown, base: string, buscar: Buscar, cabecalhos: Record<string, string> = {}): Promise<unknown> {
  if (typeof valor === 'string') {
    const achado = /^data:([^;,]+);base64,/.exec(valor.slice(0, 200));
    if (!achado) return valor;
    const binario = atob(valor.slice(achado[0].length));
    const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
    const destino = (await pedir(buscar, `${base}/envios`, { tipo: achado[1], tamanho: bytes.length }, cabecalhos)) as { referencia?: string; url?: string; cabecalhos?: Record<string, string> };
    if (!destino.referencia || !destino.url) throw new Error(MENSAGEM_ENVIO_FALHOU);
    // o endereço da própria API vem como `/api/...`: vai para a API da loja desta aba (a loja aberta pela barra)
    const url = naApiDestaLoja(destino.url);
    // o endereço da própria API leva o cookie da sessão; o do Storage, não precisa
    const mandar = url.startsWith('/') ? buscar : buscarPadrao;
    let resposta: Response;
    try {
      resposta = await mandar(url, { method: 'PUT', headers: { ...(url.startsWith('/') && cabecalhos), ...destino.cabecalhos }, body: bytes });
    } catch {
      throw new Error(MENSAGEM_ENVIO_FALHOU);
    }
    if (!resposta.ok) {
      if (url.startsWith('/')) await lerResposta(resposta);
      throw new Error(MENSAGEM_ENVIO_FALHOU);
    }
    return destino.referencia;
  }
  if (Array.isArray(valor)) return Promise.all(valor.map((v) => enviarArquivos(v, base, buscar, cabecalhos)));
  if (valor && typeof valor === 'object') {
    const pares = await Promise.all(Object.entries(valor).map(async ([k, v]) => [k, await enviarArquivos(v, base, buscar, cabecalhos)] as const));
    return Object.fromEntries(pares);
  }
  return valor;
}

/**
 * O mesmo envio direto ao Storage para as rotas próprias (os anexos dos avisos, 11/11/2026): cada data URL dentro de
 * `valor` sobe antes e vira a referência `envio:<id>`.
 */
export const subirArquivos = (valor: unknown, buscar: Buscar = buscarPadrao): Promise<unknown> => enviarArquivos(valor, baseDaApi(), buscar, cabecalhosDaTela());

/**
 * Vários buffets, F4: na aba que entrou em outro buffet, os endereços das fotos, dos vídeos, dos comprovantes e das
 * imagens das embalagens (`/api/midia/...`, pedidos pelo navegador sem o cabeçalho da aba) levam a vaga da aba; fora
 * disso, nada muda. Na loja aberta pela barra (03/11/2026), esses endereços passam a ser os da API dela.
 */
function comAbaNasMidias(valor: unknown): unknown {
  // e os da biblioteca dos modelos (12/11/2026: a Administração geral › Modelos festa salva)
  if (typeof valor === 'string') return valor.startsWith('/api/midia/') || valor.startsWith('/api/plataforma/biblioteca/midia/') ? comAbaNoEndereco(naApiDestaLoja(valor)) : valor;
  if (Array.isArray(valor)) return valor.map(comAbaNasMidias);
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, comAbaNasMidias(v)]));
  return valor;
}

/**
 * Os mesmos repositórios, mas guardados no servidor local (todos os navegadores e o celular veem os mesmos dados).
 * Qualquer `grupo.metodo(...)` vira `POST {base}/repositorio` com `{ grupo, metodo, args }`: um método novo em
 * `Repositorios` funciona sem mudar nada aqui nem no servidor.
 */
export function criarRepositoriosRemotos(base?: string, buscar: Buscar = buscarPadrao): Repositorios {
  // a API da loja desta aba, lida a cada pedido (a loja aberta pela barra, 03/11/2026)
  const raiz = () => base ?? baseDaApi();
  const chamar = async (grupo: string, metodo: string, args: unknown[]) => {
    // JSON troca `undefined` por `null` dentro de listas: argumentos opcionais vazios do fim não vão
    const enviados = [...args];
    while (enviados.length && enviados[enviados.length - 1] === undefined) enviados.pop();
    // a área da tela que pede e a vaga da aba: o servidor usa só a sessão delas (também nos envios de arquivo)
    const daArea = cabecalhosDaTela();
    const comEnvios = (await enviarArquivos(enviados, raiz(), buscar, daArea)) as unknown[];
    const pedido = { grupo, metodo, args: comEnvios };
    // a mesma leitura já a caminho (duas consultas da tela pedem a mesma coisa ao mesmo tempo): vai uma vez só
    const chave = LEITURAS.test(metodo) ? JSON.stringify([pedido, daArea]) : undefined;
    const aCaminho = chave === undefined ? undefined : leiturasACaminho.get(chave);
    if (aCaminho) {
      const corpo = await aCaminho;
      // cada consulta recebe a sua cópia (uma nunca mexe no que a outra recebeu)
      return corpo.vazio ? undefined : comAbaNasMidias(structuredClone(corpo.resultado));
    }
    const resposta = pedir(buscar, `${raiz()}/repositorio`, pedido, daArea);
    if (chave !== undefined) {
      leiturasACaminho.set(chave, resposta);
      void resposta.catch(() => undefined).finally(() => leiturasACaminho.delete(chave));
    }
    const corpo = await resposta;
    // a gravação devolve a versão nova: é desta tela (o vigia da versão não relê tudo por causa dela)
    if (typeof corpo.versao === 'number') for (const avisar of [...aoGravar]) avisar(corpo.versao);
    return corpo.vazio ? undefined : comAbaNasMidias(corpo.resultado);
  };
  const leiturasACaminho = new Map<string, Promise<Record<string, unknown>>>();
  const grupos = new Map<string, Record<string, (...args: unknown[]) => Promise<unknown>>>();
  return new Proxy({} as Repositorios, {
    get(_alvo, grupo) {
      if (typeof grupo !== 'string' || grupo === 'then') return undefined; // não é uma promessa
      if (!grupos.has(grupo)) {
        const metodos = new Proxy({} as Record<string, (...args: unknown[]) => Promise<unknown>>, {
          get: (_m, metodo) =>
            typeof metodo !== 'string' || metodo === 'then' ? undefined : (...args: unknown[]) => chamar(grupo, metodo, args),
        });
        grupos.set(grupo, metodos);
      }
      return grupos.get(grupo);
    },
  });
}

/**
 * Os métodos que só leem (nenhum grava nada): duas chamadas iguais ao mesmo tempo viram um pedido só ao servidor
 * (análise de desempenho de 28/10/2026: a tela de Produtos pedia `receitas.listar` duas vezes, por duas consultas).
 */
const LEITURAS = /^(listar|obter|faltas|movimentacoes|ligado)$/;

const aoGravar = new Set<(versao: number) => void>();
/**
 * Avisa a cada gravação feita por ESTA tela, com a versão geral logo depois dela (o servidor devolve junto). Devolve
 * como parar.
 */
export function aoGravarNoServidor(avisar: (versao: number) => void): () => void {
  aoGravar.add(avisar);
  return () => void aoGravar.delete(avisar);
}

/** Número que muda a cada gravação no servidor. */
export async function versaoDoServidor(base = baseDaApi(), buscar: Buscar = buscarPadrao): Promise<number> {
  // a vaga da aba vai junto: a aba que entrou em outro buffet pergunta pela versão dele (F4)
  const corpo = await pedir(buscar, `${base}/versao`, undefined, cabecalhosDaTela());
  return Number(corpo.versao);
}

/** Envia os dados antigos de um navegador; o servidor só guarda as chaves que ainda não tem. Devolve as que entraram. */
export async function enviarDadosAntigos(dados: Record<string, string>, base = baseDaApi(), buscar: Buscar = buscarPadrao): Promise<string[]> {
  const corpo = await pedir(buscar, `${base}/migrar`, { dados });
  return Array.isArray(corpo.importadas) ? (corpo.importadas as string[]) : [];
}

/**
 * Entrar e sair pelo servidor: ele confere o acesso e devolve um cookie de sessão (HttpOnly, que as telas nem leem). A
 * partir daí o servidor sabe quem é cada um em todo pedido; o que a tela manda como "quem sou eu" não vale.
 */
const resultadoDeEntrar = (corpo: Record<string, unknown>): ResultadoDeEntrar => ({
  papel: corpo.papel as PapelDaConta,
  destino: typeof corpo.destino === 'string' ? corpo.destino : '/',
});

/** O endereço do Google que o servidor devolveu (só `https://`: a tela nunca é levada a outro tipo de endereço). */
function enderecoDoGoogle(corpo: Record<string, unknown>): string {
  if (typeof corpo.url !== 'string' || !/^https:\/\//.test(corpo.url)) throw new ErroDeAcesso('Não foi possível abrir o Google agora. Tente novamente.');
  return corpo.url;
}

const dentroDoBuffet = (v: unknown): v is BuffetDaPlataforma =>
  !!v && typeof v === 'object' && typeof (v as BuffetDaPlataforma).id === 'string' && typeof (v as BuffetDaPlataforma).nome === 'string';

export function criarAcessoRemoto(base?: string, buscar: Buscar = buscarPadrao): Acesso {
  // a área e a vaga da aba vão junto (`tela`: o caminho da tela, quando não é o endereço da aba agora)
  const sessao = (caminho: string, corpo?: unknown, tela?: string) => pedir(buscar, `${base ?? baseDaApi()}/sessao${caminho}`, corpo, cabecalhosDaTela(tela));
  /** A aba duplicada (vaga nova) passa a usar as sessões da aba de onde veio, uma vez. */
  let herdadaUsada = false;
  return {
    estado: async (caminho) => {
      const herdada = await prepararAba();
      if (herdada && !herdadaUsada) {
        herdadaUsada = true;
        await sessao('/usar', { de: herdada, todas: true }).catch(() => undefined);
      }
      // aberta por "Sua vitrine › Abrir" dentro de outro buffet: leva a entrada da aba de origem, uma vez
      const deOrigem = entradaDaAbaDeOrigem();
      if (deOrigem) await sessao('/usar', { de: deOrigem, entrada: true }).catch(() => undefined);
      const corpo = await sessao('', undefined, caminho);
      const contas = Array.isArray(corpo.contas) ? (corpo.contas as ContaDeOutraAba[]) : [];
      return {
        adm: corpo.adm === true,
        ...(typeof corpo.nomeDoAdm === 'string' && corpo.nomeDoAdm ? { nomeDoAdm: corpo.nomeDoAdm } : {}),
        equipe: (corpo.equipe as ContaDaEquipe | null) ?? null,
        cliente: (corpo.cliente as Conta | null) ?? null,
        ...(contas.length > 1 && { contas }),
        ...(corpo.outrosBuffets === true && { outrosBuffets: true }),
        ...(corpo.produtosFestasalva === true && { produtosFestasalva: true }),
        ...(dentroDoBuffet(corpo.dentroDoBuffet) && { dentroDoBuffet: corpo.dentroDoBuffet as BuffetDaPlataforma }),
        raiz: corpo.raiz === true,
        ...(typeof corpo.enderecoDaVitrine === 'string' && corpo.enderecoDaVitrine && { enderecoDaVitrine: corpo.enderecoDaVitrine }),
        // só um caminho do próprio site (`/<nome>`): a tela nunca é levada a outro endereço
        ...(typeof corpo.enderecoNovo === 'string' && /^\/[a-z0-9-]+$/.test(corpo.enderecoNovo) && { enderecoNovo: corpo.enderecoNovo }),
      } satisfies EstadoDaSessao;
    },
    linkDoNome: async (nome) => {
      const corpo = await pedir(buscar, `${base ?? baseDaApi()}/buffet/link?nome=${encodeURIComponent(nome)}`, undefined, cabecalhosDaTela());
      return {
        muda: corpo.muda === true,
        ...(typeof corpo.endereco === 'string' && { endereco: corpo.endereco }),
        ...(typeof corpo.erro === 'string' && { erro: corpo.erro }),
      };
    },
    salvarNomeDoBuffet: async (nome) => {
      const corpo = await pedir(buscar, `${base ?? baseDaApi()}/buffet/nome`, { nome }, cabecalhosDaTela());
      return typeof corpo.ir === 'string' && /^\/[a-z0-9-]+$/.test(corpo.ir) ? { ir: corpo.ir } : {};
    },
    usarConta: async (de, caminho) => {
      await sessao('/usar', { de }, caminho);
    },
    entrar: async (email, senha, voltar, lembrar) =>
      resultadoDeEntrar(await sessao('/entrar', { email, senha, ...(voltar && { voltar }), ...(lembrar !== undefined && { lembrar }) })),
    googleDisponivel: async () => {
      const corpo = await sessao('/google');
      return corpo.oculto === true ? 'oculto' : corpo.disponivel === true;
    },
    entrarComGoogle: async (voltar) => enderecoDoGoogle(await sessao('/google/entrar', { ...(voltar && { voltar }) })),
    googlePendente: async () => {
      const corpo = await sessao('/google/pendente');
      return { email: String(corpo.email ?? ''), nome: String(corpo.nome ?? '') } satisfies CadastroPendenteDoGoogle;
    },
    concluirGoogle: async (dados) => resultadoDeEntrar(await sessao('/google/concluir', dados)),
    cancelarGoogle: async () => {
      await sessao('/google/cancelar', {});
    },
    entrarAdm: async (email, senha) => {
      try {
        await sessao('/adm', { email, senha });
        return true;
      } catch (erro) {
        if (erro instanceof ErroDeAcesso) return false;
        throw erro;
      }
    },
    entrarEquipe: async (login, senha) => (await sessao('/equipe', { login, senha })).equipe as ContaDaEquipe,
    entrarCliente: async (email, senha) => (await sessao('/cliente', { email, senha })).cliente as Conta,
    criarConta: async (dados) => (await sessao('/cliente/nova', dados)).cliente as Conta,
    esqueciASenha: async (email) => {
      await sessao('/esqueci', { email });
    },
    criarSenha: async (dados) => {
      const corpo = await sessao('/criar-senha', dados);
      const papel = typeof corpo.papel === 'string' ? (corpo.papel as PapelDaConta) : null;
      return { papel, ...(typeof corpo.erro === 'string' && { aviso: corpo.erro }), ...(typeof corpo.destino === 'string' && corpo.destino && { destino: corpo.destino }) };
    },
    sair: async (tipo) => {
      await sessao('/sair', { tipo });
    },
  };
}
