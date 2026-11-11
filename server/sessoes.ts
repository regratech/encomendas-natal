/**
 * As sessões do servidor sobre o Supabase Auth (fase B1, 15/10/2026; de 14/10 até aqui eram códigos do próprio
 * servidor). Os tokens do Supabase (o de acesso e o de renovação) ficam SÓ no servidor (`CofreDeSessoes`); o navegador
 * recebe num cookie HttpOnly e SameSite=Strict, só para `/api`, um código sorteado e curto que aponta para eles (o cofre
 * guarda só o resumo SHA-256 do código). As telas nunca leem o cookie, e nenhum outro site consegue usá-lo.
 *
 * Em todo pedido o token de acesso é conferido (`verificar`); vencido, o servidor renova com o token de renovação e
 * troca os tokens no cofre (sem perder a troca de outro pedido ao mesmo tempo). Além do que o Supabase confere, valem
 * as regras de sempre:
 *  - cada tipo de sessão dura no máximo o seu tempo desde que a pessoa entrou (`DURACAO_DA_SESSAO`), mesmo renovando;
 *  - sair, redefinir a senha ou desativar a conta acaba a sessão na hora: o token de acesso já emitido continua
 *    assinado até vencer (1 hora), então o servidor guarda as sessões encerradas até elas vencerem, e a senha
 *    redefinida também fica em `app_metadata.valido_desde` (vale mesmo depois de religar o servidor).
 *
 * SESSÕES POR ABA (16/10/2026, pedido da dona): no mesmo navegador ela abre ao mesmo tempo várias contas de entregador
 * e várias da cozinha (uma por aba), além do administrador e do cliente, e nenhuma tira a outra. Cada aba tem a sua
 * "vaga" (`X-Sessao-Da-Aba`, guardada no `sessionStorage` da aba) e cada sessão é um cookie `ens_<tipo>_<vaga>`.
 * Entrar numa aba só troca a sessão daquela vaga; sair também. Uma aba nova sem sessão do tipo usa a única sessão
 * daquele tipo no navegador (como sempre foi: o administrador abre outra aba e continua dentro); com várias, a tela
 * pergunta qual conta usar (`contas`, `usar`). Os pedidos sem a vaga (telas antigas, testes) usam a vaga `0`.
 *
 * O cookie antigo da equipe (`encomendas_sessao_equipe`, com os tokens dentro, de antes desta troca) continua valendo
 * para o papel de quem entrou: na primeira leitura vira uma sessão do cofre na vaga da aba e é apagado, para ninguém
 * precisar entrar de novo por causa da troca.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CABECALHO_DA_ABA } from '@/dominio/destinos';
import { entrouEm, identidadeDasDeclaracoes, type Declaracoes, type PapelDoUsuario, type ServicoDeAutenticacao, type SessaoDoSupabase } from './autenticacao';
import { exigirBuffet } from './banco-de-chaves';
import { buffetDoPedido, REGRA_3 } from './buffets';
import { criarMembrosNaMemoria, identidadeNoBuffet, type MembrosDosBuffets } from './membros';

export const TIPOS_DE_SESSAO = ['adm', 'entregador', 'cozinha', 'cliente'] as const;
export type TipoDeSessao = (typeof TIPOS_DE_SESSAO)[number];

/** As sessões da equipe: o entregador e a cozinha, separadas (uma sessão de entregador nunca abre a cozinha). */
export type TipoDaEquipe = 'entregador' | 'cozinha';
export const ehTipoDaEquipe = (tipo: unknown): tipo is TipoDaEquipe => tipo === 'entregador' || tipo === 'cozinha';

const UM_DIA = 24 * 60 * 60 * 1000;

/**
 * Quanto tempo cada sessão vale, no máximo, depois de entrar (mesmo renovando). O cliente (11/11/2026, pedido da dona:
 * quem entrou numa loja não precisa entrar de novo cada vez que volta): até 1 ano, enquanto voltar (`JANELA_SEM_USO`).
 */
export const DURACAO_DA_SESSAO: Record<TipoDeSessao, number> = {
  adm: 12 * 60 * 60 * 1000,
  entregador: 12 * 60 * 60 * 1000,
  cozinha: 12 * 60 * 60 * 1000,
  cliente: 365 * UM_DIA,
};

/**
 * As sessões que valem enquanto são usadas (11/11/2026): a do cliente acaba depois de 90 dias sem voltar à loja; cada
 * volta empurra o prazo (no cofre e no cookie), no máximo uma vez por dia, sem passar de `DURACAO_DA_SESSAO`. As outras
 * não têm janela: valem o tempo delas desde que a pessoa entrou.
 */
export const JANELA_SEM_USO: Partial<Record<TipoDeSessao, number>> = { cliente: 90 * UM_DIA };
/** A janela só anda quando ganha pelo menos isto (o banco não é gravado a cada pedido). */
const ANDAR_A_JANELA_A_CADA = UM_DIA;
/** Depois de uma falha ao estender (a migração da janela ainda não aplicada, o banco fora), espera antes de tentar. */
const ESPERA_DEPOIS_DE_FALHAR = 10 * 60 * 1000;

/** A vaga dos pedidos que não dizem a aba (telas de antes da troca, os testes do servidor). */
export const ABA_PADRAO = '0';
const ABA_VALIDA = /^[A-Za-z0-9_-]{1,24}$/;
const CODIGO_VALIDO = /^[A-Za-z0-9_-]{20,64}$/;

/** O nome do cookie da sessão deste tipo nesta aba (curto: o navegador manda todos em cada pedido). */
export const cookieDaSessao = (tipo: TipoDeSessao, aba: string = ABA_PADRAO) => `ens_${tipo}_${aba}`;

/** O cookie de antes de 16/10/2026, um só para o entregador e a cozinha, com os tokens dentro (só é lido). */
export const COOKIE_ANTIGO_DA_EQUIPE = 'encomendas_sessao_equipe';

/** Os papéis que cada sessão aceita (o papel vem da participação no buffet, `membros.ts`). */
export const PAPEIS_DA_SESSAO: Record<TipoDeSessao, readonly PapelDoUsuario[]> = {
  adm: ['adm'],
  entregador: ['entregador'],
  cozinha: ['cozinha'],
  cliente: ['cliente'],
};

