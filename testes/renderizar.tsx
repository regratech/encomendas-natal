import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { carregarAdm, carregarCozinha, carregarEntregador, RotasDoApp } from '@/app';
import type { Acesso } from '@/autenticacao/acesso';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';

// as áreas do ADM, da cozinha e do entregador são carregadas à parte no app (`React.lazy`): nos testes, já carregadas
// antes do primeiro teste, como se o pedaço do código já tivesse baixado
await Promise.all([carregarAdm(), carregarCozinha(), carregarEntregador()]);

/**
 * Monta o app inteiro numa rota, com dados e sessão novos; devolve também os repositórios usados.
 * `acesso` troca o acesso local (para conferir o que a tela manda ao entrar). `rota` pode levar o estado da navegação (ex.: o que a sacola manda ao Finalizar). `consultas` reaproveita o mesmo cache entre montagens (para provar que uma tela invalida as outras).
 */
export function renderizarApp(rota: string | { pathname: string; state?: unknown }, opcoes: { repositorios?: Repositorios; consultas?: QueryClient; acesso?: Acesso } = {}) {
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
