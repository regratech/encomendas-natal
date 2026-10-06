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

  it('adiciona por unidades e por pessoas e mostra o total', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    await u.click(within(cartao).getByRole('button', { name: 'Aumentar' })); // 2 unidades
    expect(within(screen.getByRole('region', { name: 'Sacola' })).getByText('R$ 328,80', { exact: false })).toBeInTheDocument(); // barra
    await u.click(within(cartao).getByRole('radio', { name: 'Pessoas' })); // vira 35 pessoas
    await u.click(screen.getByRole('button', { name: 'Ver sacola' }));
    const painel = screen.getByRole('dialog');
    expect(within(painel).getByText(/35 pessoas/)).toBeInTheDocument();
    expect(within(painel).getByText('Entrega')).toBeInTheDocument();
    expect(within(painel).getByText('a combinar')).toBeInTheDocument();
  });

  it('não mostra preços enquanto as embalagens não carregam', async () => {
    const repositorios = { ...criarRepositoriosLocais(localStorage), embalagens: { listar: () => new Promise<never>(() => {}), salvar: async () => {} } };
    renderizarApp('/', { repositorios });
    await screen.findByText('Carregando…');
    await new Promise((r) => setTimeout(r, 100)); // dá tempo de os produtos chegarem
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});
