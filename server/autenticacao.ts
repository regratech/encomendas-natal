/**
 * Quem entra no sistema (fase B1, 15/10/2026): as contas de acesso ficam no Supabase Auth, e não mais nos resumos de
 * senha guardados nos dados.
 *
 * - O navegador nunca fala com o Supabase: ele manda e-mail e senha para o servidor, e o servidor guarda a sessão do
 *   Supabase (o token de acesso e o de renovação) num cookie HttpOnly e SameSite=Strict, que as telas nem leem.
 * - Em todo pedido o servidor confere o token de acesso (`verificar`, com a chave pública do projeto) e lê o papel e a
 *   conta SÓ de `app_metadata`, que apenas o servidor grava (com a chave secreta). `user_metadata` a própria pessoa pode
 *   mudar: nunca vale para decidir acesso.
 * - Os papéis: `adm` (a dona), `entregador` e `cozinha` (as contas da equipe, em `encomendas:equipe`) e `cliente` (as
 *   contas de `encomendas:contas`). `conta_id` liga o usuário do Supabase ao cadastro de sempre.
 *
 * Este arquivo tem só o contrato (`ServicoDeAutenticacao`) e as regras que não dependem do Supabase; a ligação de
 * verdade está em `autenticacao-supabase.ts` e a dos testes em `testes/autenticacao-falsa.ts`.
 */

export const PAPEIS = ['adm', 'entregador', 'cozinha', 'cliente'] as const;
export type PapelDoUsuario = (typeof PAPEIS)[number];
export const PAPEIS_DA_EQUIPE: readonly PapelDoUsuario[] = ['adm', 'entregador', 'cozinha'];

export const ehPapel = (v: unknown): v is PapelDoUsuario => typeof v === 'string' && (PAPEIS as readonly string[]).includes(v);

/** O que o servidor grava em `app_metadata` (a pessoa não consegue mudar). */
export interface MetadadosDoApp {
  papel?: PapelDoUsuario;
  /** O id do cadastro: a conta do cliente ou a conta da equipe. O administrador não tem. */
  conta_id?: string;
  /** Sessões abertas antes deste instante (segundos) não valem mais: senha redefinida pelo administrador. */
  valido_desde?: number;
}

/** A sessão do Supabase que o servidor guarda no cookie. */
export interface SessaoDoSupabase {
  tokenDeAcesso: string;
  tokenDeRenovacao: string;
}

/** O que vem dentro do token de acesso já conferido (os nomes do Supabase). */
export interface Declaracoes {
  sub: string;
  email?: string;
  /** Vence em (segundos). */
  exp: number;
  iat?: number;
  session_id?: string;
  /** Como e quando a pessoa entrou (segundos); a renovação do token mantém o horário de quando entrou. */
  amr?: { method?: string; timestamp?: number }[];
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export interface UsuarioDoSupabase {
  id: string;
  email: string;
  appMetadata: MetadadosDoApp;
  bloqueado: boolean;
  /** Já entrou alguma vez (criou a senha). */
  jaEntrou: boolean;
}

export type MotivoDoErro = 'credenciais' | 'bloqueado' | 'link' | 'senha-fraca' | 'ja-existe' | 'limite' | 'nao-autorizado' | 'indisponivel' | 'outro';

/** Uma recusa do serviço de autenticação, com o motivo em que o servidor se baseia (a mensagem original fica no log). */
export class ErroDeAutenticacao extends Error {
  constructor(
    readonly motivo: MotivoDoErro,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDeAutenticacao';
  }
}

export type TipoDoLink = 'recovery' | 'invite';

export interface ServicoDeAutenticacao {
  /** Entra com e-mail e senha. */
  entrar(email: string, senha: string): Promise<SessaoDoSupabase>;
  /** Uma sessão nova a partir do token de renovação (o de acesso venceu). */
  renovar(tokenDeRenovacao: string): Promise<SessaoDoSupabase>;
  /** Confere a assinatura e o vencimento do token de acesso. Inválido ou vencido: `null`. */
  verificar(tokenDeAcesso: string): Promise<Declaracoes | null>;
  /** Sai: o token de renovação desta sessão deixa de valer. */
  sair(tokenDeAcesso: string): Promise<void>;
  /** O link do e-mail (`token_hash`) confere a pessoa; a senha nova é gravada e a sessão começa. */
  criarSenha(tokenHash: string, tipo: TipoDoLink, senha: string): Promise<SessaoDoSupabase>;
  /** Manda o e-mail com o link para criar ou trocar a senha (só chega se a conta existir). */
  enviarLinkDeSenha(email: string, enderecoDaPagina: string): Promise<void>;
  /** Só o servidor (chave secreta). */
  admin: {
    listar(): Promise<UsuarioDoSupabase[]>;
    criar(dados: { email: string; senha?: string; appMetadata: MetadadosDoApp; bloqueado?: boolean }): Promise<UsuarioDoSupabase>;
    atualizar(id: string, dados: { email?: string; senha?: string; appMetadata?: MetadadosDoApp; bloqueado?: boolean }): Promise<UsuarioDoSupabase>;
    apagar(id: string): Promise<void>;
  };
}

/** Sem Supabase configurado: ninguém entra (nunca existe um acesso de reserva). */
export const autenticacaoIndisponivel: ServicoDeAutenticacao = (() => {
  const falhar = async (): Promise<never> => {
    throw new ErroDeAutenticacao('indisponivel', 'Supabase Auth não configurado.');
  };
  return {
    entrar: falhar,
    renovar: falhar,
    verificar: async () => null,
    sair: async () => undefined,
    criarSenha: falhar,
    enviarLinkDeSenha: falhar,
    admin: { listar: falhar, criar: falhar, atualizar: falhar, apagar: falhar },
  };
})();

/** O papel e a conta de quem entrou, lidos SÓ de `app_metadata`. */
export function identidadeDasDeclaracoes(d: Declaracoes): { usuarioId: string; papel?: PapelDoUsuario; contaId?: string; validoDesde?: number } {
  const app = d.app_metadata ?? {};
  return {
    usuarioId: d.sub,
    ...(ehPapel(app.papel) && { papel: app.papel }),
    ...(typeof app.conta_id === 'string' && app.conta_id && { contaId: app.conta_id }),
    ...(typeof app.valido_desde === 'number' && { validoDesde: app.valido_desde }),
  };
}

/** Quando a pessoa entrou (segundos): o horário mais antigo de `amr`; sem ele, quando o token foi emitido. */
export function entrouEm(d: Declaracoes): number {
  const horarios = (d.amr ?? []).map((a) => a.timestamp).filter((t): t is number => typeof t === 'number');
  return horarios.length ? Math.min(...horarios) : (d.iat ?? 0);
}

export const normalizarEmail = (email: string) => email.trim().toLowerCase();
export const pareceEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
