import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

/** A administradora da plataforma entrada no ADM do Regra 3 (o servidor manda `outrosBuffets` e o cliente de teste), sem conta de cliente. */
async function preparar(daPlataforma: boolean) {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  localStorage.setItem('encomendas:sessao-adm', '1');
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  const local = criarAcessoLocal(repos);
  const acesso = {
    ...local,
    estado: async (caminho?: string) => ({
      ...(await local.estado(caminho)),
      ...(daPlataforma && { outrosBuffets: true, clienteDeTeste: { nome: 'Dona da Plataforma', email: 'dona@plataforma.com' } }),
    }),
  };
  return { repos, acesso };
}

describe('o pedido de teste (12/11/2026)', () => {
  it('sem conta de cliente, a administradora da plataforma abre o Finalizar com "Pedido de teste" e os dados dela (o e-mail não muda)', async () => {
    const { repos, acesso } = await preparar(true);
    renderizarApp('/finalizar', { repositorios: repos, acesso });
    expect(await screen.findByText('Pedido de teste', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome completo')).toHaveValue('Dona da Plataforma');
    const email = screen.getByLabelText('E-mail');
    expect(email).toHaveValue('dona@plataforma.com');
    expect(email).toHaveAttribute('readonly');
  });

  it('o administrador de sempre (sem o cliente de teste) vai para a página de entrar', async () => {
    const { repos, acesso } = await preparar(false);
    renderizarApp('/finalizar', { repositorios: repos, acesso });
    await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    expect(screen.queryByText('Pedido de teste')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('E-mail')).not.toHaveValue('dona@plataforma.com');
  });
});
