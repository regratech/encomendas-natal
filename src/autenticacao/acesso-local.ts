/**
 * O acesso dos testes de tela (repositórios locais): as sessões ficam guardadas no navegador, como eram antes do
 * servidor conferir quem entra. Só a preparação dos testes carrega este arquivo (`registrarAcessoLocal`); as telas
 * publicadas usam o acesso do servidor e nunca levam o acesso de teste do administrador.
 *
 * Igual ao servidor (16/10/2026), as sessões são da ABA (`aba.ts`): no `localStorage` ficam as sessões abertas no
 * navegador (como os cookies) e, para cada aba, qual delas a aba usa. Entrar ou sair numa aba não mexe nas outras; a
 * aba sem sessão da área usa a única aberta no navegador; com várias, a tela pergunta qual (`contas`).
 *
 *   encomendas:sessao-<tipo>          a última sessão aberta deste tipo no navegador (o '1' do administrador, o id da
 *                                     conta da equipe ou da cliente; os testes também gravam direto aqui)
 *   encomendas:sessoes-<tipo>         as outras sessões abertas deste tipo (lista)
 *   encomendas:sessao-<tipo>@<aba>    a sessão que a aba usa
 *   encomendas:sessao-equipe          a chave de antes (entregador ou cozinha, uma só): vira a sessão do perfil da conta
 */
import type { Conta, Repositorios } from '@/dados/repositorios';
import { areaDoCaminho, destinoDepoisDeEntrar } from '@/dominio/destinos';
import { ErroDeAcesso } from '@/dominio/erros';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOGIN_OU_SENHA, type ContaDaEquipe } from '@/dominio/usuarios';
import { abaAtual } from './aba';
import type { Acesso, ContaDeOutraAba, EstadoDaSessao, TipoDeSessao } from './acesso';

/**
 * O administrador dos testes (as telas com os repositórios locais e o servidor com o Supabase Auth de mentira). Não é
 * um acesso de verdade: desde a fase B1 o administrador é um usuário do Supabase Auth com o papel `adm`.
 */
export const ACESSO_ADM_DE_TESTE = { email: 'adm@teste.invalid', senha: 'adm-de-teste' } as const;
const ACESSO_ADM = ACESSO_ADM_DE_TESTE;

const TIPOS: readonly TipoDeSessao[] = ['adm', 'entregador', 'cozinha', 'cliente'];
const ULTIMA = (tipo: TipoDeSessao) => `encomendas:sessao-${tipo}`;
const OUTRAS = (tipo: TipoDeSessao) => `encomendas:sessoes-${tipo}`;
const DA_ABA = (tipo: TipoDeSessao, aba: string) => `encomendas:sessao-${tipo}@${aba}`;
/** A conta da equipe (entregador ou cozinha) de antes das sessões separadas: uma só por navegador. */
const CHAVE_ANTIGA_DA_EQUIPE = 'encomendas:sessao-equipe';
/** A referência de uma sessão aberta que nenhuma aba usa agora (só a chave do navegador): o próprio valor. */
const SEM_ABA = '~';

const aba = () => abaAtual() ?? '0';

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // sem localStorage: a sessão não fica guardada
  }
}
function apagar(chave: string) {
  try {
    localStorage.removeItem(chave);
  } catch {
    // nada guardado
  }
}
function lista(chave: string): string[] {
  try {
    const lida: unknown = JSON.parse(ler(chave) ?? '[]');
    return Array.isArray(lida) ? lida.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}
function chaves(): string[] {
  const todas: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) todas.push(k);
    }
  } catch {
    // sem localStorage
  }
  return todas;
}

/** As sessões deste tipo abertas no navegador (a última primeiro). */
const abertas = (tipo: TipoDeSessao) => [...new Set([ler(ULTIMA(tipo)), ...lista(OUTRAS(tipo))].filter((v): v is string => !!v))];

/** Mais uma sessão aberta deste tipo no navegador (a última). */
function abrirNoNavegador(tipo: TipoDeSessao, valor: string) {
  const ultima = ler(ULTIMA(tipo));
  const outras = lista(OUTRAS(tipo)).filter((v) => v !== valor);
  if (ultima && ultima !== valor) outras.push(ultima);
  gravar(ULTIMA(tipo), valor);
  if (outras.length) gravar(OUTRAS(tipo), JSON.stringify(outras));
  else apagar(OUTRAS(tipo));
}

