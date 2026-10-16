import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RotasDoApp } from '@/app';
import type { Acesso } from '@/autenticacao/acesso';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';

/**
 * Monta o app inteiro numa rota, com dados e sessão novos; devolve também os repositórios usados.
 * `acesso` troca o acesso local (para conferir o que a tela manda ao entrar). `consultas` reaproveita o mesmo cache entre montagens (para provar que uma tela invalida as outras).
 */
export function renderizarApp(rota: string, opcoes: { repositorios?: Repositorios; consultas?: QueryClient; acesso?: Acesso } = {}) {
  const repositorios = opcoes.repositorios ?? criarRepositoriosLocais(localStorage);
  const consultas = opcoes.consultas ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const resultado = render(
    <QueryClientProvider client={consultas}>
      <ProvedorDeDados repositorios={repositorios} acesso={opcoes.acesso}>
        <ProvedorDaIdentidade>
          <ProvedorDeSessao>
            <MemoryRouter initialEntries={[rota]}>
              <RotasDoApp />
            </MemoryRouter>
          </ProvedorDeSessao>
        </ProvedorDaIdentidade>
      </ProvedorDeDados>
    </QueryClientProvider>,
  );
  return { ...resultado, repositorios };
}
