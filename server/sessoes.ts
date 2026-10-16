/**
 * As sessões do servidor sobre o Supabase Auth (fase B1, 15/10/2026; de 14/10 até aqui eram códigos do próprio
 * servidor). Quem entra recebe a sessão do Supabase (token de acesso e token de renovação) num cookie HttpOnly e
 * SameSite=Strict, só para `/api`: as telas nunca leem os tokens, e nenhum outro site consegue usá-los.
 *
 * Em todo pedido o token de acesso é conferido (`verificar`); vencido, o servidor renova com o token de renovação e
 * grava o cookie novo. Além do que o Supabase confere, valem as regras de sempre:
 *  - cada tipo de sessão dura no máximo o seu tempo desde que a pessoa entrou (`DURACAO_DA_SESSAO`), mesmo renovando;
 *  - sair, redefinir a senha ou desativar a conta acaba a sessão na hora: o token de acesso já emitido continua
 *    assinado até vencer (1 hora), então o servidor guarda as sessões encerradas até elas vencerem, e a senha
 *    redefinida também fica em `app_metadata.valido_desde` (vale mesmo depois de religar o servidor).
 *
 * São três sessões independentes no mesmo navegador, como as telas já eram: a do administrador, a da equipe (entregador
 * ou cozinha) e a do cliente. Cada uma tem o próprio cookie.
 */
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { entrouEm, identidadeDasDeclaracoes, type Declaracoes, type PapelDoUsuario, type ServicoDeAutenticacao, type SessaoDoSupabase } from './autenticacao';

export const TIPOS_DE_SESSAO = ['adm', 'equipe', 'cliente'] as const;
export type TipoDeSessao = (typeof TIPOS_DE_SESSAO)[number];

/** Quanto tempo cada sessão vale depois de entrar. */
export const DURACAO_DA_SESSAO: Record<TipoDeSessao, number> = {
  adm: 12 * 60 * 60 * 1000,
  equipe: 12 * 60 * 60 * 1000,
  cliente: 30 * 24 * 60 * 60 * 1000,
};

/** O nome do cookie de cada sessão. */
export const COOKIE_DA_SESSAO: Record<TipoDeSessao, string> = {
  adm: 'encomendas_sessao_adm',
  equipe: 'encomendas_sessao_equipe',
  cliente: 'encomendas_sessao_cliente',
};

/** Os papéis que cada sessão aceita (o papel vem de `app_metadata`). */
export const PAPEIS_DA_SESSAO: Record<TipoDeSessao, readonly PapelDoUsuario[]> = {
  adm: ['adm'],
  equipe: ['entregador', 'cozinha'],
  cliente: ['cliente'],
};

export function tipoDoPapel(papel: PapelDoUsuario): TipoDeSessao {
  return papel === 'adm' ? 'adm' : papel === 'cliente' ? 'cliente' : 'equipe';
}

/** A sessão conferida: as declarações do token e quem é. */
export interface SessaoConferida {
  declaracoes: Declaracoes;
  usuarioId: string;
  papel: PapelDoUsuario;
  contaId?: string;
  /** A conta Google foi ligada de propósito (`app_metadata.google_conectado`). */
  googleConectado: boolean;
  /** Os tokens em uso (só o servidor vê; para conectar o Google com a sessão desta pessoa). */
  tokens?: SessaoDoSupabase;
}

/**
 * "Lembrar de Mim" (16/10/2026): marcado (o normal), o cookie dura o tempo da sessão (`Max-Age`); desmarcado, é um
 * cookie de sessão do navegador (sem `Max-Age`), que acaba ao fechar o navegador. A escolha vai junto no próprio cookie
 * (um `0` no fim), para a renovação do token gravar o cookie novo do mesmo jeito.
 */
const codificar = (s: SessaoDoSupabase, lembrar: boolean) =>
  Buffer.from(JSON.stringify(lembrar ? [s.tokenDeAcesso, s.tokenDeRenovacao] : [s.tokenDeAcesso, s.tokenDeRenovacao, 0]), 'utf8').toString('base64url');
function decodificar(valor: string | undefined): (SessaoDoSupabase & { lembrar: boolean }) | undefined {
  if (!valor || valor.length > 6000) return undefined;
  try {
    const lido: unknown = JSON.parse(Buffer.from(valor, 'base64url').toString('utf8'));
    if (Array.isArray(lido) && typeof lido[0] === 'string' && typeof lido[1] === 'string') return { tokenDeAcesso: lido[0], tokenDeRenovacao: lido[1], lembrar: lido[2] !== 0 };
  } catch {
    // cookie estragado ou inventado
  }
  return undefined;
}

/** Por quanto tempo uma sessão encerrada fica na lista: mais que a validade do token de acesso (1 hora). */
const GUARDAR_ENCERRADA = 2 * 60 * 60 * 1000;

