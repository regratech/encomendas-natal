import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RotasDoApp } from '@/app';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';

/** Monta o app inteiro numa rota, com dados e sessão novos; devolve também os repositórios usados. */
export function renderizarApp(rota: string, opcoes: { repositorios?: Repositorios } = {}) {
  const repositorios = opcoes.repositorios ?? criarRepositoriosLocais(localStorage);
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const resultado = render(
    <QueryClientProvider client={consultas}>
      <ProvedorDeDados repositorios={repositorios}>
        <ProvedorDeSessao>
          <MemoryRouter initialEntries={[rota]}>
            <RotasDoApp />
          </MemoryRouter>
        </ProvedorDeSessao>
      </ProvedorDeDados>
    </QueryClientProvider>,
  );
  return { ...resultado, repositorios };
}
