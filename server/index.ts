/**
 * Servidor do dia a dia: `npm run build` e depois `npm start` (telas e API no mesmo endereço, porta 4330).
 * Escuta em toda a rede: o celular no mesmo Wi-Fi abre pelo endereço de rede que aparece no console.
 * No desenvolvimento, `npm run dev` já sobe a API dentro do Vite (vite.config.ts).
 */
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { criarAppLocal } from './local';

const raiz = fileURLToPath(new URL('../', import.meta.url));
process.chdir(raiz); // dist/ e dados/ ficam ao lado de server/, de onde quer que o comando seja chamado
const porta = Number(process.env.PORT ?? 4330);

const app = new Hono();
// respostas comprimidas (gzip) para o celular no Wi-Fi: a lista dos insumos cai de ~720 kB para ~85 kB (na Vercel,
// quem comprime é a própria Vercel)
app.use('*', compress());
// a API passa pela entrada do app (a loja com barra, 03/11/2026: `/<nome>/api/...` também; o `route` copiaria só as rotas)
const api = criarAppLocal(raiz);
app.all('/api/*', (c) => api.fetch(c.req.raw));
app.all('/:loja/api/*', (c) => api.fetch(c.req.raw));
app.use('/*', serveStatic({ root: './dist' }));
app.get('*', serveStatic({ path: './dist/index.html' }));

/** Endereços IPv4 deste computador na rede (Wi-Fi, cabo). */
function enderecosDeRede(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
}

serve({ fetch: app.fetch, port: porta, hostname: '0.0.0.0' }, (info) => {
  console.log('Encomendas de Natal no ar.');
  console.log(`  Neste computador: http://localhost:${info.port}`);
  for (const ip of enderecosDeRede()) console.log(`  No celular (mesmo wi-fi): http://${ip}:${info.port}`);
});