export function criarSessoes(autenticacao: ServicoDeAutenticacao, opcoes: { agora?: () => number } = {}) {
  const agora = opcoes.agora ?? Date.now;
  /** Sessões encerradas (sair, senha redefinida, conta desativada) → até quando ficam na lista (ms). */
  const encerradas = new Map<string, number>();
  /** Usuário → sessões vistas (para encerrar todas de uma vez) e desde quando as sessões valem (segundos). */
  const vistas = new Map<string, Set<string>>();
  const validoDesde = new Map<string, number>();

  function limpar() {
    const t = agora();
    for (const [id, ate] of encerradas) if (ate <= t) encerradas.delete(id);
  }

  function gravarCookie(c: Context, tipo: TipoDeSessao, sessao: SessaoDoSupabase, restante: number, lembrar: boolean) {
    setCookie(c, COOKIE_DA_SESSAO[tipo], codificar(sessao, lembrar), {
      httpOnly: true,
      sameSite: 'Strict',
      path: '/api',
      secure: new URL(c.req.url).protocol === 'https:',
      ...(lembrar && { maxAge: Math.max(1, Math.ceil(restante / 1000)) }),
    });
  }

  function apagarCookie(c: Context, tipo: TipoDeSessao) {
    if (getCookie(c, COOKIE_DA_SESSAO[tipo]) !== undefined) deleteCookie(c, COOKIE_DA_SESSAO[tipo], { path: '/api' });
  }

  /** A sessão vale para este tipo agora? (papel certo, dentro do tempo, não encerrada) */
  function conferir(tipo: TipoDeSessao, d: Declaracoes): SessaoConferida | undefined {
    const id = identidadeDasDeclaracoes(d);
    if (!id.papel || !PAPEIS_DA_SESSAO[tipo].includes(id.papel)) return undefined;
    const entrou = entrouEm(d);
    if (agora() - entrou * 1000 > DURACAO_DA_SESSAO[tipo]) return undefined;
    if (d.session_id && encerradas.has(d.session_id)) return undefined;
    if (entrou < Math.max(id.validoDesde ?? 0, validoDesde.get(id.usuarioId) ?? 0)) return undefined;
    if (d.session_id) {
      const doUsuario = vistas.get(id.usuarioId) ?? new Set<string>();
      doUsuario.add(d.session_id);
      vistas.set(id.usuarioId, doUsuario);
    }
    return { declaracoes: d, usuarioId: id.usuarioId, papel: id.papel, ...(id.contaId && { contaId: id.contaId }), googleConectado: id.googleConectado };
  }

  const restante = (tipo: TipoDeSessao, d: Declaracoes) => DURACAO_DA_SESSAO[tipo] - (agora() - entrouEm(d) * 1000);

  /** Sair: o token de renovação deixa de valer no Supabase e o de acesso, aqui. */
  async function fechar(c: Context, tipo: TipoDeSessao) {
    const sessao = decodificar(getCookie(c, COOKIE_DA_SESSAO[tipo]));
    apagarCookie(c, tipo);
    if (!sessao) return;
    const d = await autenticacao.verificar(sessao.tokenDeAcesso);
    if (d?.session_id) encerradas.set(d.session_id, agora() + GUARDAR_ENCERRADA);
    await autenticacao.sair(sessao.tokenDeAcesso).catch(() => undefined);
  }

  return {
    /**
     * Abre a sessão deste tipo com a sessão do Supabase que acabou de começar. Devolve a sessão conferida, ou
     * `undefined` quando o papel não é deste tipo (a sessão do Supabase é encerrada e nenhum cookie é gravado).
     * `lembrar: false` ("Lembrar de Mim" desmarcado): o cookie acaba ao fechar o navegador.
     */
    async abrir(c: Context, tipo: TipoDeSessao, sessao: SessaoDoSupabase, lembrar = true): Promise<SessaoConferida | undefined> {
      const d = await autenticacao.verificar(sessao.tokenDeAcesso);
      const conferida = d ? conferir(tipo, d) : undefined;
      if (!d || !conferida) {
        await autenticacao.sair(sessao.tokenDeAcesso).catch(() => undefined);
        return undefined;
      }
      await fechar(c, tipo); // a sessão anterior deste navegador acaba
      gravarCookie(c, tipo, sessao, restante(tipo, d), lembrar);
      return { ...conferida, tokens: sessao };
    },

    /** Uma sessão do Supabase que não vai virar cookie (o papel não serve, a conta está desativada). */
    async descartar(sessao: SessaoDoSupabase) {
      await autenticacao.sair(sessao.tokenDeAcesso).catch(() => undefined);
    },

    /**
     * A sessão deste tipo neste navegador. `undefined`: não há cookie; `'perdida'`: havia, mas não vale mais (vencida,
     * encerrada, inventada) — o cookie é apagado.
     */
    async ler(c: Context, tipo: TipoDeSessao): Promise<SessaoConferida | 'perdida' | undefined> {
      const valor = getCookie(c, COOKIE_DA_SESSAO[tipo]);
      if (valor === undefined) return undefined;
      limpar();
      const sessao = decodificar(valor);
      let d = sessao ? await autenticacao.verificar(sessao.tokenDeAcesso) : null;
      let conferida = d ? conferir(tipo, d) : undefined;
      let tokens: SessaoDoSupabase | undefined = sessao && { tokenDeAcesso: sessao.tokenDeAcesso, tokenDeRenovacao: sessao.tokenDeRenovacao };
      if (sessao && !d) {
        // o token de acesso venceu: renova (o Supabase recusa se a pessoa saiu ou foi bloqueada)
        try {
          const nova = await autenticacao.renovar(sessao.tokenDeRenovacao);
          d = await autenticacao.verificar(nova.tokenDeAcesso);
          conferida = d ? conferir(tipo, d) : undefined;
          tokens = nova;
          if (d && conferida) gravarCookie(c, tipo, nova, restante(tipo, d), sessao.lembrar);
        } catch {
          conferida = undefined;
        }
      }
      if (!conferida) {
        apagarCookie(c, tipo);
        return 'perdida';
      }
      return { ...conferida, ...(tokens && { tokens }) };
    },

    fechar,

    /** Encerra todas as sessões que este servidor viu do usuário (senha redefinida ou conta desativada). */
    encerrarDoUsuario(usuarioId: string, desde = Math.floor(agora() / 1000)) {
      validoDesde.set(usuarioId, desde);
      for (const id of vistas.get(usuarioId) ?? []) encerradas.set(id, agora() + GUARDAR_ENCERRADA);
    },
  };
}

export type Sessoes = ReturnType<typeof criarSessoes>;
