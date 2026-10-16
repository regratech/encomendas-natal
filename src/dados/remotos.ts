import type { Acesso, CadastroPendenteDoGoogle, EstadoDaSessao, PapelDaConta, ResultadoDeEntrar } from '@/autenticacao/acesso';
import { areaDoCaminho, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { ErroSemConta } from '@/dominio/erros';
import type { ContaDaEquipe } from '@/dominio/usuarios';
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

async function pedir(buscar: Buscar, endereco: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  let resposta: Response;
  try {
    resposta = await buscar(
      endereco,
      corpo === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) },
    );
  } catch {
    throw new Error(SEM_CONEXAO);
  }
  return lerResposta(resposta);
}

export const MENSAGEM_ENVIO_FALHOU = 'Não Foi Possível Enviar o Arquivo. Tente de Novo.';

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
    // o endereço da própria API leva o cookie da sessão; o do Storage, não precisa
    const mandar = destino.url.startsWith('/') ? buscar : buscarPadrao;
    let resposta: Response;
    try {
      resposta = await mandar(destino.url, { method: 'PUT', headers: { ...(destino.url.startsWith('/') && cabecalhos), ...destino.cabecalhos }, body: bytes });
    } catch {
      throw new Error(MENSAGEM_ENVIO_FALHOU);
    }
    if (!resposta.ok) {
      if (destino.url.startsWith('/')) await lerResposta(resposta);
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
 * Os mesmos repositórios, mas guardados no servidor local (todos os navegadores e o celular veem os mesmos dados).
 * Qualquer `grupo.metodo(...)` vira `POST {base}/repositorio` com `{ grupo, metodo, args }`: um método novo em
 * `Repositorios` funciona sem mudar nada aqui nem no servidor.
 */
export function criarRepositoriosRemotos(base = '/api', buscar: Buscar = buscarPadrao): Repositorios {
  const chamar = async (grupo: string, metodo: string, args: unknown[]) => {
    // JSON troca `undefined` por `null` dentro de listas: argumentos opcionais vazios do fim não vão
    const enviados = [...args];
    while (enviados.length && enviados[enviados.length - 1] === undefined) enviados.pop();
    // a área da tela que pede (ADM, equipe ou cliente): o servidor usa só a sessão dela (também nos envios de arquivo)
    const caminho = globalThis.location?.pathname;
    const daArea: Record<string, string> = caminho ? { [CABECALHO_DA_AREA]: areaDoCaminho(caminho) } : {};
    const comEnvios = (await enviarArquivos(enviados, base, buscar, daArea)) as unknown[];
    const corpo = await pedir(buscar, `${base}/repositorio`, { grupo, metodo, args: comEnvios }, daArea);
    return corpo.vazio ? undefined : corpo.resultado;
  };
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

/** Número que muda a cada gravação no servidor. */
export async function versaoDoServidor(base = '/api', buscar: Buscar = buscarPadrao): Promise<number> {
  const corpo = await pedir(buscar, `${base}/versao`);
  return Number(corpo.versao);
}

/** Envia os dados antigos de um navegador; o servidor só guarda as chaves que ainda não tem. Devolve as que entraram. */
export async function enviarDadosAntigos(dados: Record<string, string>, base = '/api', buscar: Buscar = buscarPadrao): Promise<string[]> {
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
  if (typeof corpo.url !== 'string' || !/^https:\/\//.test(corpo.url)) throw new ErroDeAcesso('Não Foi Possível Abrir o Google Agora. Tente de Novo.');
  return corpo.url;
}

export function criarAcessoRemoto(base = '/api', buscar: Buscar = buscarPadrao): Acesso {
  const sessao = (caminho: string, corpo?: unknown) => pedir(buscar, `${base}/sessao${caminho}`, corpo);
  return {
    estado: async () => {
      const corpo = await sessao('');
      return {
        adm: corpo.adm === true,
        ...(typeof corpo.nomeDoAdm === 'string' && corpo.nomeDoAdm ? { nomeDoAdm: corpo.nomeDoAdm } : {}),
        equipe: (corpo.equipe as ContaDaEquipe | null) ?? null,
        cliente: (corpo.cliente as Conta | null) ?? null,
      } satisfies EstadoDaSessao;
    },
    entrar: async (email, senha, voltar, lembrar) =>
      resultadoDeEntrar(await sessao('/entrar', { email, senha, ...(voltar && { voltar }), ...(lembrar !== undefined && { lembrar }) })),
    googleDisponivel: async () => (await sessao('/google')).disponivel === true,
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
      return { papel, ...(typeof corpo.erro === 'string' && { aviso: corpo.erro }) };
    },
    sair: async (tipo) => {
      await sessao('/sair', { tipo });
    },
  };
}
