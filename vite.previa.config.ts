/**
 * A PRÉVIA LOCAL (pedido da dona de 10/11/2026: ver o banner, os logos e a Identidade visual antes de aprovar). Só no
 * computador, com `npm run previa` (porta 4332): nunca entra no `vite build` (que só monta o index.html) nem nas rotas
 * do app. As telas são as de verdade, com dados de exemplo em memória (nada é gravado em `dados/` nem no Supabase); os
 * arquivos do banner e dos logos saem de `src/previa/amostras/`.
 */
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const AMOSTRAS = fileURLToPath(new URL('./src/previa/amostras/', import.meta.url));

function servidorDaPrevia(): Plugin {
  return {
    name: 'previa-local',
    configureServer(servidor) {
      servidor.middlewares.use((req, res, next) => {
        const [caminho, busca = ''] = (req.url ?? '/').split('?');
        // os arquivos de exemplo no lugar da API: /api/midia/<nome> e os logos (?v=<nome do arquivo>)
        if (caminho.startsWith('/api/')) {
          const v = new URLSearchParams(busca).get('v') ?? '';
          // os anexos dos avisos (11/11/2026): /api/caixa-de-entrada/anexos/<aviso>/<nome>
          const nome = caminho.startsWith('/api/nossos-modelos/midia/') || caminho.startsWith('/api/caixa-de-entrada/anexos/') ? decodeURIComponent(caminho.split('/').pop() ?? '') : caminho.startsWith('/api/midia/') ? decodeURIComponent(caminho.slice('/api/midia/'.length)) : /^\/api\/(logo|logo-escuro|capa)-do-buffet$/.test(caminho) ? v : '';
          if (/^[a-z0-9-]+\.svg$/.test(nome)) {
            try {
              res.setHeader('Content-Type', 'image/svg+xml');
              res.end(readFileSync(AMOSTRAS + nome));
              return;
            } catch {
              // cai no 404
            }
          }
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ erro: 'Arquivo não encontrado' }));
          return;
        }
        // qualquer página (a vitrine, o entrar, o ADM) abre a prévia, que monta o app de verdade com os dados de exemplo
        const ehPagina = (req.headers.accept ?? '').includes('text/html') && !caminho.startsWith('/@') && !caminho.startsWith('/src/') && !caminho.startsWith('/node_modules/');
        if (ehPagina && caminho !== '/preview.html') req.url = `/preview.html${busca ? `?${busca}` : ''}`;
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), servidorDaPrevia()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 4332, strictPort: true },
});
