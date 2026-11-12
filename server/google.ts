/**
 * Entrar com Google (rodada 5, 15/10/2026), feito pelo SERVIDOR (fluxo PKCE do Supabase Auth): o navegador só é levado
 * ao Google e volta para `/api/sessao/google/retorno`; quem troca o código pela sessão é o servidor, com o verificador
 * guardado num cookie HttpOnly assinado deste navegador. A sessão vira o cookie de sempre (`sessoes.ts`).
 *
 * As regras da ligação:
 *  - o Google só abre uma conta que é o MESMO usuário do Supabase e que tem `app_metadata.google_conectado`: quem
 *    criou a conta de cliente pelo Google (ou ligou o Google antes de 16/10/2026). O Supabase liga sozinho um Google de
 *    mesmo e-mail a um usuário que já existe; essa ligação NÃO vale: é desfeita e a pessoa é mandada entrar com a senha
 *    (vale para o administrador, a equipe e os clientes);
 *  - um Google novo (o Supabase criou um usuário sem papel) vira conta de CLIENTE só depois de a pessoa confirmar o nome
 *    e o telefone (`/completar-cadastro`); se o e-mail já tem conta (de cliente ou da equipe), é recusado: entrar com a
 *    senha;
 *  - o "Conectar Conta Google" saiu (pedido da dona de 16/10/2026): o Google aparece só na página de entrar, para os
 *    clientes novos; quem já tem conta entra com a senha;
 *  - cancelar no Google, erro, cookie vencido ou de outro navegador: volta para a página de entrar com o aviso.
 *
 * TODAS AS LOJAS (11/11/2026, pedido da dona). O mesmo e-mail em duas lojas são duas contas sem ligação nenhuma (F1).
 * No Regra 3 o e-mail do Auth é o e-mail de verdade e o Google é a própria conta (como acima). Nas outras lojas a conta
 * do Auth tem o e-mail interno da loja, que o Google nunca alcança: lá o Google SÓ PROVA O E-MAIL. O usuário do Supabase
 * que o Google abriu (um novo, ou a conta do Regra 3 do mesmo e-mail, ligada sozinha pelo Supabase) nunca abre nada na
 * loja: a sessão dele acaba na hora, a ligação automática é desfeita e o usuário que nasceu só para isso é apagado. Com
 * o e-mail que o Google CONFIRMOU (`email_verified` da identidade Google, gravado pelo próprio Supabase):
 *  - a conta de cliente desta loja com esse e-mail: entra nela (a sessão é aberta pelo servidor, `entrarPeloServidor`);
 *  - nenhuma conta nesta loja: confirma o nome e o telefone (`/completar-cadastro`) e a conta de cliente nasce NESTA
 *    loja (sem senha; a pessoa cria uma pelo "Esqueci minha senha" se quiser);
 *  - o e-mail da equipe ou do administrador desta loja: recusado (entra com a senha);
 *  - o Google não confirmou o e-mail: recusado.
 * A regra da conta que já existe (11/11/2026): o cliente que tem conta com senha numa loja e entra pelo Google com o
 * mesmo e-mail, confirmado pelo Google, entra na conta DELA, só naquela loja. Vale também no Regra 3 (e a ligação fica
 * marcada, `google_conectado`). A equipe e o administrador continuam nunca entrando pelo Google sem a ligação antiga.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CHAVE_DAS_CONTAS, ErroDeAcesso, type Conta, type Repositorios } from '@/dados/repositorios';
import { CABECALHO_DA_ABA, PAGINA_DE_ENTRAR } from '@/dominio/destinos';
import { PAGINA_COMPLETAR_CADASTRO, type AvisoDoGoogle } from '@/dominio/google';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOJA_DE_TESTES } from '@/dominio/usuarios';
// só a mensagem (lida no pedido, depois de os dois módulos carregarem)
import { MENSAGEM_SEM_PERMISSAO } from './app';
import { CHAVES_DA_EQUIPE, CHAVES_DE_QUEM_PEDE, CHAVES_DO_CLIENTE } from './chaves-dos-metodos';
import type { Execucao } from './fonte-de-dados';
import {
  ErroDeAutenticacao,
  identidadeDasDeclaracoes,
  normalizarEmail,
  parDoPkce,
  pareceEmail,
  type Declaracoes,
  type ServicoDeAutenticacao,
  type SessaoDoSupabase,
  type MetadadosDoApp,
  type UsuarioDoSupabase,
} from './autenticacao';
import { buffetDoPedido, REGRA_3 } from './buffets';
import { ehEmailInterno, identidadeDoEmail, identidadeNoBuffet, type MembrosDosBuffets } from './membros';
import { caminhoDosCookies, enderecoDaLoja, pedidoEmHttps, type SessaoConferida, type Sessoes } from './sessoes';

export const MENSAGEM_GOOGLE_INDISPONIVEL = 'Entrar com Google ainda não está disponível.';
export const MENSAGEM_CADASTRO_PENDENTE_ACABOU = 'O tempo para concluir expirou. Entre novamente pelo Google.';
const MENSAGEM_JA_TEM_CONTA = 'Já existe uma conta com esse e-mail. Entre com o e-mail e a senha.';

const COOKIE_DO_FLUXO = 'encomendas_google';
const COOKIE_PENDENTE = 'encomendas_google_pendente';
const CAMINHO_DO_GOOGLE = '/api/sessao/google';
/** O caminho dos cookies do Google: o das rotas, com o nome da loja na frente pela loja com barra (03/11/2026). */
const caminhoDosCookiesDoGoogle = (c: Context) => `${caminhoDosCookies(c)}/sessao/google`;
/** Uma página desta loja para os redirecionamentos do Google: com o nome da loja na frente pela loja com barra. */
const naLoja = (c: Context, pagina: string) => `${c.get('prefixoDaLoja') ?? ''}${pagina}`;
/** O tempo para escolher a conta no Google e voltar. */
const VALIDADE_DO_FLUXO = 10 * 60 * 1000;
/** O tempo para confirmar o nome e o telefone. */
const VALIDADE_DO_PENDENTE = 30 * 60 * 1000;

