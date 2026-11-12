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
  // faixa de ponta a ponta: sem largura máxima nem centralização (o main continua centralizado)
  expect(faixa).toHaveClass('flex', 'w-full', 'justify-between', 'px-4', 'sm:px-6', 'lg:px-8');
  expect(faixa).not.toHaveClass('max-w-5xl');
  expect(faixa).not.toHaveClass('mx-auto');
  expect(screen.getByRole('main')).toHaveClass('mx-auto', 'max-w-5xl');
  // a logo é o primeiro item; as ações são o último, coladas à direita
  expect(faixa.firstElementChild).toBe(within(faixa).getByRole('link', { name: 'Regra 3' }));
  expect(faixa.lastElementChild).toBe(acoes);
  expect(acoes).toHaveClass('ml-auto', 'justify-end');
  return acoes;
}

describe('topo do cliente', () => {
  it('sem conta (só no acompanhamento pelo link: a loja pede a conta desde 26/10/2026): logo colada à esquerda e "Entrar" à direita', async () => {
    renderizarApp('/acompanhar/nao-existe');
    await screen.findByText('Pedido não encontrado.');
    const acoes = conferirEstrutura();
    expect(within(acoes).getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('com conta: logo à esquerda e a sacola e o nome da cliente (perfil) à direita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/', { repositorios: repos });
    const acoes = faixaDoTopo().acoes;
    expect(await within(acoes).findByRole('link', { name: 'Perfil de Ana' })).toHaveAttribute('href', '/perfil');
    expect(within(acoes).getByRole('link', { name: 'Sacola' })).toHaveAttribute('href', '/sacola');
    expect(within(acoes).queryByRole('button', { name: 'Sair' })).toBeNull();
    conferirEstrutura();
  });

  it('na loja, a ordem é: lupa da busca, sacola, modo escuro, perfil (o sol/lua fica ao lado da sacola)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/', { repositorios: repos });
    const acoes = faixaDoTopo().acoes;
    const perfil = await within(acoes).findByRole('link', { name: 'Perfil de Ana' });
    const busca = within(acoes).getByRole('button', { name: 'Abrir busca' });
    const sacola = within(acoes).getByRole('link', { name: 'Sacola' });
    const tema = within(acoes).getByRole('button', { name: /Mudar para o modo/ });
    const antes = (a: HTMLElement, b: HTMLElement) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(antes(busca, sacola)).toBe(true);
    expect(antes(sacola, tema)).toBe(true);
    expect(antes(tema, perfil)).toBe(true);
    expect(acoes.querySelectorAll('[data-botao-do-tema]')).toHaveLength(1);
  });
});
