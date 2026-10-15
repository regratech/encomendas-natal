/**
 * API do servidor local. As regras continuam no repositório de sempre (`criarRepositoriosLocais`), agora rodando aqui
 * sobre os arquivos de `dados/`: a tela pede `{ grupo, metodo, args }` (ex.: pedidos.criar) e recebe o resultado.
 *
 * Desde a rodada de segurança de 14/10/2026, quem pede precisa ter entrado (`/api/sessao/...`): o administrador chama
 * qualquer método; o cliente, o entregador e a cozinha só o que `politica.ts` deixa, e a conta de quem pede vem da
 * sessão do servidor, nunca do que a tela manda. Sem sessão: 401; com sessão sem permissão: 403.
 */
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { importarSemSobrescrever } from '@/dados/migracao';
import { CHAVE_DO_LOGO_DO_BUFFET, criarRepositoriosLocais, ErroDeAcesso, ErroForaDeVenda } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import type { ArmazenamentoDoServidor } from './armazenamento';
import { criarEnviadorDeEmail } from './enviador-de-email';
import { contaSemSenha, regraPara, type QuemPede } from './politica';
import { COOKIE_DA_SESSAO, criarSessoes, DURACAO_DA_SESSAO, TIPOS_DE_SESSAO, type Sessoes, type TipoDeSessao } from './sessoes';

export const MENSAGEM_ENTRE_DE_NOVO = 'Entre de Novo para Continuar.';
export const MENSAGEM_SEM_PERMISSAO = 'Você Não Tem Acesso a Esta Ação.';
export const MENSAGEM_ADM_INCORRETO = 'E-mail ou Senha Incorretos.';

export interface OpcoesDoApp {
  /** As sessões (testes trocam o relógio; o servidor do dia a dia grava num arquivo); sem ela, só na memória. */
  sessoes?: Sessoes;
  /** O número do pedido novo pelo contador do banco (dados em tabelas, fase B2); sem ele, sai dos dados guardados. */
  reservarNumeroDoPedido?: (minimo: number) => Promise<number>;
}

