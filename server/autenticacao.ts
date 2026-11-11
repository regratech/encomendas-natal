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
  /**
   * Vários buffets (F1): o buffet do usuário, gravado nas contas criadas desde a F1. Não decide acesso (quem decide é a
   * participação em `membros_dos_buffets`); só impede que um usuário de outro buffet passe pelo caminho das contas
   * antigas do Regra 3.
   */
  buffet_id?: string;
  /** Sessões abertas antes deste instante (segundos) não valem mais: senha redefinida pelo administrador. */
  valido_desde?: number;
  /**
   * A conta Google desta pessoa foi ligada de propósito (rodada 5, 15/10/2026): ela conectou estando dentro com a senha
   * ("Conectar Conta Google") ou criou a conta de cliente pelo Google. Sem isso, entrar pelo Google é recusado, mesmo
   * que o Supabase tenha ligado o Google sozinho por ser o mesmo e-mail.
   */
  google_conectado?: boolean;
  /**
   * O e-mail desta conta já foi provado pela própria pessoa (11/11/2026): ela usou um link de senha que chegou nele,
   * criou a conta pelo Google ou o Google já entrou nela. Sem a marca, a primeira entrada pelo Google numa conta com
   * senha troca a senha por uma sorteada e acaba todas as sessões dela (quem criou a conta com o e-mail de outra pessoa
   * perde o acesso); depois a marca fica.
   */
  email_provado?: boolean;
  /** O nome do administrador de um buffet, como a administradora da plataforma escreveu (ficha do buffet, 28/10/2026). */
  nome?: string;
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
  /** Os provedores ligados ao usuário ('email', 'google'). */
  provedores?: string[];
  /** A última mudança no usuário, pelo relógio do Supabase (segundos). */
  atualizadoEm?: number;
  /** Quando o usuário foi criado (ISO). */
  criadoEm?: string;
  /**
   * A identidade Google ligada ao usuário (11/11/2026), como o PRÓPRIO Supabase gravou ao entrar pelo Google (a pessoa
   * não muda): o e-mail da conta Google, se o Google confirmou esse e-mail, e o nome. É a prova do e-mail para entrar
   * com Google nas lojas.
   */
  google?: { email: string; verificado: boolean; nome: string };
}

export type MotivoDoErro =
  | 'credenciais'
  | 'bloqueado'
  | 'link'
  | 'senha-fraca'
  | 'ja-existe'
  | 'limite'
  | 'nao-autorizado'
  | 'indisponivel'
  | 'cadastro-fechado'
  | 'outro';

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
  /**
   * Entrar pelo Google (rodada 5): o fluxo PKCE feito pelo servidor. O navegador só é levado ao endereço do Google; o
   * código que volta é trocado aqui, com o verificador guardado no cookie deste navegador.
   */
  google: {
    /** O provedor Google está ligado no projeto do Supabase? */
    disponivel(): Promise<boolean>;
    /** O endereço para entrar pelo Google, voltando para `retorno` (PKCE: `desafio` = SHA-256 do verificador). */
    enderecoParaEntrar(retorno: string, desafio: string): Promise<string>;
    /** O endereço para LIGAR o Google ao usuário desta sessão (ligação manual do Supabase). */
    enderecoParaConectar(tokenDeAcesso: string, retorno: string, desafio: string): Promise<string>;
    /** Troca o código que voltou pela sessão do Supabase. */
    trocarCodigo(codigo: string, verificador: string): Promise<SessaoDoSupabase>;
    /** Desliga a identidade Google do usuário desta sessão (a ligação que o Supabase fez sozinho, pelo e-mail). */
    desligar(tokenDeAcesso: string): Promise<void>;
  };
  /** Só o servidor (chave secreta). */
  admin: {
    listar(): Promise<UsuarioDoSupabase[]>;
    obter(id: string): Promise<UsuarioDoSupabase | undefined>;
    criar(dados: { email: string; senha?: string; appMetadata: MetadadosDoApp; bloqueado?: boolean }): Promise<UsuarioDoSupabase>;
    atualizar(id: string, dados: { email?: string; senha?: string; appMetadata?: MetadadosDoApp; bloqueado?: boolean }): Promise<UsuarioDoSupabase>;
    apagar(id: string): Promise<void>;
    /**
     * O link de trocar a senha (`token_hash`, tipo `recovery`) do usuário com esta identidade, SEM mandar e-mail: quem
     * manda é o servidor, pelo Resend (`carteiro-de-senha.ts`). Sem usuário: `undefined`.
     */
    gerarLinkDeSenha(identidade: string): Promise<string | undefined>;
    /**
     * Entrar com Google nas lojas (11/11/2026): a sessão do usuário com esta identidade, aberta SÓ pelo servidor (um link
     * de entrar gerado e conferido aqui mesmo, sem e-mail nenhum), depois de o Google provar o e-mail da pessoa. Nunca é
     * chamado sem essa prova. É pelo id do usuário que já existe (o link nunca cria usuário) e a sessão aberta precisa
     * ser dele. Sem usuário, ou a sessão de outro: `ErroDeAutenticacao` com o motivo `credenciais`.
     */
    entrarPeloServidor(usuarioId: string): Promise<SessaoDoSupabase>;
  };
}