/** Cada papel tem a sua sessão (o mesmo nome). */
export function tipoDoPapel(papel: PapelDoUsuario): TipoDeSessao {
  return papel;
}

/** A sessão conferida: as declarações do token e quem é. */
export interface SessaoConferida {
  declaracoes: Declaracoes;
  usuarioId: string;
  papel: PapelDoUsuario;
  contaId?: string;
  /** O e-mail de verdade de quem entrou (nunca a identidade interna do Auth dos outros buffets). */
  email: string;
  /** O buffet da sessão (o do endereço onde ela foi conferida). */
  buffetId: string;
  /** A conta Google foi ligada de propósito (`app_metadata.google_conectado`). */
  googleConectado: boolean;
  /** Os tokens em uso (só o servidor vê; para conectar o Google com a sessão desta pessoa). */
  tokens?: SessaoDoSupabase;
}

/** O cookie antigo da equipe: os tokens em JSON (base64url), com um `0` no fim quando "Lembrar de Mim" estava desmarcado. */
function decodificarAntigo(valor: string | undefined): (SessaoDoSupabase & { lembrar: boolean }) | undefined {
  if (!valor || valor.length > 6000) return undefined;
  try {
    const lido: unknown = JSON.parse(Buffer.from(valor, 'base64url').toString('utf8'));
    if (Array.isArray(lido) && typeof lido[0] === 'string' && typeof lido[1] === 'string') return { tokenDeAcesso: lido[0], tokenDeRenovacao: lido[1], lembrar: lido[2] !== 0 };
  } catch {
    // cookie estragado ou inventado
  }
  return undefined;
}

/** O cookie antigo como era gravado (os testes da troca montam um). */
export const codificarCookieAntigo = (s: SessaoDoSupabase, lembrar = true) =>
  Buffer.from(JSON.stringify(lembrar ? [s.tokenDeAcesso, s.tokenDeRenovacao] : [s.tokenDeAcesso, s.tokenDeRenovacao, 0]), 'utf8').toString('base64url');

/**
 * O pedido chegou por https? Atrás de um proxy (a Vercel), o endereço que o servidor vê pode vir como http: vale também o
 * `x-forwarded-proto`. Com https, os cookies vão com `Secure`.
 */
export const pedidoEmHttps = (c: Context) =>
  new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto')?.split(',')[0].trim() === 'https';

/** A origem deste site (para os links do e-mail e o retorno do Google), com https quando o pedido chegou por https. */
export function origemDoPedido(c: Context): string {
  const url = new URL(c.req.url);
  if (pedidoEmHttps(c)) url.protocol = 'https:';
  return url.origin;
}

/**
 * A loja com barra no endereço (03/11/2026): `/<nome>` quando o pedido veio por `<endereço principal>/<nome>/api`,
 * vazio pelo subdomínio ou pelo Regra 3 (ver `resolverBuffet`).
 */
const prefixoDoPedido = (c: Context): string => c.get('prefixoDaLoja') ?? '';

/** O caminho dos cookies desta loja: `/api`, ou `/<nome>/api` pela loja com barra (cada loja com os seus cookies). */
export const caminhoDosCookies = (c: Context): string => `${prefixoDoPedido(c)}/api`;

/**
 * O endereço desta loja (para os links do e-mail e o retorno do Google): a origem e, pela loja com barra, `/<nome>`.
 * Pelo endereço antigo do buffet (06/11/2026, ainda nos dias dele), o endereço de hoje: os links novos já nascem no link
 * novo. Os cookies continuam no caminho do pedido (`caminhoDosCookies`).
 */
export const enderecoDaLoja = (c: Context): string => {
  const novo = c.get('enderecoNovo');
  return `${origemDoPedido(c)}${novo ? `/${novo}` : prefixoDoPedido(c)}`;
};

/**
 * Por quanto tempo uma sessão encerrada fica na lista: mais que a validade do token de acesso (1 hora) e, desde
 * 04/11/2026, mais que a sessão do ADM inteira (12 horas) e mais 1 hora: a entrada da plataforma pelo endereço com barra
 * (`aindaVale`) só tem esta lista para saber que a dona saiu do Regra 3, e vale até o fim da sessão dela. O banco usa o
 * `ate` gravado aqui (`conferir_sessoes` e `encerrar_sessao`), sem migração.
 */
const GUARDAR_ENCERRADA = DURACAO_DA_SESSAO.adm + 60 * 60 * 1000;

/** O que o registro sabe das sessões e dos usuários que um pedido mostrou. */
export interface ConferenciaDasSessoes {
  encerradas: Set<string>;
  /** Usuário → desde quando as sessões valem (segundos). */
  validoDesde: Map<string, number>;
  /** Usuários que acabaram de conectar a conta Google. */
  google: Set<string>;
}

/**
 * Onde ficam as sessões encerradas e as marcas de cada usuário. Na memória (`criarRegistroNaMemoria`: um processo só,
 * os testes) ou no banco (`criarRegistroSupabase`: a API sem estado, várias instâncias).
 */
export interface RegistroDeSessoes {
  /** `sessoes[i]` é do usuário `usuarios[i]`. */
  conferir(sessoes: string[], usuarios: string[]): Promise<ConferenciaDasSessoes>;
  /** A sessão deixa de valer até `ate` (ms). */
  encerrar(sessaoId: string, ate: number): Promise<void>;
  /** As sessões do usuário que começaram antes de `desde` (segundos) deixam de valer. */
  encerrarDoUsuario(usuarioId: string, desde: number): Promise<void>;
  /**
   * O usuário acabou de conectar a conta Google (vale até `ate`, ms). Desde 16/10/2026 nenhuma rota marca (o "Conectar
   * Conta Google" saiu); a marca fica no registro e na tabela `marcas_dos_usuarios` sem efeito, para não mudar o banco.
   */
  marcarGoogle(usuarioId: string, ate: number): Promise<void>;
}

