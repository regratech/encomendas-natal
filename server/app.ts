/**
 * API do servidor local. As regras continuam no repositório de sempre (`criarRepositoriosLocais`), agora rodando aqui
 * sobre os arquivos de `dados/`: a tela pede `{ grupo, metodo, args }` (ex.: pedidos.criar) e recebe o resultado.
 * Assim um método novo nos repositórios já funciona sem mexer no servidor.
 */
import { Hono } from 'hono';
import { importarSemSobrescrever } from '@/dados/migracao';
import { criarRepositoriosLocais, ErroDeAcesso, ErroForaDeVenda } from '@/dados/repositorios';
import type { ArmazenamentoDoServidor } from './armazenamento';

export function criarApp(armazenamento: ArmazenamentoDoServidor) {
  const repositorios = criarRepositoriosLocais(armazenamento) as unknown as Record<string, Record<string, unknown>>;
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

  app.all('/api/*', (c) => c.json({ erro: 'Endereço não encontrado' }, 404));
  return app;
}
