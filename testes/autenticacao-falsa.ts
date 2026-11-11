/**
 * Um Supabase Auth de mentira, na memória, para os testes do servidor (fase B1). Faz o que o servidor espera do de
 * verdade: o token de acesso vence em 1 hora (pelo relógio do teste), leva `app_metadata` do momento em que foi
 * emitido, a renovação troca o token de renovação, sair encerra a sessão (o token de acesso já emitido continua
 * assinado até vencer, como no Supabase), a conta bloqueada não entra nem renova, e o link do e-mail vale uma vez.
 *
 * O Google (rodada 5) também é de mentira: `escolherNoGoogle(endereco, { email })` faz o papel da pessoa escolhendo a
 * conta no Google e devolve o endereço de retorno com o `code`, como o Supabase devolveria. Como o Supabase de verdade,
 * um e-mail que já tem usuário é LIGADO sozinho a ele (a ligação automática pelo e-mail); um e-mail novo cria um usuário
 * sem papel (ou é recusado, com o cadastro fechado no projeto). O código só vale com o verificador certo e uma vez.
 *
 * Como o Supabase de verdade, há UM usuário por e-mail no projeto inteiro (sem diferença de maiúsculas): criar ou trocar
 * para um e-mail que já existe é recusado (`ja-existe`), e entrar só olha o e-mail. É isso que faz os testes dos vários
 * buffets (F1) provarem que o mesmo e-mail em dois buffets só vira duas contas pela identidade interna (`membros.ts`).
 *
 * `criarAppDeTeste` monta o app do servidor com ela e com o administrador de teste (`ACESSO_ADM_DE_TESTE`).
 * `criarAcessoNoBuffet` cria uma conta de um buffet como o servidor cria (identidade do buffet e participação).
 */
import { criarApp, type OpcoesDoApp } from '../server/app';
import { garantirUsuario } from '../server/contas-de-acesso';
import type { MembrosDosBuffets } from '../server/membros';
import { criarBancoNaMemoria } from '../server/banco-de-chaves';
import { criarFonteSemEstado } from '../server/fonte-de-dados';
import type { ArmazenamentoDoServidor } from '../server/armazenamento';
import {
  desafioDoVerificador,
  ErroDeAutenticacao,
  normalizarEmail,
  type Declaracoes,
  type MetadadosDoApp,
  type ServicoDeAutenticacao,
  type SessaoDoSupabase,
  type UsuarioDoSupabase,
} from '../server/autenticacao';
import { ACESSO_ADM_DE_TESTE } from '../src/autenticacao/acesso-local';

interface Usuario {
  id: string;
  email: string;
  senha?: string;
  appMetadata: MetadadosDoApp;
  userMetadata: Record<string, unknown>;
  bloqueado: boolean;
  jaEntrou: boolean;
  provedores: string[];
  /** O e-mail da conta Google ligada, quando há. */
  google?: string;
  /** O que o Google disse desse e-mail (confirmado ou não) e o nome (a identidade Google, como o Supabase grava). */
  googleDados?: { verificado: boolean; nome: string };
  atualizadoEm: number;
  /** Quando foi criado (ISO; só os criados pelo servidor). */
  criadoEm?: string;
}
interface SessaoFalsa {
  id: string;
  usuarioId: string;
  entrouEm: number;
  metodo: string;
  renovacao: string;
  ativa: boolean;
}
interface FluxoDoGoogle {
  tipo: 'entrar' | 'conectar';
  retorno: string;
  desafio: string;
  usuarioId?: string;
}

const UMA_HORA = 60 * 60;
export const ENDERECO_DO_GOOGLE_FALSO = 'https://google.invalid/escolher-conta';