/** A sessão deixa de estar aberta no navegador. */
function fecharNoNavegador(tipo: TipoDeSessao, valor: string) {
  const outras = lista(OUTRAS(tipo)).filter((v) => v !== valor);
  if (ler(ULTIMA(tipo)) === valor) {
    const proxima = outras.pop();
    if (proxima) gravar(ULTIMA(tipo), proxima);
    else apagar(ULTIMA(tipo));
  }
  if (outras.length) gravar(OUTRAS(tipo), JSON.stringify(outras));
  else apagar(OUTRAS(tipo));
}

/** As abas que usam esta sessão. */
const abasCom = (tipo: TipoDeSessao, valor: string) =>
  chaves()
    .filter((k) => k.startsWith(`${ULTIMA(tipo)}@`) && ler(k) === valor)
    .map((k) => k.slice(ULTIMA(tipo).length + 1));

/** Esta aba passa a usar a sessão (a anterior desta aba, deste tipo, acaba se nenhuma outra aba a usa). */
function abrirNaAba(tipo: TipoDeSessao, valor: string) {
  const antes = ler(DA_ABA(tipo, aba()));
  if (antes && antes !== valor) fecharNaAba(tipo);
  abrirNoNavegador(tipo, valor);
  gravar(DA_ABA(tipo, aba()), valor);
}

/** Sair desta aba: a sessão só acaba se nenhuma outra aba a usa. */
function fecharNaAba(tipo: TipoDeSessao) {
  const valor = ler(DA_ABA(tipo, aba()));
  apagar(DA_ABA(tipo, aba()));
  if (!valor) return;
  if (abasCom(tipo, valor).length === 0) fecharNoNavegador(tipo, valor);
  if ((tipo === 'entregador' || tipo === 'cozinha') && ler(CHAVE_ANTIGA_DA_EQUIPE) === valor) apagar(CHAVE_ANTIGA_DA_EQUIPE);
}

/** Nos testes de tela (sem servidor) o Google nunca está ligado. */
const semGoogle = async (): Promise<never> => {
  throw new ErroDeAcesso('Entrar com Google ainda não está disponível.');
};

