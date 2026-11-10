import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * A prévia dos layouts (10/11/2026, para a dona aprovar antes de aplicar): `npm run previa` abre só `previa.html` na
 * porta 4331, com dados de exemplo na memória do navegador. Sem a API local (nada é gravado em `dados/`) e fora do build
 * de produção (o build usa só o `index.html`).
 */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: '0.0.0.0', port: 4331, strictPort: true },
});