export function criarAutenticacaoFalsa(opcoes: { agora?: () => number; google?: boolean; cadastroAberto?: boolean } = {}) {
  const agora = opcoes.agora ?? Date.now;
  const segundos = () => Math.floor(agora() / 1000);
  const usuarios = new Map<string, Usuario>();
  const sessoes = new Map<string, SessaoFalsa>();
  const acessos = new Map<string, Declaracoes>();
  const links = new Map<string, string>();
  const fluxos = new Map<string, FluxoDoGoogle>();
  const codigos = new Map<string, { usuarioId: string; desafio: string }>();
  /** Os e-mails com link que "saíram" (para o teste pegar o `token_hash`). */
  const enviados: { email: string; endereco: string; tokenHash: string }[] = [];
  /** As identidades que entraram pelo servidor (`entrarPeloServidor`), para os testes conferirem. */
  const entradasPeloServidor: string[] = [];
  /** O que o projeto do Supabase tem ligado (os testes mudam). */
  const ajustes = { google: opcoes.google ?? true, cadastroAberto: opcoes.cadastroAberto ?? true, ligacaoManual: true };
  let contador = 0;
  const novoId = () => `${++contador}-${globalThis.crypto.randomUUID()}`;
  const porEmail = (email: string) => [...usuarios.values()].find((u) => u.email === normalizarEmail(email));
  const publico = (u: Usuario): UsuarioDoSupabase => ({
    id: u.id,
    email: u.email,
    appMetadata: { ...u.appMetadata },
    bloqueado: u.bloqueado,
    jaEntrou: u.jaEntrou,
    provedores: [...u.provedores],
    atualizadoEm: u.atualizadoEm,
    ...(u.criadoEm && { criadoEm: u.criadoEm }),
    ...(u.google && { google: { email: u.google, verificado: u.googleDados?.verificado ?? true, nome: u.googleDados?.nome ?? '' } }),
  });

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
      amr: [{ method: sessao.metodo, timestamp: sessao.entrouEm }],
      app_metadata: { ...(JSON.parse(JSON.stringify(u.appMetadata)) as Record<string, unknown>), providers: [...u.provedores] },
      user_metadata: { ...u.userMetadata },
    });
    sessao.renovacao = `renovacao-${novoId()}`;
    return { tokenDeAcesso: token, tokenDeRenovacao: sessao.renovacao };
  }

  function novaSessao(u: Usuario, metodo = 'password'): SessaoDoSupabase {
    if (u.bloqueado) throw new ErroDeAutenticacao('bloqueado', 'User is banned');
    u.jaEntrou = true;
    const sessao: SessaoFalsa = { id: novoId(), usuarioId: u.id, entrouEm: segundos(), metodo, renovacao: '', ativa: true };
    sessoes.set(sessao.id, sessao);
    return emitir(sessao);
  }

  /** O usuário de um token de acesso ainda válido (de uma sessão ativa). */
  const doToken = (token: string) => {
    const d = acessos.get(token);
    if (!d || d.exp <= segundos()) return undefined;
    const sessao = d.session_id ? sessoes.get(d.session_id) : undefined;
    return sessao?.ativa ? usuarios.get(d.sub) : undefined;
  };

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
    google: {
      async disponivel() {
        return ajustes.google;
      },
      async enderecoParaEntrar(retorno, desafio) {
        const id = novoId();
        fluxos.set(id, { tipo: 'entrar', retorno, desafio });
        return `${ENDERECO_DO_GOOGLE_FALSO}?fluxo=${id}`;
      },
      async enderecoParaConectar(token, retorno, desafio) {
        const u = doToken(token);
        if (!u) throw new ErroDeAutenticacao('credenciais', 'Invalid JWT');
        if (!ajustes.ligacaoManual) throw new ErroDeAutenticacao('nao-autorizado', 'Manual linking is disabled');
        const id = novoId();
        fluxos.set(id, { tipo: 'conectar', retorno, desafio, usuarioId: u.id });
        return `${ENDERECO_DO_GOOGLE_FALSO}?fluxo=${id}`;
      },
      async trocarCodigo(codigo, verificador) {
        const achado = codigos.get(codigo);
        codigos.delete(codigo);
        if (!achado) throw new ErroDeAutenticacao('link', 'invalid flow state, no valid flow state found');
        if ((await desafioDoVerificador(verificador)) !== achado.desafio) throw new ErroDeAutenticacao('link', 'code challenge does not match previously saved code verifier');
        const u = usuarios.get(achado.usuarioId);
        if (!u) throw new ErroDeAutenticacao('credenciais', 'User not found');
        return novaSessao(u, 'oauth');
      },
      async desligar(token) {
        const u = doToken(token);
        if (!u) throw new ErroDeAutenticacao('credenciais', 'Invalid JWT');
        if (!ajustes.ligacaoManual) throw new ErroDeAutenticacao('nao-autorizado', 'Manual linking is disabled');
        u.provedores = u.provedores.filter((p) => p !== 'google');
        delete u.google;
        delete u.googleDados;
      },
    },
    admin: {
      async listar() {
        return [...usuarios.values()].map(publico);
      },
      async obter(id) {
        const u = usuarios.get(id);
        return u && publico(u);
      },
      async criar({ email, senha, appMetadata, bloqueado }) {
        if (porEmail(email)) throw new ErroDeAutenticacao('ja-existe', 'A user with this email address has already been registered');
        if (senha !== undefined && senha.length < 6) throw new ErroDeAutenticacao('senha-fraca', 'Password should be at least 6 characters');
        const u: Usuario = {
          id: novoId(),
          email: normalizarEmail(email),
          ...(senha && { senha }),
          appMetadata: { ...appMetadata },
          userMetadata: {},
          bloqueado: !!bloqueado,
          jaEntrou: false,
          provedores: ['email'],
          atualizadoEm: segundos(),
          criadoEm: new Date(agora()).toISOString(),
        };
        usuarios.set(u.id, u);
        return publico(u);
      },
      async atualizar(id, { email, senha, appMetadata, bloqueado }) {
        const u = usuarios.get(id);
        if (!u) throw new ErroDeAutenticacao('outro', 'User not found');
        if (email && porEmail(email) && porEmail(email)!.id !== id) throw new ErroDeAutenticacao('ja-existe', 'email_exists');
        if (senha !== undefined && senha.length < 6) throw new ErroDeAutenticacao('senha-fraca', 'Password should be at least 6 characters');
        if (email) u.email = normalizarEmail(email);
        if (senha) {
          u.senha = senha;
          if (!u.provedores.includes('email')) u.provedores.push('email');
        }
        if (appMetadata) u.appMetadata = { ...u.appMetadata, ...appMetadata };
        if (bloqueado !== undefined) u.bloqueado = bloqueado;
        u.atualizadoEm = segundos();
        return publico(u);
      },
      async apagar(id) {
        usuarios.delete(id);
      },
      async gerarLinkDeSenha(identidade) {
        const u = porEmail(identidade);
        if (!u) return undefined;
        const tokenHash = `link-${novoId()}`;
        links.set(tokenHash, u.id);
        return tokenHash;
      },
      async entrarPeloServidor(usuarioId) {
        const u = usuarios.get(usuarioId);
        if (!u) throw new ErroDeAutenticacao('credenciais', 'User not found');
        entradasPeloServidor.push(u.email);
        return novaSessao(u, 'otp');
      },
    },
  };

  /**
   * A pessoa no Google: escolhe a conta (`email`) ou cancela. Devolve o endereço para onde o Supabase manda o
   * navegador de volta (o `retorno` do servidor, com `code` ou com o erro).
   */
  function escolherNoGoogle(endereco: string, escolha: { email: string; nome?: string; verificado?: boolean } | 'cancelar'): string {
    const id = new URL(endereco).searchParams.get('fluxo') ?? '';
    const fluxo = fluxos.get(id);
    if (!fluxo) throw new Error('Fluxo do Google desconhecido.');
    fluxos.delete(id);
    const voltar = (parametros: Record<string, string>) => `${fluxo.retorno}${fluxo.retorno.includes('?') ? '&' : '?'}${new URLSearchParams(parametros)}`;
    if (escolha === 'cancelar') return voltar({ error: 'access_denied', error_code: 'access_denied', error_description: 'The user denied the request' });
    const email = normalizarEmail(escolha.email);
    /** O que o Google diz do e-mail, gravado na identidade Google (o Supabase atualiza a cada entrada). */
    const googleDados = { verificado: escolha.verificado ?? true, nome: escolha.nome ?? '' };
    const codigo = (u: Usuario) => {
      const c = `codigo-${novoId()}`;
      codigos.set(c, { usuarioId: u.id, desafio: fluxo.desafio });
      return voltar({ code: c });
    };
    const jaLigado = [...usuarios.values()].find((u) => u.google === email);
    if (fluxo.tipo === 'conectar') {
      const u = usuarios.get(fluxo.usuarioId ?? '');
      if (!u) return voltar({ error: 'server_error', error_code: 'user_not_found', error_description: 'User not found' });
      if (jaLigado && jaLigado.id !== u.id) return voltar({ error: 'server_error', error_code: 'identity_already_exists', error_description: 'Identity is already linked to another user' });
      u.google = email;
      u.googleDados = googleDados;
      if (!u.provedores.includes('google')) u.provedores.push('google');
      return codigo(u);
    }
    if (jaLigado) {
      jaLigado.googleDados = googleDados;
      return codigo(jaLigado);
    }
    // a ligação automática do Supabase: o e-mail confirmado que já tem usuário fica com ele
    const doEmail = porEmail(email);
    // como o Supabase: só liga sozinho o e-mail que o Google confirmou
    if (doEmail && googleDados.verificado) {
      doEmail.google = email;
      doEmail.googleDados = googleDados;
      if (!doEmail.provedores.includes('google')) doEmail.provedores.push('google');
      return codigo(doEmail);
    }
    if (doEmail) return voltar({ error: 'server_error', error_code: 'email_exists', error_description: 'Email not verified by the provider' });
    if (!ajustes.cadastroAberto) return voltar({ error: 'access_denied', error_code: 'signup_disabled', error_description: 'Signups not allowed for this instance' });
    const novo: Usuario = {
      id: novoId(),
      email,
      appMetadata: {},
      userMetadata: { full_name: escolha.nome ?? '', email_verified: googleDados.verificado },
      bloqueado: false,
      jaEntrou: false,
      provedores: ['google'],
      google: email,
      googleDados,
      atualizadoEm: segundos(),
    };
    usuarios.set(novo.id, novo);
    return codigo(novo);
  }

  return {
    servico,
    enviados,
    entradasPeloServidor,
    /** As sessões ainda ativas do usuário com este e-mail (identidade) no Auth. */
    sessoesAtivasDe: (email: string) => {
      const u = porEmail(email);
      return u ? [...sessoes.values()].filter((x) => x.usuarioId === u.id && x.ativa).length : 0;
    },
    ajustes,
    escolherNoGoogle,
    usuarioPorEmail: (email: string) => {
      const u = porEmail(email);
      return u && publico(u);
    },
    /** Todos os usuários (os e-mails como estão no Auth: as identidades). */
    todos: () => [...usuarios.values()].map(publico),
    /** A própria pessoa muda `user_metadata` (o Supabase deixa): o servidor nunca pode confiar nisso. */
    mudarUserMetadata(email: string, dados: Record<string, unknown>) {
      const u = porEmail(email);
      if (u) u.userMetadata = { ...u.userMetadata, ...dados };
    },
  };
}

