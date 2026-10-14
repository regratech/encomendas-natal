import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ORIGEM_ESTOQUE } from '@/dominio/compras';
import { cabeNoCelular } from '../../testes/celular';
import { abrirNoAdm, criarInsumo } from '../../testes/estoque';

/**
 * Insumos, Receitas (lista, receita nova e ficha) e Lista de Compras no celular (360 px): nada rola para o lado e cada
 * tela usa o leiaute de celular (cartões e linhas que descem, sem tabela larga).
 */
describe('ADM no celular (360 px): estoque e receitas', () => {
  it('Insumos: a lista é de cartões (botão por insumo), com o cabeçalho só visual; nada alarga a página', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Farinha de Trigo Especial Tipo 1 para Massas Folhadas de Natal' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const lista = await screen.findByRole('list', { name: 'Insumos' });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }), 'Farinha de Trigo Especial');
    cabeNoCelular(screen.getByRole('main'));
    expect(screen.queryByRole('table')).toBeNull();
    const cartao = within(lista).getByRole('button', { name: /^Farinha de Trigo Especial/ }).closest('li')!;
    expect(cartao).toBeInTheDocument();
    expect(lista.previousElementSibling).toHaveAttribute('aria-hidden');
  });

  it('Receitas: a lista é de links em cartão; as categorias rolam só dentro da própria faixa', async () => {
    await abrirNoAdm('/adm/receitas');
    const categorias = await screen.findByRole('navigation', { name: 'Categorias' });
    cabeNoCelular(screen.getByRole('main'));
    // a faixa de categorias rola sozinha no celular e quebra em linhas no computador
    expect(categorias).toHaveClass('overflow-x-auto', 'sm:flex-wrap');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('link', { name: /Torta/ }).length).toBeGreaterThan(0);
  });

  it('Nova Receita: ingredientes e rendimento em cartões que empilham; nada alarga a página', async () => {
    await abrirNoAdm('/adm/receitas/nova');
    await screen.findByRole('region', { name: 'Ingredientes' });
    cabeNoCelular(screen.getByRole('main'));
    expect(screen.getByRole('region', { name: 'Rendimento e Custo' })).toHaveClass('grid');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ficha da receita (da planilha e nova): a tabela dos ingredientes vira linhas em grade no celular, com o cabeçalho escondido', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const farinha = await criarInsumo(repos, { nome: 'Farinha Zeta' });
    const nova = await repos.receitas.criar({ titulo: 'Massa Zeta', categoria: 'Bases', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 500, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } });
    const { u } = await abrirNoAdm('/adm/receitas', repos);
    await u.click(await screen.findByRole('link', { name: /^Massa Zeta/ }));
    const tabela = await screen.findByRole('table', { name: 'Ingredientes' });
    cabeNoCelular(screen.getByRole('main'));
    expect(tabela).toHaveClass('block', 'md:table');
    expect(tabela.querySelector('thead')).toHaveClass('sr-only', 'md:not-sr-only');
    expect(tabela.querySelector('tbody > tr')).toHaveClass('grid', 'md:table-row');
    expect(nova.id).toBeTruthy();

    // a receita da planilha
    await u.click(screen.getAllByRole('link', { name: 'Receitas' })[0]);
    await u.click(await screen.findByRole('link', { name: /^Torta de limão com merengue tostado/ }));
    await screen.findByRole('heading', { level: 1 });
    cabeNoCelular(screen.getByRole('main'));
    const linha = screen.getByRole('main').querySelector('tbody > tr')!;
    expect(linha).toHaveClass('grid', 'md:table-row');
  });

  it('Lista de Compras: a tabela vira cartões no celular (linha em grade, cabeçalho escondido); nada alarga a página', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.compras.adicionar({ nome: 'Manteiga sem Sal de Primeira Qualidade para Massas', unidade: 'g', quantidade: 1500 }, ORIGEM_ESTOQUE);
    await abrirNoAdm('/adm/compras', repos);
    const tabela = await screen.findByRole('table', { name: 'Lista de Compras' });
    cabeNoCelular(screen.getByRole('main'));
    expect(tabela).toHaveClass('block', 'sm:table');
    expect(tabela.querySelector('thead')).toHaveClass('sr-only', 'sm:not-sr-only');
    expect(within(tabela).getByText(/Manteiga sem Sal de Primeira/).closest('tr')).toHaveClass('grid', 'sm:table-row');
  });
});
