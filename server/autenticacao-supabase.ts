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

const semSessaoGuardada = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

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
      return 'nao-autorizado';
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
  return {
    id: u.id,
    email: (u.email ?? '').toLowerCase(),
    appMetadata: (u.app_metadata ?? {}) as MetadadosDoApp,
    bloqueado: !!banidoAte && Date.parse(banidoAte) > Date.now(),
    jaEntrou: !!u.last_sign_in_at,
  };
}

/**
 * `app_metadata` do Supabase guarda também o provedor (`provider`, `providers`). Ao gravar, vão só os campos deste
 * sistema; os que ficarem `undefined` são apagados (o Supabase junta o que vai com o que já existe).
 */
const metadadosParaGravar = (m: MetadadosDoApp) => ({ papel: m.papel ?? null, conta_id: m.conta_id ?? null, valido_desde: m.valido_desde ?? null });

export function criarAutenticacaoSupabase(config: ConfiguracaoDaAutenticacao, opcoes: { criarCliente?: (url: string, chave: string) => SupabaseClient } = {}): ServicoDeAutenticacao {
  const criar = opcoes.criarCliente ?? ((url: string, chave: string) => createClient(url, chave, semSessaoGuardada));
  const publico = () => criar(config.url, config.chavePublicavel);
  // um cliente só para conferir os tokens: a chave pública do projeto fica guardada nele entre os pedidos
  const conferidor = publico();
  const admin = criar(config.url, config.chaveSecreta).auth.admin;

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
    admin: {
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
    },
  };
}