interface Fluxo {
  /** O verificador do PKCE. */
  v: string;
  /** Para onde voltar. */
  r: string;
  /** Vale até (ms). */
  x: number;
  /** A vaga da aba que começou (a volta do Google não traz o cabeçalho da aba): a sessão abre nela. */
  b?: string;
  /** O buffet do endereço que começou (F1): a volta só vale no mesmo buffet. */
  f?: string;
}
interface Pendente {
  a: string;
  t: string;
  r: string;
  x: number;
  /** O buffet do endereço (F1). */
  f?: string;
}
/**
 * A conta nova pelo Google esperando a confirmação numa loja que NÃO é o Regra 3 (11/11/2026): só o e-mail que o Google
 * provou (já sem sessão nenhuma do Supabase) e o nome que ele mandou, assinados pelo servidor e só desta loja.
 */
interface PendenteDaLoja {
  /** Marca deste tipo (nunca confundido com o pendente do Regra 3). */
  k: 'prova';
  /** O e-mail confirmado pelo Google. */
  e: string;
  /** O nome que o Google mandou (só para preencher). */
  n: string;
  r: string;
  x: number;
  /** O buffet do endereço que começou. */
  f: string;
}

export interface DependenciasDoGoogle {
  autenticacao: ServicoDeAutenticacao;
  /** Os dados deste pedido HTTP (a mesma execução das outras rotas). */
  execucaoDo(c: Context): Execucao;
  sessoes: Sessoes;
  agora: () => number;
  /** Abre a sessão pelo papel da participação no buffet (o mesmo de entrar com a senha). */
  abrirPeloPapel(c: Context, sessao: SessaoDoSupabase): Promise<SessaoConferida>;
  /** Para onde ir depois de abrir (o mesmo de entrar com a senha: a administradora da plataforma, a Administração geral). */
  destinoDepoisDeAbrir(c: Context, aberta: SessaoConferida, voltar: unknown): Promise<string>;
  /** As participações nos buffets (F1): a conta nova pelo Google ganha a dela, na loja onde nasceu. */
  membros: MembrosDosBuffets;
  /** A vitrine do Regra 3 fechada (só para os administradores): a conta nova pelo Google é recusada. */
  fechadoAosClientes(c: Context): boolean;
  /**
   * O segredo que assina os cookies do fluxo. Na Vercel cada pedido pode cair numa instância diferente: o segredo vem
   * do ambiente (o mesmo em todas). Sem ele, um novo a cada vez que o servidor liga (um processo só).
   */
  segredoDosCookies?: Uint8Array;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Entrar com Google em TODAS as lojas (11/11/2026; de 27/10 até aqui só no Regra 3). Os cookies assinados do fluxo levam
 * o buffet do endereço que começou e a volta confere que é o mesmo. Na raiz do endereço principal (o entrar geral dos
 * administradores) o Google não existe: o botão some (`oculto`) e as rotas recusam.
 */
export function rotasDoGoogle(app: Hono, d: DependenciasDoGoogle) {
  const { autenticacao, sessoes, agora } = d;

  // a raiz do endereço principal (só administradores, sem loja de cliente): sem Google
  app.use('/api/sessao/google/*', async (c, next) => {
    if (!c.get('raiz')) return next();
    if (c.req.path.replace(/\/+$/, '') === CAMINHO_DO_GOOGLE && c.req.method === 'GET') return c.json({ disponivel: false, oculto: true });
    return c.json({ erro: MENSAGEM_GOOGLE_INDISPONIVEL, acesso: true }, 403);
  });
  app.use(CAMINHO_DO_GOOGLE, async (c, next) => {
    if (!c.get('raiz')) return next();
    return c.json({ disponivel: false, oculto: true });
  });
  // a chave que assina os cookies do Google: a do ambiente, ou nova a cada vez que o servidor liga (um fluxo dura minutos)
  const chave = d.segredoDosCookies ?? randomBytes(32);
  const assinar = (dados: string) => createHmac('sha256', chave).update(dados).digest('base64url');

  function gravar(c: Context, nome: string, valor: object, validade: number, sameSite: 'Lax' | 'Strict') {
    const dados = Buffer.from(JSON.stringify(valor), 'utf8').toString('base64url');
    setCookie(c, nome, `${dados}.${assinar(dados)}`, {
      httpOnly: true,
      // o retorno do Google é uma navegação vinda de outro site: o cookie do fluxo precisa de Lax para chegar
      sameSite,
      path: caminhoDosCookiesDoGoogle(c),
      secure: pedidoEmHttps(c),
      maxAge: Math.ceil(validade / 1000),
    });
  }

  function ler<T extends { x: number }>(c: Context, nome: string): T | undefined {
    const valor = getCookie(c, nome);
    if (!valor || valor.length > 8000) return undefined;
    const [dados, assinatura] = valor.split('.');
    if (!dados || !assinatura) return undefined;
    const esperada = Buffer.from(assinar(dados));
    const recebida = Buffer.from(assinatura);
    if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return undefined;
    try {
      const lido = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')) as T;
      return typeof lido.x === 'number' && lido.x > agora() ? lido : undefined;
    } catch {
      return undefined;
    }
  }

  const apagar = (c: Context, nome: string) => {
    if (getCookie(c, nome) !== undefined) deleteCookie(c, nome, { path: caminhoDosCookiesDoGoogle(c) });
  };

  const enderecoDeRetorno = (c: Context) => `${enderecoDaLoja(c)}${CAMINHO_DO_GOOGLE}/retorno`;
  const paraEntrar = (c: Context, aviso: AvisoDoGoogle, voltar?: string) =>
    `${naLoja(c, PAGINA_DE_ENTRAR)}?${new URLSearchParams({ google: aviso, ...(voltar && voltar !== '/' && { voltar }) })}`;

  const lerCorpo = async (c: Context) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  /** As contas de cliente guardadas (só para conferir se um e-mail já tem conta). */
  function emailDeCliente(armazenamento: Storage, email: string): boolean {
    try {
      const contas = JSON.parse(armazenamento.getItem(CHAVE_DAS_CONTAS) ?? '[]') as Conta[];
      return Array.isArray(contas) && contas.some((c) => normalizarEmail(texto(c?.email)) === email);
    } catch {
      return false;
    }
  }

  /** As chaves para conferir um e-mail (contas de cliente e da equipe), lidas antes. */
  async function execucaoComContas(c: Context): Promise<Execucao> {
    const exec = d.execucaoDo(c);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...CHAVES_DO_CLIENTE, ...CHAVES_DA_EQUIPE]);
    return exec;
  }

  /** O e-mail já tem conta neste sistema (de cliente ou da equipe)? Roda dentro da execução de quem pede. */
  async function emailJaTemConta(repos: Repositorios, armazenamento: Storage, email: string): Promise<boolean> {
    if (emailDeCliente(armazenamento, email)) return true;
    return (await repos.usuarios.listar()).some((m) => normalizarEmail(m.login) === email);
  }

  /**
   * Um usuário do Supabase que nasceu agora pelo Google e não virou conta: some (sem papel e só com o Google, não abre
   * nada e só atrapalharia o e-mail depois). Qualquer outro só tem a sessão encerrada.
   */
  async function descartarNovo(sessao: SessaoDoSupabase, usuarioId: string) {
    await sessoes.descartar(sessao);
    const u = await autenticacao.admin.obter(usuarioId).catch(() => undefined);
    if (u && !u.appMetadata.papel && (u.provedores ?? []).every((p) => p === 'google'))
      await autenticacao.admin.apagar(u.id).catch((e: unknown) => console.error('Usuário do Google sem conta não apagado.', e instanceof Error ? e.message : e));
  }

  /** As declarações em vigor de uma sessão (renova se o token de acesso venceu). */
  async function declaracoesDe(sessao: SessaoDoSupabase): Promise<{ sessao: SessaoDoSupabase; d: Declaracoes } | undefined> {
    const d = await autenticacao.verificar(sessao.tokenDeAcesso);
    if (d) return { sessao, d };
    try {
      const nova = await autenticacao.renovar(sessao.tokenDeRenovacao);
      const dn = await autenticacao.verificar(nova.tokenDeAcesso);
      return dn ? { sessao: nova, d: dn } : undefined;
    } catch {
      return undefined;
    }
  }

  /** A ligação que o Supabase fez sozinho, pelo e-mail, sai (a conta fica como era). */
  const desfazerLigacaoAutomatica = (sessao: SessaoDoSupabase) =>
    autenticacao.google.desligar(sessao.tokenDeAcesso).catch((e: unknown) => console.error('Google: ligação automática não desfeita.', e instanceof Error ? e.message : e));

  /** O usuário do Auth, com uma segunda tentativa (uma falha passageira não deixa o usuário do Google para trás). */
  async function obterUsuario(usuarioId: string): Promise<UsuarioDoSupabase | undefined> {
    try {
      return await autenticacao.admin.obter(usuarioId);
    } catch {
      try {
        return await autenticacao.admin.obter(usuarioId);
      } catch (erro) {
        console.error('Google: usuário não lido.', erro instanceof Error ? erro.message : erro);
        return undefined;
      }
    }
  }

  /** O e-mail que o Google confirmou para este usuário (a identidade Google gravada pelo Supabase); sem ela, nada. */
  function provaDe(usuario: UsuarioDoSupabase | undefined): { usuario: UsuarioDoSupabase; email: string; nome: string } | undefined {
    const google = usuario?.google;
    if (!usuario || !google?.verificado) return undefined;
    const email = normalizarEmail(google.email);
    return pareceEmail(email) && !ehEmailInterno(email) ? { usuario, email, nome: google.nome } : undefined;
  }

  /**
   * A conta que já existe e que o Google vai abrir pela primeira vez (11/11/2026, revisão de segurança): se o e-mail dela
   * nunca foi provado (nunca usou um link de senha, não nasceu pelo Google, o Google nunca entrou nela), qualquer pessoa
   * pode ter criado a conta com o e-mail de outra e ficado com a senha. Então a senha vira uma sorteada (ninguém sabe),
   * TODAS as sessões dela acabam (no Supabase e aqui, `valido_desde`) e a marca `email_provado` fica: só acontece uma
   * vez. `extra`: o que mais gravar junto (no Regra 3, a ligação com o Google).
   */
  async function provarEmailDaConta(usuarioId: string, extra: MetadadosDoApp = {}): Promise<void> {
    const u = await autenticacao.admin.obter(usuarioId);
    if (!u) throw new ErroDeAutenticacao('credenciais', 'Google: a conta não existe mais');
    if (u.appMetadata.email_provado === true || u.appMetadata.google_conectado === true) {
      if (Object.keys(extra).length) await autenticacao.admin.atualizar(u.id, { appMetadata: { ...u.appMetadata, ...extra, email_provado: true } });
      return;
    }
    const trocado = await autenticacao.admin.atualizar(u.id, { senha: randomBytes(32).toString('base64url'), appMetadata: { ...u.appMetadata, ...extra, email_provado: true } });
    // a hora da troca pelo relógio do Supabase (como a senha redefinida pelo administrador, `garantirUsuario`)
    const desde = trocado.atualizadoEm ?? Math.floor(agora() / 1000);
    await autenticacao.admin.atualizar(u.id, { appMetadata: { ...trocado.appMetadata, valido_desde: desde } });
    await sessoes.encerrarDoUsuario(u.id, desde);
  }

  /** Uma sessão nova do usuário `usuarioId`, aberta pelo servidor e conferida (precisa ser dele). */
  async function sessaoPeloServidor(usuarioId: string): Promise<SessaoDoSupabase> {
    const sessao = await autenticacao.admin.entrarPeloServidor(usuarioId);
    if ((await autenticacao.verificar(sessao.tokenDeAcesso))?.sub !== usuarioId) {
      await sessoes.descartar(sessao);
      throw new ErroDeAutenticacao('credenciais', 'Google: a sessão aberta não é desta conta');
    }
    return sessao;
  }

  /**
   * No Regra 3 (11/11/2026): a conta de cliente ATIVA do Regra 3 deste usuário, com o mesmo e-mail que o Google
   * confirmou, fica ligada ao Google (`google_conectado`) e entra (com o e-mail provado: `provarEmailDaConta`). A equipe
   * e o administrador, nunca.
   */
  async function ligarClienteConfirmado(declaracoes: Declaracoes): Promise<boolean> {
    const noRegra3 = await identidadeNoBuffet(d.membros, REGRA_3, declaracoes);
    if (noRegra3?.papel !== 'cliente' || !noRegra3.ativo) return false;
    const prova = provaDe(await obterUsuario(declaracoes.sub));
    if (!prova || prova.email !== normalizarEmail(noRegra3.email)) return false;
    await provarEmailDaConta(prova.usuario.id, { google_conectado: true });
    return true;
  }

  /**
   * O usuário do Supabase que o Google abriu numa loja que não é o Regra 3 não abre nada aqui (11/11/2026): se nasceu
   * agora (sem papel, sem participação, só com o Google), some; se é uma conta do Regra 3 que o Supabase ligou sozinho ao
   * Google, a ligação sai (a conta do Regra 3 fica como era). A sessão dele acaba SEMPRE, mesmo com uma falha no meio.
   */
  async function largarUsuarioDoGoogle(sessao: SessaoDoSupabase, usuario: UsuarioDoSupabase | undefined) {
    try {
      if (!usuario) return;
      const novo = !usuario.appMetadata.papel && (usuario.provedores ?? []).every((p) => p === 'google') && !(await d.membros.doUsuario(usuario.id));
      if (novo) await autenticacao.admin.apagar(usuario.id);
      else if (usuario.appMetadata.google_conectado !== true) await desfazerLigacaoAutomatica(sessao);
    } catch (erro) {
      console.error('Google: o usuário do Google não foi largado.', erro instanceof Error ? erro.message : erro);
    } finally {
      await sessoes.descartar(sessao);
    }
  }

  /**
   * A volta do Google numa loja que não é o Regra 3 (11/11/2026): o e-mail confirmado pelo Google abre a conta de cliente
   * DESTA loja com esse e-mail (a sessão é aberta pelo servidor), ou leva a criar a conta nesta loja. Nunca abre a conta
   * de outra loja, nem a da equipe ou do administrador daqui.
   */
  async function voltaNaLoja(c: Context, sessao: SessaoDoSupabase, declaracoes: Declaracoes, voltar: string, recusar: (aviso: AvisoDoGoogle) => Response) {
    const buffet = buffetDoPedido(c).id;
    const usuario = await obterUsuario(declaracoes.sub);
    await largarUsuarioDoGoogle(sessao, usuario);
    const prova = provaDe(usuario);
    if (!prova) return recusar('nao-verificado');
    const membro = await d.membros.porEmail(buffet, prova.email);
    if (membro) {
      if (membro.papel !== 'cliente') return recusar('nao-conectado');
      if (!membro.ativo) return recusar('desativada');
      try {
        // a primeira vez do Google numa conta com o e-mail nunca provado: a senha e as sessões de antes acabam
        await provarEmailDaConta(membro.usuarioId);
        const aberta = await d.abrirPeloPapel(c, await sessaoPeloServidor(membro.usuarioId));
        return c.redirect(naLoja(c, await d.destinoDepoisDeAbrir(c, aberta, voltar)), 302);
      } catch (erro) {
        if (erro instanceof ErroDeAutenticacao && erro.motivo === 'bloqueado') return recusar('desativada');
        if (erro instanceof ErroDeAcesso && erro.message === MENSAGEM_CONTA_DESATIVADA) return recusar('desativada');
        if (!(erro instanceof ErroDeAcesso)) console.error('Google: a conta da loja não abriu.', erro instanceof Error ? erro.message : erro);
        return recusar('sem-conta');
      }
    }
    if (await (await execucaoComContas(c)).executar((repos, armazenamento) => emailJaTemConta(repos, armazenamento, prova.email))) return recusar('ja-tem-conta');
    gravar(c, COOKIE_PENDENTE, { k: 'prova', e: prova.email, n: prova.nome, r: voltar, x: agora() + VALIDADE_DO_PENDENTE, f: buffet } satisfies PendenteDaLoja, VALIDADE_DO_PENDENTE, 'Strict');
    return c.redirect(naLoja(c, PAGINA_COMPLETAR_CADASTRO), 302);
  }

  /** A conta nova pelo Google esperando a confirmação numa loja que não é o Regra 3 (só desta loja). */
  function pendenteDaLoja(c: Context): PendenteDaLoja | undefined {
    const buffet = buffetDoPedido(c).id;
    if (buffet === REGRA_3) return undefined;
    const p = ler<PendenteDaLoja>(c, COOKIE_PENDENTE);
    return p && p.k === 'prova' && p.f === buffet && typeof p.e === 'string' && pareceEmail(p.e) && !ehEmailInterno(p.e) ? p : undefined;
  }

  /**
   * Confirma o nome e o telefone numa loja que não é o Regra 3: a conta de cliente nasce NESTA loja (o usuário do Auth
   * com o e-mail interno da loja, sem senha, e a participação) e a pessoa já entra. Uma falha no meio não deixa usuário
   * solto.
   */
  async function concluirNaLoja(c: Context, p: PendenteDaLoja, dados: { nome: string; sobrenome: string; whatsapp: string }) {
    const buffet = buffetDoPedido(c).id;
    const email = p.e;
    const identidade = identidadeDoEmail(buffet, email);
    let semConta: string | undefined;
    try {
      if (await d.membros.porEmail(buffet, email)) throw new ErroDeAcesso(MENSAGEM_JA_TEM_CONTA);
      const exec = await execucaoComContas(c);
      if (await exec.executar((repos, armazenamento) => emailJaTemConta(repos, armazenamento, email))) throw new ErroDeAcesso(MENSAGEM_JA_TEM_CONTA);
      const usuario = await autenticacao.admin.criar({ email: identidade, appMetadata: { papel: 'cliente', buffet_id: buffet, email_provado: true } });
      semConta = usuario.id;
      const conta = await exec.executar(async (repos) => {
        const criada = await repos.contas.criar({ nome: dados.nome, sobrenome: dados.sobrenome, email, senha: globalThis.crypto.randomUUID() });
        const completa: Conta = { ...criada, dados: { nomeCompleto: `${dados.nome} ${dados.sobrenome}`, email, whatsapp: dados.whatsapp } };
        await repos.contas.salvar(completa);
        return completa;
      });
      await autenticacao.admin.atualizar(usuario.id, { appMetadata: { papel: 'cliente', conta_id: conta.id, buffet_id: buffet, email_provado: true } });
      await d.membros.gravar({ buffetId: buffet, usuarioId: usuario.id, email, papel: 'cliente', contaId: conta.id, ativo: true });
      semConta = undefined; // ligado: daqui em diante o usuário fica
      const aberta = await d.abrirPeloPapel(c, await sessaoPeloServidor(usuario.id));
      apagar(c, COOKIE_PENDENTE);
      return c.json({ papel: aberta.papel, destino: await d.destinoDepoisDeAbrir(c, aberta, p.r), cliente: { ...conta, resumoDaSenha: '' } });
    } catch (erro) {
      if (semConta) {
        const id = semConta;
        await d.membros.apagar(id).catch(() => undefined);
        await autenticacao.admin.apagar(id).catch((e: unknown) => console.error('Google: usuário sem conta não apagado.', e instanceof Error ? e.message : e));
      }
      if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'ja-existe') return c.json({ erro: MENSAGEM_JA_TEM_CONTA, acesso: true }, 400);
      console.error('Google: conta nova não criada.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: 'Não foi possível criar a conta agora. Tente novamente.' }, 502);
    }
  }

  /** O Google está ligado no Supabase? (a tela mostra o botão ativo ou desligado) */
  app.get('/api/sessao/google', async (c) => c.json({ disponivel: await autenticacao.google.disponivel() }));

  /** Começa a entrar pelo Google: devolve o endereço do Google (a tela leva o navegador até lá). */
  app.post('/api/sessao/google/entrar', async (c) => {
    if (!(await autenticacao.google.disponivel())) return c.json({ erro: MENSAGEM_GOOGLE_INDISPONIVEL, acesso: true }, 503);
    const corpo = await lerCorpo(c);
    const { verificador, desafio } = await parDoPkce();
    let url: string;
    try {
      url = await autenticacao.google.enderecoParaEntrar(enderecoDeRetorno(c), desafio);
    } catch (erro) {
      console.error('Google: não foi possível começar.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: MENSAGEM_GOOGLE_INDISPONIVEL, acesso: true }, 503);
    }
    const voltar = texto(corpo.voltar);
    const aba = c.req.header(CABECALHO_DA_ABA);
    gravar(c, COOKIE_DO_FLUXO, { v: verificador, r: voltar, x: agora() + VALIDADE_DO_FLUXO, ...(aba && { b: aba }), f: buffetDoPedido(c).id } satisfies Fluxo, VALIDADE_DO_FLUXO, 'Lax');
    return c.json({ url });
  });

  /** A volta do Google (pelo Supabase): troca o código, aplica as regras da ligação e leva a pessoa à tela certa. */
  app.get('/api/sessao/google/retorno', async (c) => {
    const fluxo = ler<Fluxo>(c, COOKIE_DO_FLUXO);
    apagar(c, COOKIE_DO_FLUXO);
    const voltar = fluxo?.r ?? '';
    const recusar = (aviso: AvisoDoGoogle) => c.redirect(paraEntrar(c, aviso, voltar), 302);
    // sem o fluxo, ou começado em outro buffet (F1): como vencido
    if (!fluxo || fluxo.f !== buffetDoPedido(c).id) return c.redirect(paraEntrar(c, 'expirou'), 302);
    if (fluxo.b) sessoes.naAba(c, fluxo.b);
    const codigoDoErro = c.req.query('error_code') ?? c.req.query('error');
    if (codigoDoErro) {
      if (codigoDoErro === 'signup_disabled') return recusar('cadastro-fechado');
      if (codigoDoErro === 'user_banned') return recusar('desativada');
      if (codigoDoErro === 'access_denied') return recusar('cancelado');
      console.error('Google: voltou com erro.', codigoDoErro, texto(c.req.query('error_description')).slice(0, 200));
      return recusar('erro');
    }
    const codigo = c.req.query('code') ?? '';
    if (!codigo || codigo.length > 500) return recusar('erro');
    let sessao: SessaoDoSupabase;
    try {
      sessao = await autenticacao.google.trocarCodigo(codigo, fluxo.v);
    } catch (erro) {
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'bloqueado') return recusar('desativada');
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'cadastro-fechado') return recusar('cadastro-fechado');
      console.error('Google: código não trocado.', erro instanceof Error ? erro.message : erro);
      return recusar('erro');
    }
    const declaracoes = await autenticacao.verificar(sessao.tokenDeAcesso);
    if (!declaracoes) {
      await sessoes.descartar(sessao);
      return recusar('erro');
    }
    // fora do Regra 3: o Google só prova o e-mail; a conta é a desta loja (11/11/2026)
    if (buffetDoPedido(c).id !== REGRA_3) return voltaNaLoja(c, sessao, declaracoes, voltar, recusar);
    const id = identidadeDasDeclaracoes(declaracoes);

    // uma conta que já existe: com papel (as antigas) ou com participação em algum buffet (F1)
    if (id.papel || (await d.membros.doUsuario(id.usuarioId))) {
      // uma conta que já existe: só se o Google foi ligado de propósito (nunca pela ligação automática do e-mail), ou
      // (11/11/2026) se é a conta de CLIENTE do Regra 3 com o mesmo e-mail, confirmado pelo Google: a ligação fica
      if (!id.googleConectado) {
        let ligou = false;
        try {
          ligou = await ligarClienteConfirmado(declaracoes);
        } catch (erro) {
          console.error('Google: a conta do Regra 3 não foi ligada.', erro instanceof Error ? erro.message : erro);
        }
        if (!ligou) {
          await desfazerLigacaoAutomatica(sessao);
          await sessoes.descartar(sessao);
          return recusar('nao-conectado');
        }
        // as sessões de antes (inclusive a que o Google acabou de abrir) podem ter acabado: uma nova, desta conta
        await sessoes.descartar(sessao);
        try {
          sessao = await sessaoPeloServidor(declaracoes.sub);
        } catch (erro) {
          console.error('Google: a conta do Regra 3 não abriu.', erro instanceof Error ? erro.message : erro);
          return recusar('erro');
        }
      }
      try {
        const aberta = await d.abrirPeloPapel(c, sessao);
        return c.redirect(naLoja(c, await d.destinoDepoisDeAbrir(c, aberta, voltar)), 302);
      } catch (erro) {
        if (erro instanceof ErroDeAcesso && erro.message === MENSAGEM_CONTA_DESATIVADA) return recusar('desativada');
        if (erro instanceof ErroDeAcesso && erro.message === MENSAGEM_LOJA_DE_TESTES) return recusar('loja-de-testes');
        return recusar('sem-conta');
      }
    }

    // um Google novo: vira cliente só depois de confirmar o nome e o telefone, e nunca por cima de uma conta que existe
    const email = normalizarEmail(texto(declaracoes.email));
    const naoVerificado = declaracoes.user_metadata?.email_verified === false;
    if (!email || naoVerificado || (await (await execucaoComContas(c)).executar((repos, armazenamento) => emailJaTemConta(repos, armazenamento, email)))) {
      await descartarNovo(sessao, id.usuarioId);
      return recusar('ja-tem-conta');
    }
    gravar(c, COOKIE_PENDENTE, { a: sessao.tokenDeAcesso, t: sessao.tokenDeRenovacao, r: voltar, x: agora() + VALIDADE_DO_PENDENTE, f: buffetDoPedido(c).id } satisfies Pendente, VALIDADE_DO_PENDENTE, 'Strict');
    return c.redirect(naLoja(c, PAGINA_COMPLETAR_CADASTRO), 302);
  });

  /** A conta nova pelo Google que espera a confirmação: o e-mail e o nome que o Google mandou (só para preencher). */
  async function pendenteValido(c: Context) {
    if (buffetDoPedido(c).id !== REGRA_3) return undefined;
    const pendente = ler<Pendente>(c, COOKIE_PENDENTE);
    if (!pendente || pendente.f !== REGRA_3 || typeof pendente.a !== 'string' || typeof pendente.t !== 'string') return undefined;
    const atual = await declaracoesDe({ tokenDeAcesso: pendente.a, tokenDeRenovacao: pendente.t });
    // já tem conta (papel antigo ou participação, F1): não está mais esperando
    if (!atual || identidadeDasDeclaracoes(atual.d).papel || (await d.membros.doUsuario(atual.d.sub))) return undefined;
    return { pendente, ...atual };
  }

  app.get('/api/sessao/google/pendente', async (c) => {
    const daLoja = pendenteDaLoja(c);
    if (daLoja) return c.json({ email: daLoja.e, nome: texto(daLoja.n).slice(0, 120) });
    const p = await pendenteValido(c);
    if (!p) {
      apagar(c, COOKIE_PENDENTE);
      return c.json({ erro: MENSAGEM_CADASTRO_PENDENTE_ACABOU, acesso: true }, 404);
    }
    const meta = p.d.user_metadata ?? {};
    const nome = texto(meta.full_name) || texto(meta.name);
    return c.json({ email: normalizarEmail(texto(p.d.email)), nome: nome.slice(0, 120) });
  });

  /** Confirma o nome e o telefone: cria a conta de cliente ligada a este usuário do Google e já entra. */
  app.post('/api/sessao/google/concluir', async (c) => {
    if (d.fechadoAosClientes(c)) return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
    const corpo = await lerCorpo(c);
    const nome = texto(corpo.nome).trim().slice(0, 80);
    const sobrenome = texto(corpo.sobrenome).trim().slice(0, 80);
    const whatsapp = texto(corpo.whatsapp).trim().slice(0, 30);
    const digitos = whatsapp.replace(/\D/g, '').length;
    if (!nome || !sobrenome) return c.json({ erro: 'Preencha o nome e o sobrenome.', acesso: true }, 400);
    if (digitos !== 10 && digitos !== 11) return c.json({ erro: 'Informe o WhatsApp com DDD.', acesso: true }, 400);
    const daLoja = pendenteDaLoja(c);
    if (daLoja) return concluirNaLoja(c, daLoja, { nome, sobrenome, whatsapp });
    const p = await pendenteValido(c);
    if (!p) {
      apagar(c, COOKIE_PENDENTE);
      return c.json({ erro: MENSAGEM_CADASTRO_PENDENTE_ACABOU, acesso: true }, 400);
    }
    const email = normalizarEmail(texto(p.d.email));
    try {
      const conta = await (await execucaoComContas(c)).executar(async (repos, armazenamento) => {
        if (await emailJaTemConta(repos, armazenamento, email)) throw new ErroDeAcesso(MENSAGEM_JA_TEM_CONTA);
        const criada = await repos.contas.criar({ nome, sobrenome, email, senha: globalThis.crypto.randomUUID() });
        const completa: Conta = { ...criada, dados: { nomeCompleto: `${nome} ${sobrenome}`, email, whatsapp } };
        await repos.contas.salvar(completa);
        return completa;
      });
      await autenticacao.admin.atualizar(p.d.sub, { appMetadata: { papel: 'cliente', conta_id: conta.id, google_conectado: true, buffet_id: REGRA_3, email_provado: true } });
      // a participação no Regra 3 (aqui o Google é a própria conta; F1)
      await d.membros.gravar({ buffetId: REGRA_3, usuarioId: p.d.sub, email, papel: 'cliente', contaId: conta.id, ativo: true });
      // o token novo traz o papel e a conta
      const nova = await autenticacao.renovar(p.sessao.tokenDeRenovacao);
      const aberta = await d.abrirPeloPapel(c, nova);
      apagar(c, COOKIE_PENDENTE);
      return c.json({ papel: aberta.papel, destino: await d.destinoDepoisDeAbrir(c, aberta, p.pendente.r), cliente: { ...conta, resumoDaSenha: '' } });
    } catch (erro) {
      if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
      console.error('Google: conta nova não criada.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: 'Não foi possível criar a conta agora. Tente novamente.' }, 502);
    }
  });

  /** Desistiu de criar a conta: o usuário do Google que nasceu agora some (nas outras lojas ele já sumiu na volta). */
  app.post('/api/sessao/google/cancelar', async (c) => {
    const p = await pendenteValido(c);
    apagar(c, COOKIE_PENDENTE);
    if (p) await descartarNovo(p.sessao, p.d.sub);
    return c.json({ cancelado: true });
  });
}
