import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { abrirNoAdm, criarInsumo } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

/** A marca "Não uso" nos insumos (pedido da dona de 03/11/2026): a caixa na ficha, o selo na lista e o aviso na receita. */

const AVISO_DA_RECEITA = 'Este insumo está marcado como "Não uso" e não entra na lista de compras.';
const lista = () => screen.getByRole('list', { name: 'Insumos' });
const linhaDe = (nome: string) => within(lista()).getByText(nome).closest('li') as HTMLElement;
const insumoDe = async (repos: Repositorios, nome: string) => (await repos.insumos.listar()).find((i) => i.nome === nome)!;

describe('ADM: a marca "Não uso"', () => {
  it('na ficha do insumo, marcar "Não uso" grava naoUso; desmarcar grava sem o campo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Leite Teta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }), 'leite teta');
    await u.click(within(lista()).getByRole('button', { name: /^Leite Teta/ }));
    const janela = within(await screen.findByRole('dialog', { name: 'Leite Teta' }));
    const caixa = janela.getByRole('checkbox', { name: 'Não uso' });
    expect(caixa).not.toBeChecked();
    await u.click(caixa);
    await waitFor(async () => expect((await insumoDe(repos, 'Leite Teta')).naoUso).toBe(true));
    expect(janela.getByRole('checkbox', { name: 'Não uso' })).toBeChecked();
    await u.click(janela.getByRole('checkbox', { name: 'Não uso' }));
    await waitFor(async () => expect('naoUso' in (await insumoDe(repos, 'Leite Teta'))).toBe(false));
    expect(janela.getByRole('checkbox', { name: 'Não uso' })).not.toBeChecked();
  });

  it('na lista de Insumos, o item marcado mostra o selo "Não uso"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Leite Teta', naoUso: true });
    await criarInsumo(repos, { nome: 'Açúcar Teta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }), 'teta');
    expect(within(linhaDe('Leite Teta')).getByText('Não uso')).toBeInTheDocument();
    expect(within(linhaDe('Açúcar Teta')).queryByText('Não uso')).toBeNull();
  });

  it('a receita com um ingrediente "Não uso" mostra o aviso nele', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const farinha = await insumoDe(repos, 'Farinha de trigo');
    await repos.insumos.salvar({ ...farinha, naoUso: true });
    const u = userEvent.setup();
    renderizarApp('/adm/receitas/torta-de-limao-e-merengue', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'Torta de limão com merengue tostado', level: 1 });
    const avisos = await screen.findAllByText(AVISO_DA_RECEITA);
    for (const aviso of avisos) expect(aviso.closest('td')).toHaveTextContent(/^Farinha de trigo/);
    // só as linhas da Farinha têm o aviso; os outros ingredientes (que existem) ficam sem ele
    const nomes = [...document.querySelectorAll('tbody tr > td:first-child')] as HTMLElement[];
    const daFarinha = nomes.filter((td) => /^Farinha de trigo/.test(td.textContent ?? ''));
    const comAviso = nomes.filter((td) => td.textContent?.includes(AVISO_DA_RECEITA));
    expect(daFarinha.length).toBeGreaterThan(0);
    expect(comAviso).toEqual(daFarinha);
    expect(nomes.length).toBeGreaterThan(daFarinha.length);
  });
});