/** O registro na memória deste processo (como sempre foi): também encerra as sessões que este processo já viu. */
export function criarRegistroNaMemoria(agora: () => number = Date.now): RegistroDeSessoes {
  /** Sessões encerradas (sair, senha redefinida, conta desativada) → até quando ficam na lista (ms). */
  const encerradas = new Map<string, number>();
  /** Usuário → sessões vistas (para encerrar todas de uma vez) e desde quando as sessões valem (segundos). */
  const vistas = new Map<string, Set<string>>();
  const validoDesde = new Map<string, number>();
  const google = new Map<string, number>();
  return {
    async conferir(sessoes, usuarios) {
      const t = agora();
      for (const [id, ate] of encerradas) if (ate <= t) encerradas.delete(id);
      sessoes.forEach((id, i) => {
        const usuario = usuarios[i];
        if (!usuario || !id || encerradas.has(id)) return;
        const doUsuario = vistas.get(usuario) ?? new Set<string>();
        doUsuario.add(id);
        vistas.set(usuario, doUsuario);
      });
      return {
        encerradas: new Set(sessoes.filter((id) => encerradas.has(id))),
        validoDesde: new Map(usuarios.filter((u) => validoDesde.has(u)).map((u) => [u, validoDesde.get(u)!])),
        google: new Set(usuarios.filter((u) => (google.get(u) ?? 0) > t)),
      };
    },
    async encerrar(sessaoId, ate) {
      encerradas.set(sessaoId, Math.max(encerradas.get(sessaoId) ?? 0, ate));
    },
    async encerrarDoUsuario(usuarioId, desde) {
      validoDesde.set(usuarioId, desde);
      for (const id of vistas.get(usuarioId) ?? []) encerradas.set(id, agora() + GUARDAR_ENCERRADA);
    },
    async marcarGoogle(usuarioId, ate) {
      google.set(usuarioId, ate);
    },
  };
}

