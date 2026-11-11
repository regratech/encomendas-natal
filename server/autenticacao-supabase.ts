/**
 * O `ServicoDeAutenticacao` sobre o Supabase Auth (fase B1). Roda só no servidor:
 *
 * - o que a pessoa faz (entrar, renovar, sair, criar a senha, pedir o link) usa a chave PUBLICÁVEL, num cliente novo a
 *   cada vez (nenhuma sessão de uma pessoa fica guardada num cliente que outra pessoa usa);
 * - a conferência do token usa `getClaims`, que confere a assinatura com a chave pública do projeto (JWKS, guardada em
 *   memória pela própria biblioteca) sem ir ao Supabase a cada pedido;
 * - o que só o servidor faz (criar, mudar, bloquear e apagar usuários, gravar `app_metadata`) usa a chave SECRETA, que
 *   nunca sai do servidor.
 */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { buscarMedido } from './medicao';
import { ErroDeAutenticacao, type Declaracoes, type MetadadosDoApp, type MotivoDoErro, type ServicoDeAutenticacao, type SessaoDoSupabase, type UsuarioDoSupabase } from './autenticacao';

export interface ConfiguracaoDaAutenticacao {
  url: string;
  chavePublicavel: string;
  chaveSecreta: string;
}

/** As variáveis do Supabase Auth, se estiverem todas presentes. */
export function configuracaoDaAutenticacao(ambiente: NodeJS.ProcessEnv = process.env): ConfiguracaoDaAutenticacao | undefined {
  const url = ambiente.SUPABASE_URL?.trim();
  const chavePublicavel = ambiente.SUPABASE_PUBLISHABLE_KEY?.trim();
  const chaveSecreta = ambiente.SUPABASE_SECRET_KEY?.trim();
  return url && chavePublicavel && chaveSecreta ? { url, chavePublicavel, chaveSecreta } : undefined;
}

/** Banido por cerca de 100 anos: é assim que o Supabase guarda "conta desativada" (`'none'` tira). */
export const BLOQUEIO_SEM_FIM = '876000h';

// `buscarMedido`: as idas ao Supabase Auth contam na medição do pedido (`medicao.ts`)
const semSessaoGuardada = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: buscarMedido } };

/** O motivo da recusa pelo código do Supabase (a mensagem original nunca leva chave nem senha). */
export function motivoDoErro(erro: { code?: string; status?: number; message?: string } | null | undefined): MotivoDoErro {
  switch (erro?.code) {
    case 'invalid_credentials':
    case 'email_not_confirmed':
    case 'user_not_found':
      return 'credenciais';
    case 'user_banned':
      return 'bloqueado';
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'invite_not_found':
      return 'link';
    case 'weak_password':
    case 'same_password':
      return 'senha-fraca';
    case 'email_exists':
    case 'user_already_exists':
      return 'ja-existe';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'limite';
    case 'email_address_not_authorized':
    case 'manual_linking_disabled':
    case 'provider_disabled':
    case 'validation_failed':
      return 'nao-autorizado';
    case 'signup_disabled':
      return 'cadastro-fechado';
    case 'identity_already_exists':
      return 'ja-existe';
    case 'bad_code_verifier':
      return 'link';
  }
  if (erro?.status === 429) return 'limite';
  if (erro?.status === 400 && /invalid login credentials/i.test(erro.message ?? '')) return 'credenciais';
  return 'outro';
}

function falha(acao: string, erro: { code?: string; status?: number; message?: string } | null | undefined): ErroDeAutenticacao {
  return new ErroDeAutenticacao(motivoDoErro(erro), `${acao}: ${erro?.message ?? 'erro desconhecido'}`);
}

function sessaoDe(dados: { session: { access_token: string; refresh_token: string } | null } | null, acao: string): SessaoDoSupabase {
  if (!dados?.session) throw new ErroDeAutenticacao('outro', `${acao}: o Supabase não devolveu a sessão`);
  return { tokenDeAcesso: dados.session.access_token, tokenDeRenovacao: dados.session.refresh_token };
}

export function usuarioDe(u: User): UsuarioDoSupabase {
  const banidoAte = (u as User & { banned_until?: string | null }).banned_until;
  const doApp = (u.app_metadata ?? {}) as MetadadosDoApp & { providers?: unknown };
  const listados = Array.isArray(doApp.providers) ? (doApp.providers as unknown[]) : [];
  const provedores = [...new Set([...listados, ...(u.identities ?? []).map((i) => i.provider)])].filter((p): p is string => typeof p === 'string');
  const atualizado = u.updated_at ? Date.parse(u.updated_at) : NaN;
  const google = identidadeGoogle(u);
  return {
    id: u.id,
    email: (u.email ?? '').toLowerCase(),
    appMetadata: doApp,
    bloqueado: !!banidoAte && Date.parse(banidoAte) > Date.now(),
    jaEntrou: !!u.last_sign_in_at,
    provedores,
    ...(Number.isFinite(atualizado) && { atualizadoEm: Math.floor(atualizado / 1000) }),
    ...(u.created_at && { criadoEm: u.created_at }),
    ...(google && { google }),
  };
}

