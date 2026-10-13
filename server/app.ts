/**
 * API do servidor local. As regras continuam no repositório de sempre (`criarRepositoriosLocais`), agora rodando aqui
 * sobre os arquivos de `dados/`: a tela pede `{ grupo, metodo, args }` (ex.: pedidos.criar) e recebe o resultado.
 * Assim um método novo nos repositórios já funciona sem mexer no servidor.
 */
import { Hono } from 'hono';
import { importarSemSobrescrever } from '@/dados/migracao';
import { CHAVE_DO_LOGO_DO_BUFFET, criarRepositoriosLocais, ErroDeAcesso, ErroForaDeVenda } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import type { ArmazenamentoDoServidor } from './armazenamento';
import { criarEnviadorDeEmail } from './enviador-de-email';

export function criarApp(armazenamento: ArmazenamentoDoServidor) {
  const repositorios = criarRepositoriosLocais(armazenamento, { enviador: criarEnviadorDeEmail() }) as unknown as Record<string, Record<string, unknown>>;
  // Um pedido por vez: duas gravações (dois clientes encomendando juntos) nunca se misturam.
  let fila: Promise<unknown> = Promise.resolve();
  const umPorVez = <T>(tarefa: () => Promise<T>): Promise<T> => {
    const resultado = fila.then(tarefa, tarefa);
    fila = resultado.catch(() => undefined);
    return resultado;
  };

  const app = new Hono();

  app.get('/api/versao', (c) => c.json({ versao: armazenamento.versao() }));

  app.post('/api/repositorio', async (c) => {
    const corpo = (await c.req.json().catch(() => null)) as { grupo?: unknown; metodo?: unknown; args?: unknown } | null;
    const { grupo, metodo, args = [] } = corpo ?? {};
    const alvo = typeof grupo === 'string' && Object.hasOwn(repositorios, grupo) ? repositorios[grupo] : undefined;
    const funcao = alvo && typeof metodo === 'string' && Object.hasOwn(alvo, metodo) ? alvo[metodo] : undefined;
    if (typeof funcao !== 'function' || !Array.isArray(args)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    try {
      const resultado: unknown = await umPorVez(() => Promise.resolve(funcao(...args)));
      return c.json({ resultado: resultado ?? null, vazio: resultado === undefined });
    } catch (erro) {
      if (erro instanceof ErroForaDeVenda) return c.json({ erro: erro.message, foraDeVenda: true }, 409);
      if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
      console.error(erro);
      return c.json({ erro: erro instanceof Error ? erro.message : String(erro) }, 500);
    }
  });

  /** Dados antigos de um navegador: entram só as chaves que o servidor ainda não tem. */
  app.post('/api/migrar', async (c) => {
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
