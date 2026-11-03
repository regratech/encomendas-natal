/**
 * A loja com barra no endereço (pedido da dona de 03/11/2026): `<endereço principal>/<nome>/api/...` é a API do buffet
 * `<nome>`. Na entrada do servidor, o pedido perde o prefixo (as rotas continuam em `/api/...`) e o nome da loja segue no
 * cabeçalho interno `x-encomendas-loja`, que só o servidor põe: o que vier de fora é apagado antes. Quem decide se o
 * nome vale (só no endereço do Regra 3) é o `resolverBuffet` (`buffets.ts`).
 */
import type { Hono } from 'hono';
import { nomeDaLojaNoCaminho } from '../src/dominio/endereco-da-loja';

/** O cabeçalho interno com o nome da loja do caminho (a tela nunca o manda; o de fora é apagado). */
export const CABECALHO_DA_LOJA = 'x-encomendas-loja';

/** O caminho é da API de uma loja (`/<nome>/api` ou `/<nome>/api/...`)? Devolve o nome. */
export function lojaDaApiNoCaminho(caminho: string): string | undefined {
  const loja = nomeDaLojaNoCaminho(caminho);
  if (!loja) return undefined;
  const resto = caminho.slice(loja.length + 1);
  return resto === '/api' || resto.startsWith('/api/') ? loja : undefined;
}

/** `/<nome>/api/x?y` vira `/api/x?y` com `loja: '<nome>'`; sem prefixo, o mesmo endereço. Sempre sem o cabeçalho de fora. */
export function separarPrefixoDaLoja(pedido: Request): { pedido: Request; loja?: string } {
  const url = new URL(pedido.url);
  const loja = lojaDaApiNoCaminho(url.pathname);
  const cabecalhos = new Headers(pedido.headers);
  const veioDeFora = cabecalhos.has(CABECALHO_DA_LOJA);
  if (!loja && !veioDeFora) return { pedido };
  cabecalhos.delete(CABECALHO_DA_LOJA);
  if (loja) {
    url.pathname = url.pathname.slice(loja.length + 1);
    cabecalhos.set(CABECALHO_DA_LOJA, loja);
  }
  const novo = new Request(url, {
    method: pedido.method,
    headers: cabecalhos,
    body: pedido.body,
    redirect: pedido.redirect,
    signal: pedido.signal,
    // o corpo segue como fluxo (o Node pede `duplex` para isso)
    ...(pedido.body && { duplex: 'half' }),
  } as RequestInit);
  return { pedido: novo, ...(loja && { loja }) };
}

/** Todo pedido que entra no app passa por `separarPrefixoDaLoja` (Vercel, computador e testes). */
export function comPrefixoDaLoja<T extends Hono>(app: T): T {
  const atender = app.fetch;
  app.fetch = (pedido, ...resto) => atender(separarPrefixoDaLoja(pedido).pedido, ...resto);
  return app;
}
