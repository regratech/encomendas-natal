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

  it('o filtro da situação do estoque deixa de fora o item "Não uso" (o selo dele é "Não uso")', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Leite Teta', naoUso: true });
    await criarInsumo(repos, { nome: 'Açúcar Teta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }), 'teta');
    // sem nenhum item no filtro, a lista some
    const nomes = () => {
      const l = screen.queryByRole('list', { name: 'Insumos' });
      return l ? within(l).queryAllByText(/Teta$/).map((e) => e.textContent) : [];
    };
    expect(nomes()).toEqual(expect.arrayContaining(['Leite Teta', 'Açúcar Teta']));
    for (const s of ['Estoque zerado', 'Estoque baixo', 'Estoque normal']) {
      await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do estoque' }), s);
      expect(nomes()).not.toContain('Leite Teta');
    }
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do estoque' }), 'Estoque zerado');
    expect(nomes()).toContain('Açúcar Teta');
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

  it('a receita nova (criada pela dona) mostra o aviso no insumo "Não uso", que não conta na falta nem vai para a lista de compras', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const base = { categoria: 'Teste', alertaQuando: 'atingir' as const, fc: 1, unidade: 'kg' as const, precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 };
    const chocolate = await repos.insumos.salvar({ ...base, nome: 'Chocolate Teta' });
    const leite = await repos.insumos.salvar({ ...base, nome: 'Leite Teta', naoUso: true });
    const receita = await repos.receitas.criar({
      titulo: 'Brigadeiro Teta',
      categoria: 'Sobremesas',
      componentes: [
        { tipo: 'insumo', id: chocolate.id, quantidade: 100, unidade: 'g' },
        { tipo: 'insumo', id: leite.id, quantidade: 500, unidade: 'g' },
      ],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    const u = userEvent.setup();
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    const tabela = await screen.findByRole('table', { name: 'Ingredientes' });
    expect(within(within(tabela).getByRole('row', { name: /Leite Teta/ })).getByText(AVISO_DA_RECEITA)).toBeInTheDocument();
    expect(within(within(tabela).getByRole('row', { name: /Chocolate Teta/ })).queryByText(AVISO_DA_RECEITA)).toBeNull();
    // os dois faltam no estoque, mas só o Chocolate conta e vai para a lista
    expect(screen.getByText('1 item em falta no estoque')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    expect(await screen.findByText('Itens enviados para a lista de compras')).toBeInTheDocument();
    expect((await repos.compras.listar()).map((i) => i.nome)).toEqual(['Chocolate Teta']);
  });

  it('a receita nova cujo único insumo em falta é "Não uso" não oferece enviar para a lista de compras', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const leite = await repos.insumos.salvar({ categoria: 'Teste', alertaQuando: 'atingir', fc: 1, unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, nome: 'Leite Teta', naoUso: true });
    const receita = await repos.receitas.criar({
      titulo: 'Doce Teta',
      categoria: 'Sobremesas',
      componentes: [{ tipo: 'insumo', id: leite.id, quantidade: 500, unidade: 'g' }],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    const u = userEvent.setup();
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('table', { name: 'Ingredientes' });
    expect(screen.getByText(AVISO_DA_RECEITA)).toBeInTheDocument();
    expect(screen.getByText('Nenhum item em falta no estoque')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar para a lista de compras' })).toBeNull();
  });
});
