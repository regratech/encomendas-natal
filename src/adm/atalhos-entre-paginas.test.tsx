/**
 * Os atalhos entre páginas (proposta 13c, 10/11/2026): a receita que guarda um preparo pronto leva a ele ("Ver preparo
 * pronto") e o preparo leva à receita ("Ver receita"); a Lista de compras leva aos Insumos ("Ver insumos").
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm } from '../../testes/estoque';

describe('atalhos entre páginas', () => {
  it('receita ↔ preparo pronto: "Ver preparo pronto" abre o preparo na página dele; "Ver receita" volta à receita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const [receita] = await repos.receitas.listar();
    const preparo = await repos.preparos.salvar({ nome: 'Base pronta', unidade: 'g', receitaId: receita.id, blocoDaReceita: 0 });
    const { u } = await abrirNoAdm(`/adm/receitas/${receita.id}`, repos);
    const link = await screen.findByRole('link', { name: 'Ver preparo pronto' });
    expect(link).toHaveAttribute('href', `/adm/preparos?preparo=${preparo.id}`);
    await u.click(link);
    const janela = within(await screen.findByRole('dialog', { name: 'Base pronta' }));
    expect(janela.getByRole('link', { name: 'Ver receita' })).toHaveAttribute('href', `/adm/receitas/${receita.id}`);

    await u.click(janela.getByRole('link', { name: 'Ver receita' }));
    expect(await screen.findByRole('link', { name: 'Ver preparo pronto' })).toBeInTheDocument();
  });

  it('o preparo independente (sem receita) não tem "Ver receita"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Calda solta', unidade: 'g', custoUnitario: 1 });
    await abrirNoAdm(`/adm/preparos?preparo=${preparo.id}`, repos);
    const janela = within(await screen.findByRole('dialog', { name: 'Calda solta' }));
    expect(janela.queryByRole('link', { name: 'Ver receita' })).toBeNull();
  });

  it('a Lista de compras leva aos Insumos', async () => {
    await abrirNoAdm('/adm/compras', criarRepositoriosLocais(localStorage));
    expect(await screen.findByRole('link', { name: 'Ver insumos' })).toHaveAttribute('href', '/adm/insumos');
  });
});
