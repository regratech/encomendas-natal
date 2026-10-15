/**
 * Um Supabase Auth de mentira, na memória, para os testes do servidor (fase B1). Faz o que o servidor espera do de
 * verdade: o token de acesso vence em 1 hora (pelo relógio do teste), leva `app_metadata` do momento em que foi
 * emitido, a renovação troca o token de renovação, sair encerra a sessão (o token de acesso já emitido continua
 * assinado até vencer, como no Supabase), a conta bloqueada não entra nem renova, e o link do e-mail vale uma vez.
 *
 * `criarAppDeTeste` monta o app do servidor com ela e com o administrador de teste (`ACESSO_ADM_DE_TESTE`).
 */
import { criarApp, type OpcoesDoApp } from '../server/app';
import type { ArmazenamentoDoServidor } from '../server/armazenamento';
import { ErroDeAutenticacao, normalizarEmail, type Declaracoes, type MetadadosDoApp, type ServicoDeAutenticacao, type SessaoDoSupabase, type UsuarioDoSupabase } from '../server/autenticacao';
import { ACESSO_ADM_DE_TESTE } from '../src/autenticacao/acesso-local';

interface Usuario {
  id: string;
  email: string;
  senha?: string;
  appMetadata: MetadadosDoApp;
  userMetadata: Record<string, unknown>;
  bloqueado: boolean;
  jaEntrou: boolean;
}
interface SessaoFalsa {
  id: string;
  usuarioId: string;
  entrouEm: number;
  renovacao: string;
  ativa: boolean;
}

const UMA_HORA = 60 * 60;

