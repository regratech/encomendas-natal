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
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CHAVE_DAS_CONTAS, ErroDeAcesso, type Conta, type Repositorios } from '@/dados/repositorios';
import { CABECALHO_DA_ABA, destinoDepoisDeEntrar, PAGINA_DE_ENTRAR } from '@/dominio/destinos';
import { PAGINA_COMPLETAR_CADASTRO, type AvisoDoGoogle } from '@/dominio/google';
import { MENSAGEM_CONTA_DESATIVADA } from '@/dominio/usuarios';
// só a mensagem (lida no pedido, depois de os dois módulos carregarem)
import { MENSAGEM_SEM_PERMISSAO } from './app';
import { CHAVES_DA_EQUIPE, CHAVES_DE_QUEM_PEDE, CHAVES_DO_CLIENTE } from './chaves-dos-metodos';
import type { Execucao } from './fonte-de-dados';
import { ErroDeAutenticacao, identidadeDasDeclaracoes, normalizarEmail, parDoPkce, type Declaracoes, type ServicoDeAutenticacao, type SessaoDoSupabase } from './autenticacao';
import { buffetDoPedido, REGRA_3 } from './buffets';
import type { MembrosDosBuffets } from './membros';
import { caminhoDosCookies, enderecoDaLoja, pedidoEmHttps, type SessaoConferida, type Sessoes } from './sessoes';

export const MENSAGEM_GOOGLE_INDISPONIVEL = 'Entrar com Google ainda não está disponível.';
export const MENSAGEM_CADASTRO_PENDENTE_ACABOU = 'O tempo para concluir acabou. Entre pelo Google de novo.';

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

export interface DependenciasDoGoogle {
  autenticacao: ServicoDeAutenticacao;
  /** Os dados deste pedido HTTP (a mesma execução das outras rotas). */
  execucaoDo(c: Context): Execucao;
  sessoes: Sessoes;
  agora: () => number;
  /** Abre a sessão pelo papel da participação no buffet (o mesmo de entrar com a senha). */
  abrirPeloPapel(c: Context, sessao: SessaoDoSupabase): Promise<SessaoConferida>;
  /** As participações nos buffets (F1): a conta nova pelo Google ganha a dela, no Regra 3. */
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
 * Vários buffets (F1): entrar com Google é SÓ do Regra 3 (lá o e-mail do Auth é o e-mail de verdade, e o Google liga a
 * conta pelo e-mail; nos outros buffets a conta do Auth tem o e-mail interno). Nos outros endereços o botão some
 * (`oculto`) e todas as rotas do Google recusam no servidor. Os cookies assinados do fluxo levam o buffet do endereço
 * que começou e a volta confere que é o mesmo.
 */
export function rotasDoGoogle(app: Hono, d: DependenciasDoGoogle) {
  const { autenticacao, sessoes, agora } = d;

  // antes de todas as rotas do Google: fora do Regra 3, recusado (a pergunta "está disponível?" responde que não, oculto)
  app.use('/api/sessao/google/*', async (c, next) => {
    if (buffetDoPedido(c).id === REGRA_3) return next();
    if (c.req.path.replace(/\/+$/, '') === CAMINHO_DO_GOOGLE && c.req.method === 'GET') return c.json({ disponivel: false, oculto: true });
    if (c.req.path === `${CAMINHO_DO_GOOGLE}/retorno`) return c.redirect(paraEntrar(c, 'indisponivel'), 302);
    return c.json({ erro: MENSAGEM_GOOGLE_INDISPONIVEL, acesso: true }, 403);
  });
  app.use(CAMINHO_DO_GOOGLE, async (c, next) => {
    if (buffetDoPedido(c).id === REGRA_3) return next();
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
    const id = identidadeDasDeclaracoes(declaracoes);

    // uma conta que já existe: com papel (as antigas) ou com participação em algum buffet (F1)
    if (id.papel || (await d.membros.doUsuario(id.usuarioId))) {
      // uma conta que já existe: só se o Google foi ligado de propósito (nunca pela ligação automática do e-mail)
      if (!id.googleConectado) {
        await autenticacao.google.desligar(sessao.tokenDeAcesso).catch((e: unknown) => console.error('Google: ligação automática não desfeita.', e instanceof Error ? e.message : e));
        await sessoes.descartar(sessao);
        return recusar('nao-conectado');
      }
      try {
        const aberta = await d.abrirPeloPapel(c, sessao);
        return c.redirect(naLoja(c, destinoDepoisDeEntrar(aberta.papel, voltar)), 302);
      } catch (erro) {
        if (erro instanceof ErroDeAcesso && erro.message === MENSAGEM_CONTA_DESATIVADA) return recusar('desativada');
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
    const pendente = ler<Pendente>(c, COOKIE_PENDENTE);
    if (!pendente || pendente.f !== buffetDoPedido(c).id) return undefined;
    const atual = await declaracoesDe({ tokenDeAcesso: pendente.a, tokenDeRenovacao: pendente.t });
    // já tem conta (papel antigo ou participação, F1): não está mais esperando
    if (!atual || identidadeDasDeclaracoes(atual.d).papel || (await d.membros.doUsuario(atual.d.sub))) return undefined;
    return { pendente, ...atual };
  }

  app.get('/api/sessao/google/pendente', async (c) => {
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
    const p = await pendenteValido(c);
    if (!p) {
      apagar(c, COOKIE_PENDENTE);
      return c.json({ erro: MENSAGEM_CADASTRO_PENDENTE_ACABOU, acesso: true }, 400);
    }
    const email = normalizarEmail(texto(p.d.email));
    try {
      const conta = await (await execucaoComContas(c)).executar(async (repos, armazenamento) => {
        if (await emailJaTemConta(repos, armazenamento, email)) throw new ErroDeAcesso('Já existe uma conta com esse e-mail. Entre com o e-mail e a senha.');
        const criada = await repos.contas.criar({ nome, sobrenome, email, senha: globalThis.crypto.randomUUID() });
        const completa: Conta = { ...criada, dados: { nomeCompleto: `${nome} ${sobrenome}`, email, whatsapp } };
        await repos.contas.salvar(completa);
        return completa;
      });
      await autenticacao.admin.atualizar(p.d.sub, { appMetadata: { papel: 'cliente', conta_id: conta.id, google_conectado: true, buffet_id: REGRA_3 } });
      // a participação no Regra 3 (o Google só existe lá; F1)
      await d.membros.gravar({ buffetId: REGRA_3, usuarioId: p.d.sub, email, papel: 'cliente', contaId: conta.id, ativo: true });
      // o token novo traz o papel e a conta
      const nova = await autenticacao.renovar(p.sessao.tokenDeRenovacao);
      const aberta = await d.abrirPeloPapel(c, nova);
      apagar(c, COOKIE_PENDENTE);
      return c.json({ papel: aberta.papel, destino: destinoDepoisDeEntrar(aberta.papel, p.pendente.r), cliente: { ...conta, resumoDaSenha: '' } });
    } catch (erro) {
      if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
      console.error('Google: conta nova não criada.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: 'Não foi possível criar a conta agora. Tente de novo.' }, 502);
    }
  });

  /** Desistiu de criar a conta: o usuário do Google que nasceu agora some. */
  app.post('/api/sessao/google/cancelar', async (c) => {
    const p = await pendenteValido(c);
    apagar(c, COOKIE_PENDENTE);
    if (p) await descartarNovo(p.sessao, p.d.sub);
    return c.json({ cancelado: true });
  });
}
