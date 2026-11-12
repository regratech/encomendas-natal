/**
 * O desenho da vitrine da dona (12/11/2026): o topo com a busca no meio e o "Entrar" (ou o nome) numa pílula com o
 * ícone da pessoa, os títulos das categorias em letra serifada com o traço de destaque, os cartões com o preço e o
 * "+ Adicionar" na mesma linha e as linhas da lista no seu cartão, com o "Adicionar" da sacola.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

async function loja(modo: 'cartoes' | 'lista', comConta = true) {
  const repositorios = criarRepositoriosLocais(localStorage);
  await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: { computador: modo, celular: modo } });
  if (comConta) await entrarComoCliente(repositorios);
  renderizarApp('/', { repositorios });
  await screen.findByText('Beef Wellington');
}

describe('vitrine no desenho da dona', () => {
  it('o topo: a busca "Buscar no cardápio…" fica no meio (as ações ocupam o espaço livre) e o "Entrar" é uma pílula com o ícone', async () => {
    localStorage.clear();
    await loja('cartoes', false);
    const topo = screen.getByRole('banner');
    expect(topo.querySelector('[data-acoes-do-topo]')).toHaveClass('flex-1');
    const busca = within(topo).getByRole('search');
    expect(busca).toHaveClass('sm:mx-auto');
    expect(within(busca).getByRole('searchbox')).toHaveAttribute('placeholder', 'Buscar no cardápio…');
    const entrar = within(topo).getByRole('link', { name: 'Entrar' });
    expect(entrar).toHaveClass('rounded-full', 'border', 'border-primary');
    expect(entrar.querySelector('svg')).not.toBeNull();
  });

  it('com conta, o nome do cliente fica na mesma pílula do "Entrar"', async () => {
    await loja('cartoes');
    const perfil = await screen.findByRole('link', { name: /^Perfil de/ });
    expect(perfil).toHaveClass('rounded-full', 'border', 'border-primary');
    expect(perfil.querySelector('svg')).not.toBeNull();
  });

  it('o título da categoria em letra serifada, com o traço curto na cor de destaque embaixo', async () => {
    await loja('cartoes');
    const titulo = within(document.getElementById('categoria-tortas')!).getByRole('heading', { level: 2, name: 'Tortas' });
    expect(titulo).toHaveClass('font-vitrine');
    expect(titulo.parentElement!.querySelector('[data-traco-do-titulo]')).toHaveClass('bg-primary');
  });

  it('o cartão: o preço na cor de destaque e o "+ Adicionar" na mesma linha, sem o coração', async () => {
    await loja('cartoes');
    const cartao = screen.getByText('Beef Wellington').closest('article')!;
    const botao = within(cartao).getByRole('button', { name: 'Adicionar Beef Wellington' });
    const preco = within(cartao).getByText('/ unidade').closest('p')!;
    expect(preco.parentElement).toBe(botao.parentElement);
    expect(preco.querySelector('.text-primary-forte')).not.toBeNull();
    expect(within(cartao).queryByRole('button', { name: /favorit/i })).toBeNull();
  });

  it('a linha da lista fica no seu cartão, com o preço e o "Adicionar" da sacola', async () => {
    await loja('lista');
    const linha = screen.getByText('Beef Wellington').closest('article')!;
    expect(linha).toHaveClass('rounded-xl', 'border');
    const botao = within(linha).getByRole('button', { name: 'Adicionar Beef Wellington' });
    expect(botao).toHaveTextContent('Adicionar');
    expect(botao).toHaveClass('rounded-full', 'bg-primary');
    expect(within(linha).getByText('/ unidade')).toBeInTheDocument();
  });
});