export function criarAcessoLocal({ contas, usuarios }: Repositorios): Acesso {
  /** A conta por trás da sessão, se ela ainda vale (a conta da equipe ativa e do mesmo perfil; a cliente existe). */
  async function conta(tipo: TipoDeSessao, valor: string): Promise<{ nome: string; email: string; membro?: ContaDaEquipe; cliente?: Conta } | undefined> {
    if (tipo === 'adm') return valor === '1' ? { nome: 'Administrador', email: ACESSO_ADM.email } : undefined;
    if (tipo === 'cliente') {
      const c = await contas.obter(valor).catch(() => undefined);
      return c ? { nome: [c.nome, c.sobrenome].filter(Boolean).join(' '), email: c.email, cliente: c } : undefined;
    }
    const m = await usuarios.obter(valor).catch(() => undefined);
    return m?.ativo && m.perfil === tipo ? { nome: m.nome, email: m.login, membro: m } : undefined;
  }

  /** A chave de antes da equipe vira a sessão do perfil da conta (e sai). */
  async function trocarChaveAntiga() {
    const id = ler(CHAVE_ANTIGA_DA_EQUIPE);
    if (!id) return;
    const m = await usuarios.obter(id).catch(() => undefined);
    if (m?.ativo && (m.perfil === 'entregador' || m.perfil === 'cozinha') && !abertas(m.perfil).includes(id)) abrirNoNavegador(m.perfil, id);
    apagar(CHAVE_ANTIGA_DA_EQUIPE);
  }

  /** A sessão deste tipo nesta aba; sem ela, a única aberta no navegador (gravada na aba só quando é da área). */
  async function daAba(tipo: TipoDeSessao, daArea: boolean): Promise<{ valor?: string; dados?: Awaited<ReturnType<typeof conta>>; contas: ContaDeOutraAba[] }> {
    const propria = ler(DA_ABA(tipo, aba()));
    if (propria) {
      const dados = abertas(tipo).includes(propria) ? await conta(tipo, propria) : undefined;
      if (dados) return { valor: propria, dados, contas: [] };
      fecharNaAba(tipo);
      return { contas: [] };
    }
    const opcoes: ContaDeOutraAba[] = [];
    let unica: { valor: string; dados: NonNullable<Awaited<ReturnType<typeof conta>>> } | undefined;
    for (const valor of abertas(tipo)) {
      const dados = await conta(tipo, valor);
      // a conta que não vale mais (desativada, apagada) sai do navegador
      if (!dados) {
        fecharNoNavegador(tipo, valor);
        continue;
      }
      unica = { valor, dados };
      opcoes.push({ aba: abasCom(tipo, valor)[0] ?? `${SEM_ABA}${valor}`, nome: dados.nome || dados.email, email: dados.email });
    }
    if (opcoes.length !== 1 || !unica) return { contas: opcoes };
    if (daArea) gravar(DA_ABA(tipo, aba()), unica.valor);
    return { ...unica, contas: [] };
  }

  const tipoDaArea = (caminho?: string): TipoDeSessao => areaDoCaminho(caminho ?? globalThis.location?.pathname ?? '/');

  return {
    imediato: () => {
      const adm = ler(DA_ABA('adm', aba())) === '1' ? abertas('adm').includes('1') : abertas('adm').length === 1 && abertas('adm')[0] === '1';
      const esperarEquipe = abertas('entregador').length > 0 || abertas('cozinha').length > 0 || ler(CHAVE_ANTIGA_DA_EQUIPE) !== null;
      // o acesso local nunca é a raiz do endereço principal (entrar geral, 04/11/2026)
      return { adm, esperarEquipe, raiz: false };
    },
    estado: async (caminho) => {
      await trocarChaveAntiga();
      const area = tipoDaArea(caminho);
      const lidas = {} as Record<TipoDeSessao, Awaited<ReturnType<typeof daAba>>>;
      for (const tipo of TIPOS) lidas[tipo] = await daAba(tipo, tipo === area);
      const entregador = lidas.entregador.dados?.membro ?? null;
      const cozinha = lidas.cozinha.dados?.membro ?? null;
      const equipe = area === 'entregador' ? entregador : area === 'cozinha' ? cozinha : (entregador ?? cozinha);
      const contasDaArea = lidas[area].contas;
      return {
        adm: !!lidas.adm.dados,
        equipe,
        cliente: lidas.cliente.dados?.cliente ?? null,
        ...(contasDaArea.length > 1 && { contas: contasDaArea }),
        raiz: false,
      } satisfies EstadoDaSessao;
    },
    usarConta: async (de, caminho) => {
      const tipo = tipoDaArea(caminho);
      const valor = de.startsWith(SEM_ABA) ? de.slice(SEM_ABA.length) : ler(DA_ABA(tipo, de));
      if (valor && abertas(tipo).includes(valor)) abrirNaAba(tipo, valor);
    },
    // a página única de entrar: o administrador, depois a equipe, depois o cliente; só a sessão desta aba, do tipo de
    // quem entrou, muda (as das outras abas e áreas continuam, como no servidor)
    entrar: async (email, senha, voltar) => {
      if (email.trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && senha === ACESSO_ADM.senha) {
        abrirNaAba('adm', '1');
        return { papel: 'adm', destino: destinoDepoisDeEntrar('adm', voltar) };
      }
      try {
        const m = await usuarios.entrar(email, senha);
        abrirNaAba(m.perfil, m.id);
        return { papel: m.perfil, destino: destinoDepoisDeEntrar(m.perfil, voltar) };
      } catch (erro) {
        if (erro instanceof Error && erro.message === MENSAGEM_CONTA_DESATIVADA) throw erro;
      }
      try {
        const c = await contas.entrar(email, senha);
        abrirNaAba('cliente', c.id);
        return { papel: 'cliente', destino: destinoDepoisDeEntrar('cliente', voltar) };
      } catch {
        throw new ErroDeAcesso(MENSAGEM_LOGIN_OU_SENHA);
      }
    },
    googleDisponivel: async () => false,
    entrarComGoogle: semGoogle,
    googlePendente: semGoogle,
    concluirGoogle: semGoogle,
    cancelarGoogle: async () => undefined,
    entrarAdm: async (email, senha) => {
      const ok = email.trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && senha === ACESSO_ADM.senha;
      if (ok) abrirNaAba('adm', '1');
      return ok;
    },
    entrarEquipe: async (login, senha) => {
      const m = await usuarios.entrar(login, senha);
      abrirNaAba(m.perfil, m.id);
      return m;
    },
    entrarCliente: async (email, senha) => {
      const c = await contas.entrar(email, senha);
      abrirNaAba('cliente', c.id);
      return c;
    },
    criarConta: async (dados) => {
      const c = await contas.criar(dados);
      abrirNaAba('cliente', c.id);
      return c;
    },
    esqueciASenha: async () => undefined,
    criarSenha: async () => ({ papel: null }),
    sair: async (tipo) => {
      fecharNaAba(tipo);
    },
  };
}
