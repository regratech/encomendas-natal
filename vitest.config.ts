import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'nucleo',
          environment: 'node',
          include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
          // a raiz do localhost segue sendo o Regra 3 nos testes antigos (escolha explícita, como HOSTS_LEGADOS na Vercel);
          // a raiz sem buffet (04/11/2026) tem os testes dela, com a configuração montada no próprio teste
          env: { HOSTS_LEGADOS: 'localhost=regra3' },
        },
      },
      {
        // os testes da API de novo, pela API sem estado da Vercel (fonte sem estado, chaves previstas conferidas)
        extends: true,
        test: {
          name: 'sem-estado',
          environment: 'node',
          include: [
            'server/acessos.test.ts',
            'server/app.test.ts',
            'server/armazenamento-supabase.test.ts',
            'server/autenticacao.test.ts',
            'server/entrar-e-google.test.ts',
            'server/estoque-na-sessao.test.ts',
            'server/frete-no-pedido.test.ts',
            'server/cupons-no-pedido.test.ts',
            'server/categorias.test.ts',
            'server/icones-das-categorias.test.ts',
            'server/retirada-no-pedido.test.ts',
            'server/politica-matriz.test.ts',
            'server/receitas-excluir.test.ts',
            'server/importacao.test.ts',
            'server/envios.test.ts',
            'src/dados/remotos*.test.ts',
            'src/dados/repositorios-cadastros.test.ts',
            'src/dados/repositorios-conjuntos-proprios.test.ts',
            'src/dados/repositorios-cozinha.test.ts',
            'src/dados/repositorios-entregas.test.ts',
            'src/dados/repositorios-notificacoes-desligadas.test.ts',
            'src/dados/repositorios-notificacoes-e-identidade.test.ts',
            'src/dados/repositorios-pedidos-etapa2.test.ts',
          ],
          // a raiz do localhost segue sendo o Regra 3 nestes testes (como no projeto nucleo)
          env: { ENCOMENDAS_SEM_ESTADO: '1', HOSTS_LEGADOS: 'localhost=regra3' },
          setupFiles: ['testes/preparar-sem-estado.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'telas',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['testes/preparar-telas.ts'],
        },
      },
    ],
  },
});