/** Sem Supabase configurado: ninguém entra (nunca existe um acesso de reserva). */
export const autenticacaoIndisponivel: ServicoDeAutenticacao = (() => {
  const falhar = async (): Promise<never> => {
    throw new ErroDeAutenticacao('indisponivel', 'Supabase auth não configurado.');
  };
  return {
    entrar: falhar,
    renovar: falhar,
    verificar: async () => null,
    sair: async () => undefined,
    criarSenha: falhar,
    enviarLinkDeSenha: falhar,
    google: { disponivel: async () => false, enderecoParaEntrar: falhar, enderecoParaConectar: falhar, trocarCodigo: falhar, desligar: falhar },
    admin: { listar: falhar, obter: falhar, criar: falhar, atualizar: falhar, apagar: falhar, gerarLinkDeSenha: falhar, entrarPeloServidor: falhar },
  };
})();

/**
 * O papel e a conta de quem entrou, lidos SÓ de `app_metadata`. Desde a F1 (vários buffets) o papel e a conta valem pela
 * participação no buffet (`membros.ts`, `identidadeNoBuffet`); daqui saem o usuário, `valido_desde` e o Google.
 */
export function identidadeDasDeclaracoes(d: Declaracoes): {
  usuarioId: string;
  papel?: PapelDoUsuario;
  contaId?: string;
  validoDesde?: number;
  googleConectado: boolean;
} {
  const app = d.app_metadata ?? {};
  return {
    usuarioId: d.sub,
    ...(ehPapel(app.papel) && { papel: app.papel }),
    ...(typeof app.conta_id === 'string' && app.conta_id && { contaId: app.conta_id }),
    ...(typeof app.valido_desde === 'number' && { validoDesde: app.valido_desde }),
    googleConectado: app.google_conectado === true,
  };
}

/** O verificador e o desafio do PKCE (RFC 7636, S256). */
export async function parDoPkce(): Promise<{ verificador: string; desafio: string }> {
  const verificador = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(48))).toString('base64url');
  return { verificador, desafio: await desafioDoVerificador(verificador) };
}

export async function desafioDoVerificador(verificador: string): Promise<string> {
  const resumo = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador));
  return Buffer.from(resumo).toString('base64url');
}

/** Quando a pessoa entrou (segundos): o horário mais antigo de `amr`; sem ele, quando o token foi emitido. */
export function entrouEm(d: Declaracoes): number {
  const horarios = (d.amr ?? []).map((a) => a.timestamp).filter((t): t is number => typeof t === 'number');
  return horarios.length ? Math.min(...horarios) : (d.iat ?? 0);
}

export const normalizarEmail = (email: string) => email.trim().toLowerCase();
export const pareceEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