export function criarApp(armazenamento: ArmazenamentoDoServidor, opcoes: OpcoesDoApp = {}) {
  const repos = criarRepositoriosLocais(armazenamento, { enviador: criarEnviadorDeEmail(), reservarNumeroDoPedido: opcoes.reservarNumeroDoPedido });
  const repositorios = repos as unknown as Record<string, Record<string, unknown>>;
  const sessoes = opcoes.sessoes ?? criarSessoes();
  // Um pedido por vez: duas gravações (dois clientes encomendando juntos) nunca se misturam.
  let fila: Promise<unknown> = Promise.resolve();
  const umPorVez = <T>(tarefa: () => Promise<T>): Promise<T> => {
    const resultado = fila.then(tarefa, tarefa);
    fila = resultado.catch(() => undefined);
    return resultado;
  };

  /** O cookie da sessão: só o servidor lê (HttpOnly) e só vai em pedidos do próprio sistema (SameSite=Strict). */
  function abrirSessao(c: Context, tipo: TipoDeSessao, dados: { contaId?: string; perfil?: string } = {}) {
    sessoes.encerrar(getCookie(c, COOKIE_DA_SESSAO[tipo])); // a sessão anterior deste navegador acaba
    const { codigo } = sessoes.criar(tipo, dados);
    setCookie(c, COOKIE_DA_SESSAO[tipo], codigo, {
      httpOnly: true,
      sameSite: 'Strict',
      path: '/api',
      secure: new URL(c.req.url).protocol === 'https:',
      maxAge: Math.floor(DURACAO_DA_SESSAO[tipo] / 1000),
    });
  }
  function fecharSessao(c: Context, tipo: TipoDeSessao) {
    const codigo = getCookie(c, COOKIE_DA_SESSAO[tipo]);
    sessoes.encerrar(codigo);
    if (codigo !== undefined) deleteCookie(c, COOKIE_DA_SESSAO[tipo], { path: '/api' });
  }

  /**
   * Quem pede, pelas sessões válidas. A conta da equipe precisa continuar ativa e com o mesmo perfil; a do cliente,
   * existir. Um cookie que não vale mais (vencido, conta desativada) é apagado e marca `perdida`.
   */
  async function quemPede(c: Context): Promise<QuemPede & { perdida: boolean }> {
    let perdida = false;
    const ler = (tipo: TipoDeSessao) => {
      const codigo = getCookie(c, COOKIE_DA_SESSAO[tipo]);
      const sessao = sessoes.ler(tipo, codigo);
      if (codigo !== undefined && !sessao) {
        perdida = true;
        fecharSessao(c, tipo);
      }
      return sessao;
    };
    const adm = !!ler('adm');
    const daEquipe = ler('equipe');
    const doCliente = ler('cliente');
    const membro = daEquipe?.contaId ? await repos.usuarios.obter(daEquipe.contaId) : undefined;
    const membroValido = membro?.ativo && membro.perfil === daEquipe?.perfil ? membro : undefined;
    if (daEquipe && !membroValido) {
      perdida = true;
      fecharSessao(c, 'equipe');
    }
    const cliente = doCliente?.contaId ? await repos.contas.obter(doCliente.contaId) : undefined;
    if (doCliente && !cliente) {
      perdida = true;
      fecharSessao(c, 'cliente');
    }
    return { adm, ...(membroValido && { membro: membroValido }), ...(cliente && { cliente }), perdida };
  }

  /** A resposta de uma recusa: 401 quando falta entrar (ou a sessão acabou), 403 quando entrou mas não tem permissão. */
  function recusar(c: Context, quem: QuemPede & { perdida: boolean }) {
    const entrou = quem.adm || !!quem.membro || !!quem.cliente;
    if (!entrou || quem.perdida) return c.json({ erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }, 401);
    return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
  }

  function responderErro(c: Context, erro: unknown) {
    if (erro instanceof ErroForaDeVenda) return c.json({ erro: erro.message, foraDeVenda: true }, 409);
    if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
    console.error(erro);
    return c.json({ erro: erro instanceof Error ? erro.message : String(erro) }, 500);
  }

  const lerCorpo = async (c: Context) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');

  const app = new Hono();

  // público: não diz nada além de "algo mudou"
  app.get('/api/versao', (c) => c.json({ versao: armazenamento.versao() }));

  /** As sessões abertas neste navegador (as telas perguntam ao abrir). */
  app.get('/api/sessao', async (c) => {
    const quem = await quemPede(c);
    return c.json({ adm: quem.adm, equipe: quem.membro ?? null, cliente: quem.cliente ? contaSemSenha(quem.cliente) : null });
  });

  // O acesso de TESTE do administrador (`acesso-adm.ts`), conferido só aqui no servidor. Trocar antes de hospedar.
  app.post('/api/sessao/adm', async (c) => {
    const corpo = await lerCorpo(c);
    const ok = texto(corpo.email).trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && texto(corpo.senha) === ACESSO_ADM.senha;
    if (!ok) return c.json({ erro: MENSAGEM_ADM_INCORRETO, acesso: true }, 400);
    abrirSessao(c, 'adm');
    return c.json({ adm: true });
  });

  app.post('/api/sessao/equipe', async (c) => {
    const corpo = await lerCorpo(c);
    try {
      const membro = await repos.usuarios.entrar(texto(corpo.login), texto(corpo.senha));
      abrirSessao(c, 'equipe', { contaId: membro.id, perfil: membro.perfil });
      return c.json({ equipe: membro });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  app.post('/api/sessao/cliente', async (c) => {
    const corpo = await lerCorpo(c);
    try {
      const conta = await repos.contas.entrar(texto(corpo.email), texto(corpo.senha));
      abrirSessao(c, 'cliente', { contaId: conta.id });
      return c.json({ cliente: contaSemSenha(conta) });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  /** Criar a conta do cliente já deixa a pessoa dentro. */
  app.post('/api/sessao/cliente/nova', async (c) => {
    const corpo = await lerCorpo(c);
    const dados = { nome: texto(corpo.nome).trim(), sobrenome: texto(corpo.sobrenome).trim(), email: texto(corpo.email), senha: texto(corpo.senha) };
    if (!dados.nome || !dados.email.trim() || !dados.senha) return c.json({ erro: 'Preencha Nome, E-mail e Senha.', acesso: true }, 400);
    try {
      const conta = await umPorVez(() => repos.contas.criar(dados));
      abrirSessao(c, 'cliente', { contaId: conta.id });
      return c.json({ cliente: contaSemSenha(conta) });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  /** Sair: o código deixa de valer no servidor. Sem `tipo`, sai de todas as sessões deste navegador. */
  app.post('/api/sessao/sair', async (c) => {
    const corpo = await lerCorpo(c);
    const tipos = TIPOS_DE_SESSAO.filter((t) => corpo.tipo === undefined || corpo.tipo === t);
    for (const tipo of tipos) fecharSessao(c, tipo);
    return c.json({ saiu: tipos });
  });

  /** O administrador redefiniu a senha de alguém da equipe: as sessões abertas dessa conta acabam. */
  function encerrarAoTrocarASenha(grupo: string, metodo: string, args: unknown[], resultado: unknown) {
    const dados = args[0] as { id?: unknown; senha?: unknown } | undefined;
    if (metodo !== 'salvar' || !dados || typeof dados.senha !== 'string' || !dados.senha) return;
    if (grupo === 'usuarios' && typeof dados.id === 'string') sessoes.encerrarDaConta(dados.id);
    if (grupo === 'entregadores') {
      const contaId = (resultado as { contaId?: unknown } | undefined)?.contaId;
      if (typeof contaId === 'string') sessoes.encerrarDaConta(contaId);
    }
  }

  app.post('/api/repositorio', async (c) => {
    const corpo = (await c.req.json().catch(() => null)) as { grupo?: unknown; metodo?: unknown; args?: unknown } | null;
    const { grupo, metodo, args = [] } = corpo ?? {};
    const alvo = typeof grupo === 'string' && Object.hasOwn(repositorios, grupo) ? repositorios[grupo] : undefined;
    const funcao = alvo && typeof metodo === 'string' && Object.hasOwn(alvo, metodo) ? alvo[metodo] : undefined;
    if (typeof funcao !== 'function' || !Array.isArray(args)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    const quem = await quemPede(c);
    // o administrador chama o método como está; os outros, só pela regra da política (negado por padrão)
    const regra = quem.adm ? undefined : regraPara(grupo as string, metodo as string, quem);
    if (!quem.adm && !regra) return recusar(c, quem);
    try {
      const resultado: unknown = await umPorVez(() => (regra ? regra(repos, args) : Promise.resolve(funcao(...args))));
      if (quem.adm) encerrarAoTrocarASenha(grupo as string, metodo as string, args, resultado);
      return c.json({ resultado: resultado ?? null, vazio: resultado === undefined });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  /**
   * Dados antigos de um navegador: entram só as chaves que o servidor ainda não tem. Só com a sessão do administrador
   * (o navegador da dona); sem ela, o navegador tenta de novo na próxima vez que abrir.
   */
  app.post('/api/migrar', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    const corpo = (await c.req.json().catch(() => null)) as { dados?: unknown } | null;
    const dados = corpo?.dados;
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    const importadas = await umPorVez(async () => importarSemSobrescrever(armazenamento, dados as Record<string, unknown>));
    return c.json({ importadas });
  });

  /**
   * O arquivo de uma foto ou vídeo de produto, com o tipo certo. Aceita pedidos de trecho (`Range`), que o navegador
   * usa para tocar e avançar o vídeo. O id nunca muda de conteúdo: o navegador pode guardar por muito tempo.
   */
  // O vídeo é pedido em vários trechos seguidos: o último arquivo lido fica à mão enquanto nada for gravado.
  let ultima: { id: string; versao: number; tipo: string; bytes: Buffer } | undefined;
  app.get('/api/midia/:id', (c) => {
    const id = c.req.param('id');
    if (ultima?.id !== id || ultima.versao !== armazenamento.versao()) {
      ultima = undefined;
      const texto = armazenamento.getItem(PREFIXO_DAS_MIDIAS + id);
      const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
      const achado = /^data:([^;,]+);base64,/.exec(conteudo.slice(0, 200));
      if (!achado) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      ultima = { id, versao: armazenamento.versao(), tipo: achado[1], bytes: Buffer.from(conteudo.slice(achado[0].length), 'base64') };
    }
    const { tipo, bytes } = ultima;
    const cabecalhos = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' };
    const trecho = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('Range') ?? '');
    if (!trecho || (!trecho[1] && !trecho[2])) return c.body(new Uint8Array(bytes), 200, { ...cabecalhos, 'Content-Length': String(bytes.length) });
    // "bytes=100-" (do 100 ao fim), "bytes=100-199" e "bytes=-500" (os últimos 500)
    const inicio = trecho[1] ? Number(trecho[1]) : Math.max(0, bytes.length - Number(trecho[2]));
    const fim = trecho[1] && trecho[2] ? Math.min(Number(trecho[2]), bytes.length - 1) : bytes.length - 1;
    if (inicio > fim || inicio >= bytes.length) return c.body(null, 416, { 'Content-Range': `bytes */${bytes.length}` });
    return c.body(new Uint8Array(bytes.subarray(inicio, fim + 1)), 206, {
      ...cabecalhos,
      'Content-Range': `bytes ${inicio}-${fim}/${bytes.length}`,
      'Content-Length': String(fim - inicio + 1),
    });
  });

  /**
   * O logo do buffet (Configurações › Identidade Visual). As telas pedem com `?v=versão`, que muda a cada logo novo: o
   * navegador pode guardar por muito tempo. Só imagem JPG, PNG ou WebP sai daqui (o mesmo que a gravação aceita).
   */
  app.get('/api/logo-do-buffet', (c) => {
    const texto = armazenamento.getItem(CHAVE_DO_LOGO_DO_BUFFET);
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(conteudo.slice(0, 200));
    if (!achado) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    return c.body(new Uint8Array(bytes), 200, {
      'Content-Type': achado[1],
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
  });

  app.all('/api/*', (c) => c.json({ erro: 'Endereço não encontrado' }, 404));
  return app;
}
