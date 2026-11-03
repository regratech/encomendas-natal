import { getRequestListener } from '@hono/node-server';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { lojaDaApiNoCaminho } from './server/prefixo-da-loja';

/** Os arquivos de dados do servidor (gravados a cada mudança) não interessam ao recarregamento das telas. */
const PASTA_DOS_DADOS = fileURLToPath(new URL('./dados/', import.meta.url)).replaceAll('\\', '/');

type Ouvinte = ReturnType<typeof getRequestListener>;

/** API local dentro do servidor de desenvolvimento: `npm run dev` abre telas e dados no mesmo endereço (porta 4330). */
function apiLocal(): Plugin {
  return {
    name: 'api-local',
    configureServer(servidor) {
      let ouvinte: Promise<Ouvinte> | undefined;
      servidor.middlewares.use((req, res, next) => {
        // a API e a de uma loja com barra (`/<nome>/api/...`, 03/11/2026)
        if (!req.url?.startsWith('/api/') && !lojaDaApiNoCaminho(req.url?.split('?')[0] ?? '')) return next();
        ouvinte ??= servidor
          .ssrLoadModule('/server/local.ts')
          .then((modulo) => getRequestListener(modulo.criarAppLocal(servidor.config.root).fetch))
          .catch((erro: unknown) => {
            ouvinte = undefined; // tenta de novo no próximo pedido
            throw erro;
          });
        ouvinte
          .then((responder) => responder(req, res))
          .catch((erro: unknown) => {
            if (res.headersSent) return next(erro);
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ erro: erro instanceof Error ? erro.message : String(erro) }));
          });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), apiLocal()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // 0.0.0.0: o celular no mesmo Wi-Fi abre pelo endereço de rede que o Vite mostra ("Network").
  server: { host: '0.0.0.0', port: 4330, strictPort: true, watch: { ignored: (caminho: string) => caminho.replaceAll('\\', '/').startsWith(PASTA_DOS_DADOS) } },
});