export function criarAutenticacaoFalsa(opcoes: { agora?: () => number } = {}) {
  const agora = opcoes.agora ?? Date.now;
  const segundos = () => Math.floor(agora() / 1000);
  const usuarios = new Map<string, Usuario>();
  const sessoes = new Map<string, SessaoFalsa>();
  const acessos = new Map<string, Declaracoes>();
  const links = new Map<string, string>();
  /** Os e-mails com link que "saíram" (para o teste pegar o `token_hash`). */
  const enviados: { email: string; endereco: string; tokenHash: string }[] = [];
  let contador = 0;
  const novoId = () => `${++contador}-${globalThis.crypto.randomUUID()}`;
  const porEmail = (email: string) => [...usuarios.values()].find((u) => u.email === normalizarEmail(email));
  const publico = (u: Usuario): UsuarioDoSupabase => ({ id: u.id, email: u.email, appMetadata: { ...u.appMetadata }, bloqueado: u.bloqueado, jaEntrou: u.jaEntrou });

  function emitir(sessao: SessaoFalsa): SessaoDoSupabase {
    const u = usuarios.get(sessao.usuarioId)!;
    const token = `acesso-${novoId()}`;
    const iat = segundos();
    acessos.set(token, {
      sub: u.id,
      email: u.email,
      iat,
      exp: iat + UMA_HORA,
      session_id: sessao.id,
      amr: [{ method: 'password', timestamp: sessao.entrouEm }],
      app_metadata: JSON.parse(JSON.stringify(u.appMetadata)) as Record<string, unknown>,
      user_metadata: { ...u.userMetadata },
    });
    sessao.renovacao = `renovacao-${novoId()}`;
    return { tokenDeAcesso: token, tokenDeRenovacao: sessao.renovacao };
  }

  function novaSessao(u: Usuario): SessaoDoSupabase {
    if (u.bloqueado) throw new ErroDeAutenticacao('bloqueado', 'User is banned');
    u.jaEntrou = true;
    const sessao: SessaoFalsa = { id: novoId(), usuarioId: u.id, entrouEm: segundos(), renovacao: '', ativa: true };
    sessoes.set(sessao.id, sessao);
    return emitir(sessao);
  }

  const servico: ServicoDeAutenticacao = {
    async entrar(email, senha) {
      const u = porEmail(email);
      if (!u || !u.senha || u.senha !== senha) throw new ErroDeAutenticacao('credenciais', 'Invalid login credentials');
      return novaSessao(u);
    },
    async renovar(tokenDeRenovacao) {
      const sessao = [...sessoes.values()].find((s) => s.renovacao === tokenDeRenovacao && s.ativa);
      if (!sessao) throw new ErroDeAutenticacao('credenciais', 'Invalid Refresh Token');
      const u = usuarios.get(sessao.usuarioId);
      if (!u) throw new ErroDeAutenticacao('credenciais', 'User not found');
      if (u.bloqueado) throw new ErroDeAutenticacao('bloqueado', 'User is banned');
      return emitir(sessao);
    },
    async verificar(token) {
      const d = acessos.get(token);
      if (!d || d.exp <= segundos()) return null;
      return JSON.parse(JSON.stringify(d)) as Declaracoes;
    },
    async sair(token) {
      const d = acessos.get(token);
      const sessao = d?.session_id ? sessoes.get(d.session_id) : undefined;
      if (sessao) sessao.ativa = false;
    },
    async criarSenha(tokenHash, _tipo, senha) {
      const usuarioId = links.get(tokenHash);
      const u = usuarioId ? usuarios.get(usuarioId) : undefined;
      if (!u) throw new ErroDeAutenticacao('link', 'Email link is invalid or has expired');
      links.delete(tokenHash);
      if (senha.length < 6) throw new ErroDeAutenticacao('senha-fraca', 'Password should be at least 6 characters');
      u.senha = senha;
      return novaSessao(u);
    },
    async enviarLinkDeSenha(email, endereco) {
      const u = porEmail(email);
      if (!u) return; // o Supabase também não diz que o e-mail não tem conta
      const tokenHash = `link-${novoId()}`;
      links.set(tokenHash, u.id);
      enviados.push({ email: u.email, endereco, tokenHash });
    },
    admin: {
      async listar() {
        return [...usuarios.values()].map(publico);
      },
      async criar({ email, senha, appMetadata, bloqueado }) {
        if (porEmail(email)) throw new ErroDeAutenticacao('ja-existe', 'A user with this email address has already been registered');
        if (senha !== undefined && senha.length < 6) throw new ErroDeAutenticacao('senha-fraca', 'Password should be at least 6 characters');
        const u: Usuario = { id: novoId(), email: normalizarEmail(email), ...(senha && { senha }), appMetadata: { ...appMetadata }, userMetadata: {}, bloqueado: !!bloqueado, jaEntrou: false };
        usuarios.set(u.id, u);
        return publico(u);
      },
      async atualizar(id, { email, senha, appMetadata, bloqueado }) {
        const u = usuarios.get(id);
        if (!u) throw new ErroDeAutenticacao('outro', 'User not found');
        if (email && porEmail(email) && porEmail(email)!.id !== id) throw new ErroDeAutenticacao('ja-existe', 'email_exists');
        if (senha !== undefined && senha.length < 6) throw new ErroDeAutenticacao('senha-fraca', 'Password should be at least 6 characters');
        if (email) u.email = normalizarEmail(email);
        if (senha) u.senha = senha;
        if (appMetadata) u.appMetadata = { ...u.appMetadata, ...appMetadata };
        if (bloqueado !== undefined) u.bloqueado = bloqueado;
        return publico(u);
      },
      async apagar(id) {
        usuarios.delete(id);
      },
    },
  };

  return {
    servico,
    enviados,
    usuarioPorEmail: (email: string) => {
      const u = porEmail(email);
      return u && publico(u);
    },
    /** A própria pessoa muda `user_metadata` (o Supabase deixa): o servidor nunca pode confiar nisso. */
    mudarUserMetadata(email: string, dados: Record<string, unknown>) {
      const u = porEmail(email);
      if (u) u.userMetadata = { ...u.userMetadata, ...dados };
    },
  };
}

export type AutenticacaoFalsa = ReturnType<typeof criarAutenticacaoFalsa>;

/** O app do servidor com o Supabase Auth de mentira e o administrador de teste já cadastrado. */
export function criarAppDeTeste(armazenamento: ArmazenamentoDoServidor, opcoes: OpcoesDoApp & { falsa?: AutenticacaoFalsa } = {}) {
  const falsa = opcoes.falsa ?? criarAutenticacaoFalsa({ agora: opcoes.agora });
  if (!falsa.usuarioPorEmail(ACESSO_ADM_DE_TESTE.email))
    void falsa.servico.admin.criar({ email: ACESSO_ADM_DE_TESTE.email, senha: ACESSO_ADM_DE_TESTE.senha, appMetadata: { papel: 'adm' } });
  return criarApp(armazenamento, { ...opcoes, autenticacao: falsa.servico });
}
