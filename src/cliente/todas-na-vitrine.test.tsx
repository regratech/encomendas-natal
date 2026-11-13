/**
 * "Todas" na vitrine (pedido da dona de 12/11/2026): a loja escolhe "Cardápio completo" (todos os produtos de cada
 * categoria, sem "Ver todas") ou com "Ver todas" (os 4 primeiros, como antes). Com "Ver todas", os destaques de cada
 * categoria vêm primeiro e o resto completa na ordem de sempre. E a barra das categorias começa no início, com o
 * "Todas" inteiro à vista.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { ComoMostrarTodas } from '@/dominio/todas-na-vitrine';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

const rolarOriginal = Element.prototype.scrollTo;
afterEach(() => {
  Element.prototype.scrollTo = rolarOriginal;
});

async function loja(parte: { comoMostrarTodas?: ComoMostrarTodas; destaques?: (ids: string[]) => string[] } = {}) {
  localStorage.clear();
  const repositorios = criarRepositoriosLocais(localStorage);
  const tortas = (await repositorios.produtos.listar()).filter((p) => p.categoria === 'Tortas');
  await repositorios.configuracao.salvar({
    ...(await repositorios.configuracao.obter()),
    ...(parte.comoMostrarTodas && { comoMostrarTodas: parte.comoMostrarTodas }),
    ...(parte.destaques && { destaquesNaCategoria: parte.destaques(tortas.map((p) => p.id)) }),
  });
  await entrarComoCliente(repositorios);
  renderizarApp('/', { repositorios });
  await screen.findByText('Beef Wellington');
  return tortas;
}

const nomesEm = (id: string) => within(document.getElementById(id)!).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('"Todas" na vitrine', () => {
  it('as lojas de antes (sem escolher): com "Ver todas", 4 por categoria', async () => {
    await loja();
    expect(within(document.getElementById('categoria-tortas')!).getAllByRole('article')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Ver todos os produtos de Tortas' })).toBeInTheDocument();
  });

  it('"Cardápio completo": todos os produtos de cada categoria e nenhum "Ver todas"', async () => {
    await loja({ comoMostrarTodas: 'cardapio-completo' });
    expect(within(document.getElementById('categoria-tortas')!).getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Galette de Abóboras - 25 cm')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ver todos os produtos de/ })).toBeNull();
  });

  it('com "Ver todas", os destaques vêm primeiro, na ordem marcada; faltando, os próximos na ordem de sempre', async () => {
    const tortas = await loja({ destaques: (ids) => [ids[4], ids[2]] });
    const nomes = tortas.map((p) => p.nome);
    expect(nomesEm('categoria-tortas')).toEqual([nomes[4], nomes[2], nomes[0], nomes[1]]);
  });

  it('escolher a categoria mostra ela inteira na ordem de sempre', async () => {
    const u = userEvent.setup();
    const tortas = await loja({ destaques: (ids) => [ids[4]] });
    await u.click(screen.getByRole('button', { name: 'Ver todos os produtos de Tortas' }));
    expect(nomesEm('categoria-tortas')).toEqual(tortas.map((p) => p.nome));
  });
});

describe('a barra das categorias', () => {
  it('abre e volta a "Todas" no começo da rolagem (o "Todas" inteiro à vista), com folga para a borda e o anel', async () => {
    const rolagens: ScrollToOptions[] = [];
    Element.prototype.scrollTo = function (this: Element, op?: ScrollToOptions | number) {
      if (this.getAttribute('aria-label') === 'Categorias' && typeof op === 'object') rolagens.push(op);
    } as typeof Element.prototype.scrollTo;
    const u = userEvent.setup();
    await loja();
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    // a folga dos lados na faixa de dentro (13/11/2026), para a do fim valer em todos os navegadores
    expect(barra).toHaveClass('scroll-px-4');
    expect(barra.querySelector('[data-faixa-das-categorias]')).toHaveClass('px-4', 'sm:px-1');
    expect(rolagens.at(-1)).toMatchObject({ left: 0 });
    await u.click(within(barra).getByRole('button', { name: 'Sobremesas' }));
    await u.click(within(barra).getByRole('button', { name: 'Todas' }));
    expect(rolagens.at(-1)).toMatchObject({ left: 0 });
    expect(rolagens.every((r) => (r.left ?? 0) >= 0)).toBe(true);
  });
});
