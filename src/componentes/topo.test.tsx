import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

/** A faixa interna do topo do cliente: a logo primeiro (à esquerda) e as ações num bloco empurrado para a direita. */
function faixaDoTopo() {
  const topo = screen.getByRole('banner');
  const faixa = topo.firstElementChild as HTMLElement;
  const acoes = faixa.querySelector<HTMLElement>('[data-acoes-do-topo]')!;
  return { faixa, acoes };
}

function conferirEstrutura() {
  const { faixa, acoes } = faixaDoTopo();
  // mesma largura e mesmo recuo lateral do conteúdo da página (main): bordas alinhadas
  const main = screen.getByRole('main');
  for (const classe of ['mx-auto', 'max-w-5xl', 'px-4', 'sm:px-6']) {
    expect(faixa).toHaveClass(classe);
    expect(main).toHaveClass(classe);
  }
  expect(faixa).toHaveClass('flex', 'w-full', 'justify-between');
  // a logo é o primeiro item; as ações são o último, coladas à direita
  expect(faixa.firstElementChild).toBe(within(faixa).getByRole('link', { name: 'Regra 3' }));
  expect(faixa.lastElementChild).toBe(acoes);
  expect(acoes).toHaveClass('ml-auto', 'justify-end');
  return acoes;
}

describe('topo do cliente', () => {
  it('sem conta: logo colada à esquerda e "Entrar" à direita', async () => {
    renderizarApp('/');
    await screen.findByText('Torta Mousse de Alho Poró');
    const acoes = conferirEstrutura();
    expect(within(acoes).getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('com conta: logo à esquerda e "Meus pedidos" + "Sair" à direita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/', { repositorios: repos });
    const acoes = faixaDoTopo().acoes;
    expect(await within(acoes).findByRole('link', { name: 'Meus pedidos' })).toBeInTheDocument();
    expect(within(acoes).getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    conferirEstrutura();
  });
});