/**
 * A identidade Google do usuário, pelo que o Supabase gravou dela (`identity_data`, vinda do Google). Com mais de uma
 * conta Google ligada, a da entrada mais recente (a desta volta do Google).
 */
export function identidadeGoogle(u: User): UsuarioDoSupabase['google'] {
  const quando = (i: { last_sign_in_at?: string | null; updated_at?: string | null }) => Date.parse(i.last_sign_in_at ?? i.updated_at ?? '') || 0;
  const identidade = (u.identities ?? []).filter((i) => i.provider === 'google').sort((a, b) => quando(b) - quando(a))[0];
  if (!identidade) return undefined;
  const dados = (identidade.identity_data ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const email = texto(dados.email).toLowerCase();
  if (!email) return undefined;
  return { email, verificado: dados.email_verified === true, nome: (texto(dados.full_name) || texto(dados.name)).slice(0, 120) };
}

/**
 * `app_metadata` do Supabase guarda também o provedor (`provider`, `providers`). Ao gravar, vão só os campos deste
 * sistema; os que ficarem `undefined` são apagados (o Supabase junta o que vai com o que já existe).
 */
const metadadosParaGravar = (m: MetadadosDoApp) => ({
  papel: m.papel ?? null,
  conta_id: m.conta_id ?? null,
  valido_desde: m.valido_desde ?? null,
  // só quando vem: nenhuma outra gravação apaga a ligação com o Google sem querer
  ...(m.google_conectado !== undefined && { google_conectado: m.google_conectado }),
  // o e-mail provado (11/11/2026): também só quando vem
  ...(m.email_provado !== undefined && { email_provado: m.email_provado }),
  // o nome do administrador de um buffet (ficha do buffet): também só quando vem
  ...(m.nome !== undefined && { nome: m.nome }),
  // a marca do buffet da conta (F1): também só quando vem; sem ela a recuperação de `garantirUsuario` não achava a conta
  // no Supabase de verdade (o Auth de mentira dos testes guardava, este não gravava)
  ...(m.buffet_id !== undefined && { buffet_id: m.buffet_id }),
});

/** Quanto tempo vale a resposta "o Google está ligado no projeto?" (ms). */
const VALIDADE_DO_PROVEDOR = 60_000;

type Buscar = (endereco: string, init?: RequestInit) => Promise<Response>;

export function criarAutenticacaoSupabase(
  config: ConfiguracaoDaAutenticacao,
  opcoes: { criarCliente?: (url: string, chave: string) => SupabaseClient; buscar?: Buscar } = {},
): ServicoDeAutenticacao {
  const criar = opcoes.criarCliente ?? ((url: string, chave: string) => createClient(url, chave, semSessaoGuardada));
  const publico = () => criar(config.url, config.chavePublicavel);
  // um cliente só para conferir os tokens: a chave pública do projeto fica guardada nele entre os pedidos
  const conferidor = publico();
  const admin = criar(config.url, config.chaveSecreta).auth.admin;
  const buscar: Buscar = opcoes.buscar ?? ((endereco, init) => globalThis.fetch(endereco, init));
  const auth = `${config.url.replace(/\/+$/, '')}/auth/v1`;
  let provedor: { ligado: boolean; ate: number } | undefined;

  /**
   * Um pedido direto ao Supabase Auth (o fluxo do Google, que a biblioteca só faz no navegador): a chave publicável e,
   * quando há, o token da pessoa. A recusa vira `ErroDeAutenticacao` com o motivo pelo código do Supabase.
   */
  async function pedirAoAuth<T>(acao: string, caminho: string, init: RequestInit & { token?: string } = {}): Promise<T> {
    const { token, ...resto } = init;
    let resposta: Response;
    try {
      resposta = await buscar(`${auth}${caminho}`, {
        ...resto,
        headers: { apikey: config.chavePublicavel, ...(token && { Authorization: `Bearer ${token}` }), ...(resto.body ? { 'Content-Type': 'application/json' } : {}) },
      });
    } catch (erro) {
      throw new ErroDeAutenticacao('indisponivel', `${acao}: ${erro instanceof Error ? erro.message : 'sem conexão'}`);
    }
    const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resposta.ok) {
      const texto = (v: unknown) => (typeof v === 'string' ? v : undefined);
      const codigo = texto(corpo.error_code) ?? texto(corpo.code);
      const mensagem = texto(corpo.msg) ?? texto(corpo.message) ?? texto(corpo.error_description) ?? `HTTP ${resposta.status}`;
      throw falha(acao, { code: codigo, status: resposta.status, message: mensagem });
    }
    return corpo as T;
  }

  /** O caminho do Supabase Auth que começa o Google (PKCE com S256), voltando para `retorno`. */
  const caminhoDoGoogle = (base: string, retorno: string, desafio: string, extra: Record<string, string> = {}) =>
    `${base}?${new URLSearchParams({ provider: 'google', redirect_to: retorno, code_challenge: desafio, code_challenge_method: 's256', ...extra })}`;

  return {
    async entrar(email, senha) {
      const { data, error } = await publico().auth.signInWithPassword({ email, password: senha });
      if (error) throw falha('Entrar', error);
      return sessaoDe(data, 'Entrar');
    },
    async renovar(tokenDeRenovacao) {
      const { data, error } = await publico().auth.refreshSession({ refresh_token: tokenDeRenovacao });
      if (error) throw falha('Renovar a sessão', error);
      return sessaoDe(data, 'Renovar a sessão');
    },
    async verificar(tokenDeAcesso) {
      if (!tokenDeAcesso || tokenDeAcesso.length > 8000) return null;
      try {
        const { data, error } = await conferidor.auth.getClaims(tokenDeAcesso);
        if (error || !data?.claims?.sub) return null;
        return data.claims as unknown as Declaracoes;
      } catch {
        return null;
      }
    },
    async sair(tokenDeAcesso) {
      // `local`: só esta sessão (a pessoa pode estar dentro em outro aparelho)
      const { error } = await admin.signOut(tokenDeAcesso, 'local');
      if (error && error.status !== 401 && error.status !== 403 && error.status !== 404) throw falha('Sair', error);
    },
    async criarSenha(tokenHash, tipo, senha) {
      const cliente = publico();
      const { data, error } = await cliente.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
      if (error) throw falha('Conferir o link', error);
      const sessao = sessaoDe(data, 'Conferir o link');
      // o cliente desta pessoa (novo, só para este pedido) já está com a sessão do link
      const troca = await cliente.auth.updateUser({ password: senha });
      if (troca.error) throw falha('Criar a senha', troca.error);
      // trocar a senha pode encerrar as outras sessões; a desta conta segue valendo (renovada se preciso)
      return sessao;
    },
    async enviarLinkDeSenha(email, enderecoDaPagina) {
      const { error } = await publico().auth.resetPasswordForEmail(email, { redirectTo: enderecoDaPagina });
      if (error) throw falha('Enviar o link', error);
    },
    google: {
      async disponivel() {
        if (provedor && provedor.ate > Date.now()) return provedor.ligado;
        try {
          const ajustes = await pedirAoAuth<{ external?: Record<string, unknown> }>('Ler os provedores', '/settings');
          provedor = { ligado: ajustes.external?.google === true, ate: Date.now() + VALIDADE_DO_PROVEDOR };
        } catch {
          provedor = { ligado: false, ate: Date.now() + 5_000 };
        }
        return provedor.ligado;
      },
      async enderecoParaEntrar(retorno, desafio) {
        return `${auth}${caminhoDoGoogle('/authorize', retorno, desafio)}`;
      },
      async enderecoParaConectar(tokenDeAcesso, retorno, desafio) {
        const caminho = caminhoDoGoogle('/user/identities/authorize', retorno, desafio, { skip_http_redirect: 'true' });
        const { url } = await pedirAoAuth<{ url?: unknown }>('Conectar o Google', caminho, { token: tokenDeAcesso });
        if (typeof url !== 'string' || !url.startsWith('https://')) throw new ErroDeAutenticacao('outro', 'Conectar o Google: o Supabase não devolveu o endereço');
        return url;
      },
      async trocarCodigo(codigo, verificador) {
        const corpo = await pedirAoAuth<{ access_token?: unknown; refresh_token?: unknown }>('Trocar o código do Google', '/token?grant_type=pkce', {
          method: 'POST',
          body: JSON.stringify({ auth_code: codigo, code_verifier: verificador }),
        });
        if (typeof corpo.access_token !== 'string' || typeof corpo.refresh_token !== 'string')
          throw new ErroDeAutenticacao('outro', 'Trocar o código do Google: o Supabase não devolveu a sessão');
        return { tokenDeAcesso: corpo.access_token, tokenDeRenovacao: corpo.refresh_token };
      },
      async desligar(tokenDeAcesso) {
        const usuario = await pedirAoAuth<{ identities?: { identity_id?: unknown; provider?: unknown }[] }>('Ler as identidades', '/user', { token: tokenDeAcesso });
        for (const identidade of usuario.identities ?? []) {
          if (identidade.provider !== 'google' || typeof identidade.identity_id !== 'string') continue;
          await pedirAoAuth('Desligar o Google', `/user/identities/${encodeURIComponent(identidade.identity_id)}`, { method: 'DELETE', token: tokenDeAcesso });
        }
      },
    },
    admin: {
      async obter(id) {
        const { data, error } = await admin.getUserById(id);
        if (error?.status === 404 || (!error && !data.user)) return undefined;
        if (error) throw falha('Ler o usuário', error);
        return usuarioDe(data.user);
      },
      async listar() {
        const todos: UsuarioDoSupabase[] = [];
        for (let pagina = 1; ; pagina++) {
          const { data, error } = await admin.listUsers({ page: pagina, perPage: 1000 });
          if (error) throw falha('Listar os usuários', error);
          todos.push(...data.users.map(usuarioDe));
          if (data.users.length < 1000) return todos;
        }
      },
      async criar({ email, senha, appMetadata, bloqueado }) {
        const { data, error } = await admin.createUser({
          email,
          ...(senha && { password: senha }),
          // a conta já nasce confirmada: quem cria é o servidor (cliente pela tela de sempre, equipe pela dona)
          email_confirm: true,
          app_metadata: metadadosParaGravar(appMetadata),
          ...(bloqueado && { ban_duration: BLOQUEIO_SEM_FIM }),
        });
        if (error || !data.user) throw falha('Criar o usuário', error);
        return usuarioDe(data.user);
      },
      async atualizar(id, { email, senha, appMetadata, bloqueado }) {
        const { data, error } = await admin.updateUserById(id, {
          ...(email && { email, email_confirm: true }),
          ...(senha && { password: senha }),
          ...(appMetadata && { app_metadata: metadadosParaGravar(appMetadata) }),
          ...(bloqueado !== undefined && { ban_duration: bloqueado ? BLOQUEIO_SEM_FIM : 'none' }),
        });
        if (error || !data.user) throw falha('Atualizar o usuário', error);
        return usuarioDe(data.user);
      },
      async apagar(id) {
        const { error } = await admin.deleteUser(id);
        if (error) throw falha('Apagar o usuário', error);
      },
      async gerarLinkDeSenha(identidade) {
        const { data, error } = await admin.generateLink({ type: 'recovery', email: identidade });
        if (error && motivoDoErro(error) === 'credenciais') return undefined;
        if (error && error.status === 404) return undefined;
        if (error) throw falha('Gerar o link', error);
        return data.properties?.hashed_token || undefined;
      },
      async entrarPeloServidor(usuarioId) {
        // o e-mail do usuário que JÁ existe (o link de entrar criaria um usuário novo para um e-mail sem conta)
        const lido = await admin.getUserById(usuarioId);
        if (lido.error?.status === 404 || (!lido.error && !lido.data.user)) throw new ErroDeAutenticacao('credenciais', 'Entrar pelo servidor: sem usuário');
        if (lido.error) throw falha('Ler o usuário', lido.error);
        const email = lido.data.user.email;
        if (!email) throw new ErroDeAutenticacao('credenciais', 'Entrar pelo servidor: usuário sem e-mail');
        // o link de entrar (sem e-mail: `generateLink` só devolve) conferido aqui mesmo, num cliente novo deste pedido
        const { data, error } = await admin.generateLink({ type: 'magiclink', email });
        if (error && (error.status === 404 || motivoDoErro(error) === 'credenciais')) throw new ErroDeAutenticacao('credenciais', 'Entrar pelo servidor: sem usuário');
        if (error) throw falha('Gerar o link de entrar', error);
        const tokenHash = data.properties?.hashed_token;
        if (!tokenHash || data.user?.id !== usuarioId) throw new ErroDeAutenticacao('credenciais', 'Entrar pelo servidor: o link não é deste usuário');
        const conferido = await publico().auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
        if (conferido.error) throw falha('Entrar pelo servidor', conferido.error);
        const sessao = sessaoDe(conferido.data, 'Entrar pelo servidor');
        if (conferido.data.user?.id !== usuarioId) {
          await admin.signOut(sessao.tokenDeAcesso, 'local').catch(() => undefined);
          throw new ErroDeAutenticacao('credenciais', 'Entrar pelo servidor: a sessão não é deste usuário');
        }
        return sessao;
      },
    },
  };
}
