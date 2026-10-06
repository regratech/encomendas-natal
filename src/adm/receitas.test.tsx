import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { renderizarApp } from '../../testes/renderizar';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('ADM: receitas', () => {
  it('a busca por ingrediente acha a receita, sem se importar com acento ou caixa', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /Torta de frango/ });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'DAMASCO');
    expect(screen.getByRole('link', { name: /Couscous marroquino com frutas secas/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de frango/ })).toBeNull();
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar receita' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'zzzz');
    expect(screen.getByText('Nenhuma receita encontrada.')).toBeInTheDocument();
  });

  it('os atalhos de categoria filtram a lista', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /Torta de frango/ });
    await u.click(screen.getByRole('button', { name: 'Saladas' }));
    expect(screen.getByRole('link', { name: /Couscous marroquino com frutas secas/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de frango/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByRole('link', { name: /Torta de frango/ })).toBeInTheDocument();
  });

  it('abrir a receita e escolher 2× dobra a primeira quantidade', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /Couscous marroquino com frutas secas/ }));
    await screen.findByRole('heading', { name: 'Couscous marroquino com frutas secas', level: 1 });
    const primeira = () => within(screen.getAllByRole('table')[0]).getAllByRole('row')[1];
    expect(within(primeira()).getAllByText('600')).toHaveLength(2);
    expect(screen.getAllByText(/Refrigerado 3 dias/).length).toBeGreaterThan(0);
    await u.click(screen.getByRole('button', { name: '2×' }));
    expect(within(primeira()).getAllByText('1.200')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('o resumo só aparece na escala 1×', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /Couscous marroquino com frutas secas/ }));
    await screen.findByRole('heading', { name: 'Couscous marroquino com frutas secas', level: 1 });
    expect(screen.getAllByText('Custo por pessoa').length).toBeGreaterThan(0);
    await u.click(screen.getByRole('button', { name: '2×' }));
    expect(screen.queryByText('Custo por pessoa')).toBeNull();
    await u.click(screen.getByRole('button', { name: '1×' }));
    expect(screen.getAllByText('Custo por pessoa').length).toBeGreaterThan(0);
  });
});
