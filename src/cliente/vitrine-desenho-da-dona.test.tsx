/**
 * O desenho da vitrine da dona (12/11/2026): o topo com a lupa junto das outras ações (mudança de 12/11/2026: no lugar
 * do campo no meio) e o "Entrar" (ou o nome) numa pílula com o ícone da pessoa, os títulos das categorias na letra dos
 * títulos do projeto (a serifada saiu em 12/11/2026) com o traço de destaque, os cartões com o preço e o
 * "+ Adicionar" na mesma linha e as linhas da lista no seu cartão, com o "Adicionar" da sacola.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  it('o topo: a lupa fica à direita, antes da sacola, com espaço entre as ações; ela abre a busca "Buscar no cardápio…"', async () => {
    localStorage.clear();
    await loja('cartoes', false);
    const u = userEvent.setup();
    const topo = screen.getByRole('banner');
    const acoes = topo.querySelector<HTMLElement>('[data-acoes-do-topo]')!;
    expect(acoes).toHaveClass('gap-1.5', 'sm:gap-2.5');
    expect(acoes).not.toHaveClass('flex-1');
    // fechada, só a lupa: nada de campo no meio do topo
    expect(within(topo).queryByRole('searchbox')).toBeNull();
    const lupa = within(acoes).getByRole('button', { name: 'Abrir busca' });
    const sacola = within(acoes).getByRole('link', { name: 'Sacola' });
    expect(lupa.compareDocumentPosition(sacola) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await u.click(lupa);
    const campo = within(topo).getByRole('searchbox', { name: 'Buscar produto' });
    expect(campo).toHaveAttribute('placeholder', 'Buscar no cardápio…');
    expect(campo).toHaveFocus();
    // o Esc fecha (e limpa)
    await u.type(campo, 'torta');
    await u.keyboard('{Escape}');
    expect(within(topo).queryByRole('searchbox')).toBeNull();
    expect(within(topo).getByRole('button', { name: 'Abrir busca' })).toBeInTheDocument();
    const entrar = within(acoes).getByRole('link', { name: 'Entrar' });
    expect(entrar).toHaveClass('rounded-full', 'border', 'border-primary');
    expect(entrar.querySelector('svg')).not.toBeNull();
  });

  it('com conta, o nome do cliente fica na mesma pílula do "Entrar"', async () => {
    await loja('cartoes');
    const perfil = await screen.findByRole('link', { name: /^Perfil de/ });
    expect(perfil).toHaveClass('rounded-full', 'border', 'border-primary');
    expect(perfil.querySelector('svg')).not.toBeNull();
  });

  it('o título da categoria na letra dos títulos do projeto (sem a serifada), com o traço curto na cor de destaque embaixo', async () => {
    await loja('cartoes');
    const titulo = within(document.getElementById('categoria-tortas')!).getByRole('heading', { level: 2, name: 'Tortas' });
    expect(titulo).toHaveClass('font-titulo');
    expect(titulo.className).not.toMatch(/font-vitrine/);
    expect(titulo.parentElement!.querySelector('[data-traco-do-titulo]')).toHaveClass('bg-primary');
    // o traço da largura do nome (13/11/2026): o bloco do tamanho do título e o traço inteiro nele
    expect(titulo.parentElement).toHaveClass('w-fit');
    expect(titulo.parentElement!.querySelector('[data-traco-do-titulo]')).toHaveClass('w-full');
  });

  it('a barra das categorias: a folga dos lados numa faixa de dentro do tamanho das pílulas (a última nunca cortada, 13/11/2026)', async () => {
    await loja('cartoes');
    const barra = await screen.findByRole('navigation', { name: 'Categorias' });
    expect(barra).toHaveClass('overflow-x-auto');
    const faixa = barra.querySelector('[data-faixa-das-categorias]')!;
    expect(faixa).toHaveClass('flex', 'w-max', 'px-4');
    expect(within(barra).getAllByRole('button').every((b) => b.parentElement === faixa)).toBe(true);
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
