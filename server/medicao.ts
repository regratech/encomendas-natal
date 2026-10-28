/**
 * Medição do tempo de cada pedido da API (análise de desempenho de 28/10/2026). Cada pedido HTTP ganha um contador
 * (`AsyncLocalStorage`): toda ida do servidor ao Supabase (banco, Auth, Storage) passa por `buscarMedido`, que conta a
 * ida e soma o tempo dela. Na resposta vai o cabeçalho `Server-Timing` (o navegador mostra em "Rede" → "Tempo"):
 *
 *   Server-Timing: total;dur=42.1, banco;desc="3 idas";dur=31.5, metodo;desc="insumos.listar"
 *
 * Só números e o nome do método: nenhum dado, nenhum e-mail, nenhum token. Com `ENCOMENDAS_MEDIR=1` no ambiente, cada
 * pedido também sai numa linha do console (para comparar antes e depois).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { MiddlewareHandler } from 'hono';

export interface MedicaoDoPedido {
  /** Quantas idas ao Supabase (banco, Auth, Storage) este pedido fez. */
  idas: number;
  /** A soma do tempo dessas idas (ms; as que correm juntas somam as duas). */
  ms: number;
  /** O que rodou (`grupo.metodo`), quando é uma chamada dos repositórios. */
  rotulo?: string;
}

const medicoes = new AsyncLocalStorage<MedicaoDoPedido>();

/** A medição do pedido em andamento (fora de um pedido, nada). */
export const medicaoAtual = (): MedicaoDoPedido | undefined => medicoes.getStore();

/** O `fetch` que conta as idas ao Supabase do pedido em andamento (fora de um pedido, é o `fetch` de sempre). */
export const buscarMedido: typeof fetch = (entrada, init) => {
  const medicao = medicoes.getStore();
  if (!medicao) return globalThis.fetch(entrada, init);
  medicao.idas++;
  const inicio = performance.now();
  return globalThis.fetch(entrada, init).finally(() => {
    medicao.ms += performance.now() - inicio;
  });
};

/** O texto do `Server-Timing`: só números e o nome do método (letras, números e ponto). */
export function cabecalhoDoTempo(m: MedicaoDoPedido, total: number): string {
  const partes = [`total;dur=${total.toFixed(1)}`, `banco;desc="${m.idas} idas";dur=${m.ms.toFixed(1)}`];
  if (m.rotulo && /^[A-Za-z0-9.]+$/.test(m.rotulo)) partes.push(`metodo;desc="${m.rotulo}"`);
  return partes.join(', ');
}

/** O middleware: abre a medição do pedido e põe o `Server-Timing` na resposta. */
export function medirPedidos(registrar = process.env.ENCOMENDAS_MEDIR?.trim() === '1'): MiddlewareHandler {
  return async (c, next) => {
    const medicao: MedicaoDoPedido = { idas: 0, ms: 0 };
    const inicio = performance.now();
    await medicoes.run(medicao, () => next());
    const total = performance.now() - inicio;
    try {
      c.res.headers.set('Server-Timing', cabecalhoDoTempo(medicao, total));
    } catch {
      // uma resposta de cabeçalhos fechados (repassada de outro lugar): fica sem a medição
    }
    if (registrar)
      console.log(`[medir] ${c.req.method} ${c.req.path}${medicao.rotulo ? ` ${medicao.rotulo}` : ''} idas=${medicao.idas} banco=${medicao.ms.toFixed(0)}ms total=${total.toFixed(0)}ms`);
  };
}