type ChamadaRpc = (funcao: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

/** O registro no banco (tabelas `sessoes_encerradas` e `marcas_dos_usuarios`, migração da API sem estado). */
export function criarRegistroSupabase(cliente: { rpc: ChamadaRpc }): RegistroDeSessoes {
  const chamar = async (funcao: string, args: Record<string, unknown>) => {
    const { data, error } = await cliente.rpc(funcao, args);
    if (error) throw new Error(`${funcao}: ${error.message ?? 'erro desconhecido'}`);
    return data;
  };
  return {
    async conferir(sessoes, usuarios) {
      const r = ((await chamar('conferir_sessoes', { p_sessoes: sessoes.filter(Boolean), p_usuarios: usuarios })) ?? {}) as {
        encerradas?: string[];
        marcas?: Record<string, { validoDesde?: number | null; google?: boolean }>;
      };
      const marcas = Object.entries(r.marcas ?? {});
      return {
        encerradas: new Set(r.encerradas ?? []),
        validoDesde: new Map(marcas.filter(([, m]) => typeof m.validoDesde === 'number').map(([u, m]) => [u, Number(m.validoDesde)])),
        google: new Set(marcas.filter(([, m]) => m.google).map(([u]) => u)),
      };
    },
    async encerrar(sessaoId, ate) {
      await chamar('encerrar_sessao', { p_sessao: sessaoId, p_ate: new Date(ate).toISOString() });
    },
    async encerrarDoUsuario(usuarioId, desde) {
      await chamar('marcar_usuario', { p_usuario: usuarioId, p_valido_desde: desde, p_google_ate: null });
    },
    async marcarGoogle(usuarioId, ate) {
      await chamar('marcar_usuario', { p_usuario: usuarioId, p_valido_desde: null, p_google_ate: new Date(ate).toISOString() });
    },
  };
}


/** Uma sessão guardada no cofre (pelo resumo do código do cookie). */
export interface SessaoGuardada {
  tipo: TipoDeSessao;
  tokens: SessaoDoSupabase;
  /** Sobe a cada troca dos tokens (a renovação só grava se ninguém trocou antes). */
  versao: number;
  /** "Lembrar de Mim": o cookie de outra aba que passa a usar esta sessão vai do mesmo jeito. */
  lembrar: boolean;
  /** Até quando vale (ms): o tempo da sessão desde que a pessoa entrou. */
  expiraEm: number;
}

/**
 * Onde ficam os tokens das sessões: na memória (`criarCofreNaMemoria`: um processo só, os testes) ou no banco
 * (`criarCofreSupabase`: a API sem estado, várias instâncias; tabela `sessoes_das_abas`).
 */
export interface CofreDeSessoes {
  /** As sessões ainda dentro do prazo, pelo resumo. */
  ler(chaves: string[]): Promise<Map<string, SessaoGuardada>>;
  guardar(chave: string, sessao: Omit<SessaoGuardada, 'versao'>): Promise<void>;
  /** Troca os tokens só se a versão ainda é `versao` (`false`: outro pedido trocou antes). */
  trocar(chave: string, versao: number, tokens: SessaoDoSupabase): Promise<boolean>;
  /**
   * A janela da sessão que anda (`JANELA_SEM_USO`): só a validade muda, para `expiraEm` (ms), e só se a sessão ainda
   * existe e vale (`false`: não existe mais). Os tokens e a versão ficam como estão.
   */
  estender?(chave: string, expiraEm: number): Promise<boolean>;
  apagar(chave: string): Promise<void>;
}

/**
 * Vários buffets (F0): o cofre de cada buffet. A sessão guardada num buffet não existe nos outros (o cookie levado a
 * outro endereço não abre nada). O cookie continua o mesmo de antes (ninguém sai da sessão na troca).
 */
export interface CofresDeSessoes {
  doBuffet(buffetId: string): CofreDeSessoes;
}

const ehCofresDeSessoes = (c: CofreDeSessoes | CofresDeSessoes): c is CofresDeSessoes => typeof (c as CofresDeSessoes).doBuffet === 'function';

/** Um cofre na memória por buffet (o padrão do servidor sem banco e dos testes). */
export function criarCofresNaMemoria(agora: () => number = Date.now): CofresDeSessoes {
  const cofres = new Map<string, CofreDeSessoes>();
  return {
    doBuffet(buffetId) {
      let cofre = cofres.get(exigirBuffet(buffetId));
      if (!cofre) cofres.set(buffetId, (cofre = criarCofreNaMemoria(agora)));
      return cofre;
    },
  };
}

export function criarCofreNaMemoria(agora: () => number = Date.now): CofreDeSessoes {
  const guardadas = new Map<string, SessaoGuardada>();
  const limpar = () => {
    for (const [chave, s] of guardadas) if (s.expiraEm <= agora()) guardadas.delete(chave);
  };
  return {
    async ler(chaves) {
      limpar();
      return new Map(chaves.filter((k) => guardadas.has(k)).map((k) => [k, structuredClone(guardadas.get(k)!)]));
    },
    async guardar(chave, sessao) {
      limpar();
      guardadas.set(chave, { ...structuredClone(sessao), versao: 1 });
    },
    async trocar(chave, versao, tokens) {
      const s = guardadas.get(chave);
      if (!s || s.versao !== versao) return false;
      guardadas.set(chave, { ...s, tokens: { ...tokens }, versao: versao + 1 });
      return true;
    },
    async estender(chave, expiraEm) {
      const s = guardadas.get(chave);
      if (!s || s.expiraEm <= agora()) return false;
      guardadas.set(chave, { ...s, expiraEm });
      return true;
    },
    async apagar(chave) {
      guardadas.delete(chave);
    },
  };
}

/**
 * O cofre no banco (migração `20261016180000_sessoes-das-abas.sql`; só o service_role), um por buffet: as funções da
 * migração `20261027120000_varios-buffets-f0.sql`, todas com `p_buffet`.
 */
export function criarCofreSupabase(cliente: { rpc: ChamadaRpc }): CofresDeSessoes {
  return { doBuffet: (buffetId) => cofreSupabaseDoBuffet(cliente, exigirBuffet(buffetId)) };
}

function cofreSupabaseDoBuffet(cliente: { rpc: ChamadaRpc }, buffet: string): CofreDeSessoes {
  const chamar = async (funcao: string, args: Record<string, unknown>) => {
    const { data, error } = await cliente.rpc(funcao, { p_buffet: buffet, ...args });
    if (error) throw new Error(`${funcao}: ${error.message ?? 'erro desconhecido'}`);
    return data;
  };
  return {
    async ler(chaves) {
      if (!chaves.length) return new Map();
      const linhas = ((await chamar('ler_sessoes_das_abas', { p_chaves: chaves })) ?? []) as {
        chave: string;
        tipo: TipoDeSessao;
        token_de_acesso: string;
        token_de_renovacao: string;
        versao: number;
        lembrar: boolean;
        expira_em: string;
      }[];
      return new Map(
        linhas
          .filter((l) => (TIPOS_DE_SESSAO as readonly string[]).includes(l.tipo))
          .map((l): [string, SessaoGuardada] => [
            l.chave,
            {
              tipo: l.tipo,
              tokens: { tokenDeAcesso: l.token_de_acesso, tokenDeRenovacao: l.token_de_renovacao },
              versao: Number(l.versao),
              lembrar: l.lembrar !== false,
              expiraEm: Date.parse(l.expira_em),
            },
          ]),
      );
    },
    async guardar(chave, s) {
      await chamar('guardar_sessao_da_aba', {
        p_chave: chave,
        p_tipo: s.tipo,
        p_token_de_acesso: s.tokens.tokenDeAcesso,
        p_token_de_renovacao: s.tokens.tokenDeRenovacao,
        p_lembrar: s.lembrar,
        p_expira_em: new Date(s.expiraEm).toISOString(),
      });
    },
    async trocar(chave, versao, tokens) {
      return (
        (await chamar('trocar_tokens_da_aba', {
          p_chave: chave,
          p_versao: versao,
          p_token_de_acesso: tokens.tokenDeAcesso,
          p_token_de_renovacao: tokens.tokenDeRenovacao,
        })) === true
      );
    },
    async estender(chave, expiraEm) {
      // a migração `20261111120000_janela-da-sessao-do-cliente.sql`
      return (await chamar('estender_sessao_da_aba', { p_chave: chave, p_expira_em: new Date(expiraEm).toISOString() })) === true;
    },
    async apagar(chave) {
      await chamar('apagar_sessao_da_aba', { p_chave: chave });
    },
  };
}

/** Uma sessão de outra aba deste navegador (para a aba nova escolher; nunca os tokens). */
export interface SessaoDeOutraAba {
  /** A vaga da aba que tem a sessão (o que a tela manda para usar a mesma). */
  aba: string;
  conferida: SessaoConferida;
}

export function criarSessoes(
  autenticacao: ServicoDeAutenticacao,
  opcoes: { agora?: () => number; registro?: RegistroDeSessoes; cofre?: CofreDeSessoes | CofresDeSessoes; membros?: MembrosDosBuffets } = {},
) {
  const agora = opcoes.agora ?? Date.now;
  /** Vários buffets (F1): o papel e o cadastro de quem entrou, pela participação no buffet do endereço. */
  const membros = opcoes.membros ?? criarMembrosNaMemoria();
  // as sessões encerradas e as marcas são pelos ids do Supabase Auth (únicos no projeto inteiro): um registro só
  const registro = opcoes.registro ?? criarRegistroNaMemoria(agora);
  const cofres = opcoes.cofre ?? criarCofresNaMemoria(agora);
  /** O cofre do buffet deste pedido (um cofre sozinho é só do Regra 3). */
  const cofreDo = (c: Context): CofreDeSessoes => {
    const buffet = buffetDoPedido(c).id;
    if (ehCofresDeSessoes(cofres)) return cofres.doBuffet(buffet);
    if (buffet !== REGRA_3) throw new Error('Este cofre de sessões é só do Regra 3.');
    return cofres;
  };

  const resumo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');
  /** A vaga dita pelo servidor para um pedido sem o cabeçalho (a volta do Google: a aba que começou). */
  const abasDosPedidos = new WeakMap<Request, string>();
  /** A vaga da aba que pediu (`ABA_PADRAO` sem o cabeçalho). */
  const abaDoPedido = (c: Context) => {
    const aba = abasDosPedidos.get(c.req.raw) ?? c.req.header(CABECALHO_DA_ABA);
    return aba && ABA_VALIDA.test(aba) ? aba : ABA_PADRAO;
  };
  /** Os cookies de sessão deste tipo no navegador (de todas as abas). */
  const cookiesDoTipo = (c: Context, tipo: TipoDeSessao) => {
    const prefixo = cookieDaSessao(tipo, '');
    return Object.entries(getCookie(c))
      .filter(([nome, codigo]) => nome.startsWith(prefixo) && ABA_VALIDA.test(nome.slice(prefixo.length)) && CODIGO_VALIDO.test(codigo))
      .map(([nome, codigo]) => ({ aba: nome.slice(prefixo.length), codigo }));
  };

  function gravarCookie(c: Context, tipo: TipoDeSessao, aba: string, codigo: string, restante: number, lembrar: boolean) {
    setCookie(c, cookieDaSessao(tipo, aba), codigo, {
      httpOnly: true,
      sameSite: 'Strict',
      path: caminhoDosCookies(c),
      secure: pedidoEmHttps(c),
      ...(lembrar && { maxAge: Math.max(1, Math.ceil(restante / 1000)) }),
    });
  }

  function apagarCookie(c: Context, nome: string) {
    if (getCookie(c, nome) !== undefined) deleteCookie(c, nome, { path: caminhoDosCookies(c) });
  }

  /**
   * A sessão vale para este tipo, NESTE buffet, agora? (participação deste buffet e ativa, papel certo, dentro do tempo,
   * não encerrada). F1: o papel e o cadastro vêm da participação (`identidadeNoBuffet`), não de `app_metadata`; uma
   * sessão de outro buffet nunca vale aqui.
   */
  async function conferir(tipo: TipoDeSessao, d: Declaracoes, buffetId: string): Promise<SessaoConferida | undefined> {
    const id = identidadeDasDeclaracoes(d);
    const entrou = entrouEm(d);
    if (agora() - entrou * 1000 > DURACAO_DA_SESSAO[tipo]) return undefined;
    const [noBuffet, registrado] = await Promise.all([identidadeNoBuffet(membros, buffetId, d), registro.conferir([d.session_id ?? ''], [id.usuarioId])]);
    if (!noBuffet?.ativo || !PAPEIS_DA_SESSAO[tipo].includes(noBuffet.papel)) return undefined;
    if (d.session_id && registrado.encerradas.has(d.session_id)) return undefined;
    if (entrou < Math.max(id.validoDesde ?? 0, registrado.validoDesde.get(id.usuarioId) ?? 0)) return undefined;
    return {
      declaracoes: d,
      usuarioId: id.usuarioId,
      papel: noBuffet.papel,
      ...(noBuffet.contaId && { contaId: noBuffet.contaId }),
      email: noBuffet.email,
      buffetId,
      googleConectado: id.googleConectado || registrado.google.has(id.usuarioId),
    };
  }

  /** O prazo de uma sessão que começa agora: o que falta do tempo dela e, com janela, no máximo a janela. */
  const restante = (tipo: TipoDeSessao, d: Declaracoes) => Math.min(DURACAO_DA_SESSAO[tipo] - (agora() - entrouEm(d) * 1000), JANELA_SEM_USO[tipo] ?? Infinity);

  /** Até quando o cofre não tenta estender de novo, depois de uma falha (ms). */
  let estenderDepoisDe = 0;
  /**
   * A janela anda (`JANELA_SEM_USO`): a sessão usada agora vale mais a janela inteira a partir de agora, sem passar do
   * tempo dela desde que a pessoa entrou. Só grava quando ganha pelo menos um dia. Devolve a sessão com o prazo novo, ou
   * `undefined` quando não andou (sem janela, pouco ganho, o cofre não estende, uma falha: a sessão segue como estava).
   */
  async function andarAJanela(cofre: CofreDeSessoes, chave: string, guardada: SessaoGuardada, d: Declaracoes): Promise<SessaoGuardada | undefined> {
    const janela = JANELA_SEM_USO[guardada.tipo];
    if (!janela || !cofre.estender || agora() < estenderDepoisDe) return undefined;
    const ate = Math.min(agora() + janela, entrouEm(d) * 1000 + DURACAO_DA_SESSAO[guardada.tipo]);
    if (ate - guardada.expiraEm < ANDAR_A_JANELA_A_CADA) return undefined;
    try {
      if (!(await cofre.estender(chave, ate))) return undefined;
    } catch (erro) {
      estenderDepoisDe = agora() + ESPERA_DEPOIS_DE_FALHAR;
      console.error('A validade da sessão não foi estendida.', erro instanceof Error ? erro.message : erro);
      return undefined;
    }
    return { ...guardada, expiraEm: ate };
  }

  /** Guarda a sessão do Supabase no cofre e grava o cookie desta aba com um código novo. */
  async function guardarNova(c: Context, tipo: TipoDeSessao, aba: string, sessao: SessaoDoSupabase, d: Declaracoes, lembrar: boolean) {
    const codigo = randomBytes(24).toString('base64url');
    const resta = restante(tipo, d);
    await cofreDo(c).guardar(resumo(codigo), { tipo, tokens: sessao, lembrar, expiraEm: agora() + resta });
    gravarCookie(c, tipo, aba, codigo, resta, lembrar);
  }

  /**
   * Renova os tokens vencidos de uma sessão guardada. Dois pedidos da mesma sessão ao mesmo tempo: só um troca no cofre
   * (a versão confere); o outro usa os tokens que o primeiro guardou.
   */
  async function renovarGuardada(cofre: CofreDeSessoes, chave: string, guardada: SessaoGuardada): Promise<{ tokens: SessaoDoSupabase; d: Declaracoes } | undefined> {
    const nova = await autenticacao.renovar(guardada.tokens.tokenDeRenovacao).catch(() => undefined);
    if (nova && (await cofre.trocar(chave, guardada.versao, nova))) {
      const d = await autenticacao.verificar(nova.tokenDeAcesso);
      return d ? { tokens: nova, d } : undefined;
    }
    const atual = (await cofre.ler([chave])).get(chave);
    if (!atual || atual.versao === guardada.versao) return undefined;
    const d = await autenticacao.verificar(atual.tokens.tokenDeAcesso);
    return d ? { tokens: atual.tokens, d } : undefined;
  }

  /** A sessão do cofre por trás de um código, conferida para este tipo (renovando o token vencido). */
  async function resolver(
    c: Context,
    tipo: TipoDeSessao,
    codigo: string,
  ): Promise<{ conferida: SessaoConferida; tokens: SessaoDoSupabase; guardada: SessaoGuardada; estendida: boolean } | undefined> {
    const cofre = cofreDo(c);
    const chave = resumo(codigo);
    const guardada = (await cofre.ler([chave])).get(chave);
    if (!guardada || guardada.tipo !== tipo) return undefined;
    let tokens = guardada.tokens;
    let d = await autenticacao.verificar(tokens.tokenDeAcesso);
    if (!d) {
      const renovada = await renovarGuardada(cofre, chave, guardada);
      if (!renovada) return undefined;
      ({ tokens, d } = renovada);
    }
    const conferida = await conferir(tipo, d, buffetDoPedido(c).id);
    if (!conferida) return undefined;
    const estendida = await andarAJanela(cofre, chave, guardada, d);
    return { conferida, tokens, guardada: estendida ?? guardada, estendida: !!estendida };
  }

  const resolverComCodigo = async (c: Context, tipo: TipoDeSessao, codigo: string) => {
    const r = await resolver(c, tipo, codigo);
    return r && { r, codigo };
  };

  /**
   * O cliente que entrou de novo em outra aba fica com duas sessões da MESMA conta no navegador (11/11/2026): a aba nova
   * usa a de prazo mais longo, sem perguntar. Contas diferentes: nenhuma (a tela pergunta qual usar, como sempre).
   */
  async function daMesmaConta(c: Context, tipo: TipoDeSessao, outras: { codigo: string }[]) {
    const validas: NonNullable<Awaited<ReturnType<typeof resolverComCodigo>>>[] = [];
    for (const { codigo } of outras) {
      const achada = await resolverComCodigo(c, tipo, codigo);
      if (achada) validas.push(achada);
    }
    if (!validas.length || validas.some((v) => v.r.conferida.usuarioId !== validas[0].r.conferida.usuarioId)) return undefined;
    return validas.reduce((a, b) => (b.r.guardada.expiraEm > a.r.guardada.expiraEm ? b : a));
  }

  /** Os tokens deixam de valer no Supabase e aqui. */
  async function encerrarTokens(tokens: SessaoDoSupabase) {
    const d = await autenticacao.verificar(tokens.tokenDeAcesso);
    if (d?.session_id) await registro.encerrar(d.session_id, agora() + GUARDAR_ENCERRADA);
    await autenticacao.sair(tokens.tokenDeAcesso).catch(() => undefined);
  }
  /** Acaba a sessão por trás de um código: sai do cofre e os tokens deixam de valer. */
  async function encerrarCodigo(cofre: CofreDeSessoes, codigo: string) {
    const chave = resumo(codigo);
    const guardada = (await cofre.ler([chave])).get(chave);
    await cofre.apagar(chave);
    if (guardada) await encerrarTokens(guardada.tokens);
  }

  /**
   * O cookie antigo da equipe, resolvido uma vez por pedido (o entregador e a cozinha podem ler juntos: o token é
   * renovado uma vez só). Ele sempre sai do navegador: valendo, vira uma sessão do cofre na vaga desta aba, no papel de
   * quem entrou (se a aba ainda não tem sessão desse papel); sem valer, só é apagado.
   */
  interface SessaoAntiga {
    papel?: TipoDaEquipe;
    tokens?: SessaoDoSupabase;
    conferida?: SessaoConferida;
    /** Virou o cookie novo desta aba neste pedido. */
    migrada: boolean;
  }
  // F1: o cookie antigo da equipe (de antes de 16/10/2026) leva os tokens dentro e não sabe de buffet: só vale no Regra 3
  // (em outro endereço ele só é apagado) e, como toda sessão, só com a participação no Regra 3.
  const antigas = new WeakMap<Request, Promise<SessaoAntiga | undefined>>();
  function lerAntiga(c: Context): Promise<SessaoAntiga | undefined> {
    let lida = antigas.get(c.req.raw);
    if (!lida) antigas.set(c.req.raw, (lida = resolverAntiga(c)));
    return lida;
  }
  async function resolverAntiga(c: Context): Promise<SessaoAntiga | undefined> {
    const valor = getCookie(c, COOKIE_ANTIGO_DA_EQUIPE);
    if (valor === undefined) return undefined;
    deleteCookie(c, COOKIE_ANTIGO_DA_EQUIPE, { path: caminhoDosCookies(c) });
    if (buffetDoPedido(c).id !== REGRA_3) return { migrada: false };
    const lida = decodificarAntigo(valor);
    if (!lida) return { migrada: false };
    let tokens: SessaoDoSupabase = { tokenDeAcesso: lida.tokenDeAcesso, tokenDeRenovacao: lida.tokenDeRenovacao };
    let d = await autenticacao.verificar(tokens.tokenDeAcesso);
    if (!d) {
      try {
        tokens = await autenticacao.renovar(tokens.tokenDeRenovacao);
        d = await autenticacao.verificar(tokens.tokenDeAcesso);
      } catch {
        d = null;
      }
    }
    const papel = d ? (await identidadeNoBuffet(membros, REGRA_3, d))?.papel : undefined;
    if (!d || !ehTipoDaEquipe(papel)) return { migrada: false };
    const conferida = await conferir(papel, d, REGRA_3);
    if (!conferida) return { papel, migrada: false };
    const aba = abaDoPedido(c);
    // a aba já tem a sessão deste papel (entrou de novo depois): a nova vale e a antiga acaba
    if (getCookie(c, cookieDaSessao(papel, aba)) !== undefined) {
      await encerrarTokens(tokens);
      return { papel, migrada: false };
    }
    await guardarNova(c, papel, aba, tokens, d, lida.lembrar);
    return { papel, tokens, conferida, migrada: true };
  }

  /** As sessões deste tipo de OUTRAS abas do navegador ainda no cofre (uma por sessão, mesmo usada em várias abas). */
  async function codigosDeOutrasAbas(c: Context, tipo: TipoDeSessao) {
    const aba = abaDoPedido(c);
    const porCodigo = new Map<string, string>();
    for (const cookie of cookiesDoTipo(c, tipo)) if (cookie.aba !== aba && !porCodigo.has(cookie.codigo)) porCodigo.set(cookie.codigo, cookie.aba);
    const guardadas = await cofreDo(c).ler([...porCodigo.keys()].map(resumo));
    return [...porCodigo].filter(([codigo]) => guardadas.get(resumo(codigo))?.tipo === tipo).map(([codigo, deAba]) => ({ codigo, aba: deAba }));
  }

  /**
   * Sair desta aba: o cookie da aba sai; a sessão acaba se nenhuma outra aba do navegador usa a mesma. `todasAsAbas`
   * (o cliente que aperta Sair, 11/11/2026): a sessão acaba de vez e o cookie dela sai de TODAS as abas deste navegador,
   * também das abas já fechadas (o navegador guarda o cookie delas); as sessões de outras contas nas outras abas ficam.
   */
  async function fechar(c: Context, tipo: TipoDeSessao, opcoes: { todasAsAbas?: boolean } = {}) {
    const aba = abaDoPedido(c);
    // o cookie antigo da equipe, quando é deste papel, também acaba (o de outro papel vira a sessão dele nesta aba)
    if (ehTipoDaEquipe(tipo) && getCookie(c, COOKIE_ANTIGO_DA_EQUIPE) !== undefined) {
      const antiga = await lerAntiga(c);
      if (antiga?.papel === tipo && antiga.migrada) {
        deleteCookie(c, cookieDaSessao(tipo, aba), { path: caminhoDosCookies(c) });
        if (antiga.tokens) await encerrarTokens(antiga.tokens);
      }
    }
    const nome = cookieDaSessao(tipo, aba);
    const codigo = getCookie(c, nome);
    apagarCookie(c, nome);
    if (!codigo || !CODIGO_VALIDO.test(codigo)) return;
    if (opcoes.todasAsAbas) {
      // a conta desta sessão: as OUTRAS sessões dela neste navegador (entrou de novo em outra aba) também acabam
      const usuarioId = (await resolver(c, tipo, codigo))?.conferida.usuarioId;
      const outras = cookiesDoTipo(c, tipo).filter((x) => x.aba !== aba);
      const daMesmaConta = new Set([codigo]);
      for (const x of outras) {
        if (daMesmaConta.has(x.codigo) || !usuarioId) continue;
        if ((await resolver(c, tipo, x.codigo))?.conferida.usuarioId === usuarioId) daMesmaConta.add(x.codigo);
      }
      for (const x of outras) if (daMesmaConta.has(x.codigo)) apagarCookie(c, cookieDaSessao(tipo, x.aba));
      for (const daConta of daMesmaConta) await encerrarCodigo(cofreDo(c), daConta);
      return;
    }
    if (Object.entries(getCookie(c)).some(([outro, valor]) => outro !== nome && valor === codigo)) return;
    await encerrarCodigo(cofreDo(c), codigo);
  }

  return {
    /**
     * Abre a sessão deste tipo NESTA aba com a sessão do Supabase que acabou de começar (a sessão anterior deste tipo
     * nesta aba acaba; as das outras abas continuam). Devolve a sessão conferida, ou `undefined` quando o papel não é
     * deste tipo (a sessão do Supabase é encerrada e nenhum cookie é gravado). `lembrar: false` ("Lembrar de Mim"
     * desmarcado): o cookie acaba ao fechar o navegador.
     */
    async abrir(c: Context, tipo: TipoDeSessao, sessao: SessaoDoSupabase, lembrar = true): Promise<SessaoConferida | undefined> {
      const d = await autenticacao.verificar(sessao.tokenDeAcesso);
      const conferida = d ? await conferir(tipo, d, buffetDoPedido(c).id) : undefined;
      if (!d || !conferida) {
        await autenticacao.sair(sessao.tokenDeAcesso).catch(() => undefined);
        return undefined;
      }
      await fechar(c, tipo);
      await guardarNova(c, tipo, abaDoPedido(c), sessao, d, lembrar);
      return { ...conferida, tokens: sessao };
    },

    /** Uma sessão do Supabase que não vai virar cookie (o papel não serve, a conta está desativada). */
    async descartar(sessao: SessaoDoSupabase) {
      await autenticacao.sair(sessao.tokenDeAcesso).catch(() => undefined);
    },

    /**
     * Entrar geral na raiz (04/11/2026): encerra a sessão deste código no cofre do buffet `buffetId`, sem mexer nos
     * cookies (o cookie da aba já foi trocado pela sessão nova de outro buffet).
     */
    async encerrarNoBuffet(buffetId: string, codigo: string) {
      if (!CODIGO_VALIDO.test(codigo)) return;
      if (ehCofresDeSessoes(cofres)) await encerrarCodigo(cofres.doBuffet(buffetId), codigo);
      else if (buffetId === REGRA_3) await encerrarCodigo(cofres, codigo);
    },

    /**
     * Entrar no buffet pelo endereço com barra (04/11/2026): a sessão do Supabase `sessaoId`, de quem entrou em
     * `entrouEm` (segundos), ainda vale? Dentro do tempo deste tipo, não encerrada (saiu) e não anterior à marca do
     * usuário (senha trocada, conta desativada). Sem os tokens: o papel e a participação são conferidos por quem chama.
     */
    async aindaVale(s: { usuarioId: string; sessaoId: string; entrouEm: number; tipo: TipoDeSessao }): Promise<boolean> {
      if (!s.sessaoId || !Number.isFinite(s.entrouEm)) return false;
      if (agora() - s.entrouEm * 1000 > DURACAO_DA_SESSAO[s.tipo]) return false;
      const registrado = await registro.conferir([s.sessaoId], [s.usuarioId]);
      if (registrado.encerradas.has(s.sessaoId)) return false;
      return s.entrouEm >= (registrado.validoDesde.get(s.usuarioId) ?? 0);
    },

    /**
     * A sessão deste tipo nesta aba. `undefined`: não há; `'perdida'`: havia, mas não vale mais (vencida, encerrada,
     * inventada) — o cookie é apagado. A aba sem sessão do tipo usa a ÚNICA sessão desse tipo no navegador (de outra
     * aba); `adotar: false` só a mostra, sem gravar o cookie desta aba.
     */
    async ler(c: Context, tipo: TipoDeSessao, adotar = true): Promise<SessaoConferida | 'perdida' | undefined> {
      const aba = abaDoPedido(c);
      const codigo = getCookie(c, cookieDaSessao(tipo, aba));
      if (codigo !== undefined) {
        const r = CODIGO_VALIDO.test(codigo) ? await resolver(c, tipo, codigo) : undefined;
        if (!r) {
          apagarCookie(c, cookieDaSessao(tipo, aba));
          return 'perdida';
        }
        // a janela andou: o cookie desta aba ganha o prazo novo
        if (r.estendida) gravarCookie(c, tipo, aba, codigo, r.guardada.expiraEm - agora(), r.guardada.lembrar);
        return { ...r.conferida, tokens: r.tokens };
      }
      if (ehTipoDaEquipe(tipo) && getCookie(c, COOKIE_ANTIGO_DA_EQUIPE) !== undefined) {
        const antiga = await lerAntiga(c);
        if (antiga && (!antiga.papel || antiga.papel === tipo)) return antiga.conferida && antiga.tokens ? { ...antiga.conferida, tokens: antiga.tokens } : 'perdida';
      }
      const outras = await codigosDeOutrasAbas(c, tipo);
      const escolhida =
        outras.length === 1 ? await resolverComCodigo(c, tipo, outras[0].codigo) : tipo === 'cliente' && outras.length > 1 ? await daMesmaConta(c, tipo, outras) : undefined;
      if (!escolhida) return undefined;
      const { r, codigo: daOutraAba } = escolhida;
      if (adotar) gravarCookie(c, tipo, aba, daOutraAba, r.guardada.expiraEm - agora(), r.guardada.lembrar);
      return { ...r.conferida, tokens: r.tokens };
    },

    /** As sessões deste tipo que valem nas outras abas do navegador (a aba nova escolhe uma). */
    async deOutrasAbas(c: Context, tipo: TipoDeSessao): Promise<SessaoDeOutraAba[]> {
      const lista: SessaoDeOutraAba[] = [];
      for (const { codigo, aba } of await codigosDeOutrasAbas(c, tipo)) {
        const r = await resolver(c, tipo, codigo);
        if (r) lista.push({ aba, conferida: r.conferida });
      }
      return lista;
    },

    /**
     * Esta aba passa a usar a sessão da aba `de` (a conta escolhida; ou, sem `tipo`, todas as sessões dela: a aba
     * duplicada que ganhou vaga nova). Devolve os tipos usados.
     */
    async usar(c: Context, de: string, tipo?: TipoDeSessao): Promise<TipoDeSessao[]> {
      const aba = abaDoPedido(c);
      if (!ABA_VALIDA.test(de) || de === aba) return [];
      const usados: TipoDeSessao[] = [];
      for (const t of tipo ? [tipo] : TIPOS_DE_SESSAO) {
        const codigo = getCookie(c, cookieDaSessao(t, de));
        if (!codigo || !CODIGO_VALIDO.test(codigo)) continue;
        const guardada = (await cofreDo(c).ler([resumo(codigo)])).get(resumo(codigo));
        if (!guardada || guardada.tipo !== t) continue;
        if (getCookie(c, cookieDaSessao(t, aba)) !== codigo) await fechar(c, t);
        gravarCookie(c, t, aba, codigo, guardada.expiraEm - agora(), guardada.lembrar);
        usados.push(t);
      }
      return usados;
    },

    fechar,

    /**
     * O nome e o link (06/11/2026): as sessões que valem neste pedido (de todos os tipos e de todas as abas) passam a ir
     * também para `caminho` (o `/<nome novo>/api` do mesmo buffet), com o mesmo código, o mesmo prazo e o mesmo
     * "Lembrar de Mim". O cofre é do buffet, não do endereço: ninguém precisa entrar de novo no link novo. Devolve
     * quantas foram.
     */
    async levarPara(c: Context, caminho: string): Promise<number> {
      let levadas = 0;
      for (const tipo of TIPOS_DE_SESSAO) {
        const doTipo = cookiesDoTipo(c, tipo);
        if (!doTipo.length) continue;
        const guardadas = await cofreDo(c).ler(doTipo.map((x) => resumo(x.codigo)));
        for (const { aba, codigo } of doTipo) {
          const guardada = guardadas.get(resumo(codigo));
          if (!guardada || guardada.tipo !== tipo || guardada.expiraEm <= agora()) continue;
          setCookie(c, cookieDaSessao(tipo, aba), codigo, {
            httpOnly: true,
            sameSite: 'Strict',
            path: caminho,
            secure: pedidoEmHttps(c),
            ...(guardada.lembrar && { maxAge: Math.max(1, Math.ceil((guardada.expiraEm - agora()) / 1000)) }),
          });
          levadas++;
        }
      }
      return levadas;
    },

    /** A vaga da aba deste pedido (F4: a entrada da administradora num buffet é da aba). */
    aba: abaDoPedido,

    /** Este pedido (sem o cabeçalho da aba) é da aba `aba`: a volta do Google abre a sessão na aba que começou. */
    naAba(c: Context, aba: string) {
      if (ABA_VALIDA.test(aba)) abasDosPedidos.set(c.req.raw, aba);
    },

    /** Há cookie de sessão deste tipo no navegador (de qualquer aba, ou o antigo da equipe)? */
    temCookie(c: Context, tipo: TipoDeSessao) {
      return cookiesDoTipo(c, tipo).length > 0 || (ehTipoDaEquipe(tipo) && getCookie(c, COOKIE_ANTIGO_DA_EQUIPE) !== undefined);
    },

    /** Encerra as sessões do usuário (senha redefinida ou conta desativada). */
    encerrarDoUsuario(usuarioId: string, desde = Math.floor(agora() / 1000)) {
      return registro.encerrarDoUsuario(usuarioId, desde);
    },
  };
}

export type Sessoes = ReturnType<typeof criarSessoes>;
