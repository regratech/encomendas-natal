import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

describe('loja do cliente', () => {
  it('não mostra informação interna ao cliente', async () => {
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    for (const proibido of [/custo/i, /margem/i, /% de venda/i, /lucro/i, /embalagem/i]) expect(screen.queryByText(proibido)).toBeNull();
  });

  it('não mostra quantas pessoas o produto serve, nem antes nem depois de adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(screen.queryByText(/serve cerca de/i)).toBeNull();
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    await u.click(within(cartao).getByRole('radio', { name: 'Pessoas' }));
    expect(screen.queryByText(/serve cerca de/i)).toBeNull();
  });

  it('cada cartão tem nome, preço por unidade e por pessoa, e o botão Adicionar', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(cartao).getByRole('heading', { name: 'Torta de Limão com Merengue Tostado - 20cm' })).toBeInTheDocument();
    expect(within(cartao).getByText('R$ 101,50', { exact: false })).toBeInTheDocument();
    expect(within(cartao).getByText('/ unidade')).toBeInTheDocument();
    expect(within(cartao).getByText(/\/ pessoa/)).toBeInTheDocument();
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
    expect(within(cartao).queryByRole('radiogroup')).toBeNull();
  });

  it('diminuir até zero tira da sacola e o cartão volta a mostrar Adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    expect(within(cartao).getByRole('radio', { name: 'Unidades' })).toHaveAttribute('aria-checked', 'true');
    expect(within(cartao).getByLabelText('Quantidade')).toHaveValue('1');
    await u.click(within(cartao).getByRole('button', { name: 'Diminuir' }));
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });

  it('o cartão não tem área de foto (nem foto, nem inicial, nem ícone): nome, preços e botão', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(cartao.querySelector('[data-capa], img, svg')).toBeNull();
    expect(cartao).not.toHaveTextContent('Tortas');
    expect(cartao.className).toMatch(/before:pb-\[100%\]/); // altura mínima = largura: quadrado sem alargar a coluna
    expect(within(cartao).getByRole('heading', { name: 'Torta Mousse de Alho Poró' })).toBeInTheDocument();
  });

  it('adiciona por unidades e por pessoas e mostra o total', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    await u.click(within(cartao).getByRole('button', { name: 'Aumentar' })); // 2 unidades
    expect(within(screen.getByRole('region', { name: 'Sacola' })).getByText('R$ 328,80', { exact: false })).toBeInTheDocument(); // barra: 2 × R$ 164,40 (planilha)
    await u.click(within(cartao).getByRole('radio', { name: 'Pessoas' })); // vira 35 pessoas
    await u.click(screen.getByRole('button', { name: 'Ver sacola' }));
    const painel = screen.getByRole('dialog');
    expect(within(painel).getByText(/35 pessoas/)).toBeInTheDocument();
    expect(within(painel).getByText('Entrega')).toBeInTheDocument();
    expect(within(painel).getByText('a combinar')).toBeInTheDocument();
  });

  it('o valor unitário começa igual à planilha e, com um ingrediente editado, passa a vir da receita', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const { unmount } = renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(cartao).getByText('R$ 101,50', { exact: false })).toBeInTheDocument();
    unmount();
    await repositorios.precos.definir('Manteiga sem sal', 60);
    renderizarApp('/', { repositorios });
    const novo = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(novo).getByText('R$ 104,44', { exact: false })).toBeInTheDocument(); // 32,381 ÷ 1800 g × 1050 g = 18,889 ÷ 0,2 + 10
  });

  it('não mostra preços enquanto as embalagens não carregam', async () => {
    const repositorios = { ...criarRepositoriosLocais(localStorage), embalagens: { listar: () => new Promise<never>(() => {}), salvar: async () => {} } };
    renderizarApp('/', { repositorios });
    await screen.findByText('Carregando…');
    await new Promise((r) => setTimeout(r, 100)); // dá tempo de os produtos chegarem
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});
