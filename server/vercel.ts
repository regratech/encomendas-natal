/**
 * A API na Vercel (hospedagem de 16/10/2026): o app sem estado (`sem-estado.ts`) montado uma vez por instância com as
 * variáveis de ambiente do projeto na Vercel. O `npm run build:api` empacota este arquivo em `dist-servidor/vercel.js`
 * (com os caminhos `@/` já resolvidos) e a função `api/index.js` só o repassa.
 */
import { Hono } from 'hono';
import { criarAppSemEstado } from './sem-estado';

const app = criarAppSemEstado() ?? new Hono().all('/api/*', (c) => c.json({ erro: 'O servidor ainda não foi configurado (faltam as chaves do Supabase).' }, 503));

export default app;