export type AutenticacaoFalsa = ReturnType<typeof criarAutenticacaoFalsa>;

/**
 * Uma conta de acesso de um buffet criada como o servidor cria (F1): o usuário do Auth com a identidade do buffet e a
 * participação com o e-mail de verdade. Para o administrador de um buffet (que a F4 vai criar pela plataforma).
 */
export async function criarAcessoNoBuffet(
  falsa: AutenticacaoFalsa,
  membros: MembrosDosBuffets,
  buffetId: string,
  conta: { email: string; senha: string; papel?: 'adm' | 'entregador' | 'cozinha' | 'cliente'; contaId?: string; ativo?: boolean },
) {
  const { usuario } = await garantirUsuario(
    falsa.servico,
    { email: conta.email, papel: conta.papel ?? 'adm', ...(conta.contaId && { contaId: conta.contaId }), ativo: conta.ativo ?? true, nome: '' },
    { senha: conta.senha, buffet: { id: buffetId, membros } },
  );
  return usuario;
}

/** O app do servidor com o Supabase Auth de mentira e o administrador de teste já cadastrado. */
export function criarAppDeTeste(armazenamento: ArmazenamentoDoServidor, opcoes: OpcoesDoApp & { falsa?: AutenticacaoFalsa } = {}) {
  const falsa = opcoes.falsa ?? criarAutenticacaoFalsa({ agora: opcoes.agora });
  if (!falsa.usuarioPorEmail(ACESSO_ADM_DE_TESTE.email))
    void falsa.servico.admin.criar({ email: ACESSO_ADM_DE_TESTE.email, senha: ACESSO_ADM_DE_TESTE.senha, appMetadata: { papel: 'adm' } });
  return criarApp(dadosDoTeste(armazenamento, opcoes), { ...opcoes, autenticacao: falsa.servico });
}

/**
 * Com `ENCOMENDAS_SEM_ESTADO=1` (o projeto de testes `sem-estado` do vitest), os mesmos testes rodam pela API sem estado
 * da Vercel: a fonte sem estado sobre um banco de mentira que grava no mesmo armazenamento (os testes continuam olhando
 * para ele). Estrita: uma chave lida fora do previsto (`chaves-dos-metodos.ts`) derruba o teste.
 */
function dadosDoTeste(armazenamento: ArmazenamentoDoServidor, opcoes: OpcoesDoApp) {
  if (process.env.ENCOMENDAS_SEM_ESTADO !== '1') return armazenamento;
  const fonte = criarFonteSemEstado(criarBancoNaMemoria(armazenamento), {
    medidorDeDistancia: opcoes.medidorDeDistancia,
    esperar: async () => undefined,
    avisar: () => undefined,
    estrito: process.env.ENCOMENDAS_CHAVES_ESTRITAS !== '0',
  });
  ((globalThis as Record<string, unknown>).__fontesDeTeste as unknown[] | undefined)?.push(fonte);
  return fonte;
}
