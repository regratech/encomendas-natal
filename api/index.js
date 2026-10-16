// A função da Vercel que atende /api/* (vercel.json manda todos os endereços /api/ para cá). O app vem empacotado de
// server/vercel.ts pelo `npm run build:api` (o installCommand do vercel.json roda esse comando antes de tudo).
import app from '../dist-servidor/vercel.js';

export default { fetch: (request) => app.fetch(request) };
