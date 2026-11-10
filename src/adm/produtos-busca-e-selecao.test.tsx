/**
 * Produtos (pedido da dona de 10/11/2026): "Categorias" só na aba "Na vitrine"; nas abas, a busca (lupa, sem acento e sem
 * maiúscula) e uma caixinha em cada linha, com "Pôr na vitrine" e "Tirar da vitrine" para os selecionados de uma vez
 * (as mesmas ações da linha).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { apareceNaLoja } from '@/dominio/produtos';
import { renderizarApp } from '../../testes/renderizar';

async function abrir() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/produtos', { repositorios: repos, acesso: criarAcessoLocal(repos) });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findAllByRole('tab');
  return { u, repos };
}
const linhas = () => screen.queryAllByRole('combobox', { name: /: disponibilidade$/ });
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

describe('ADM: Produtos com busca e seleção', () => {
  it('"Categorias" aparece só na aba "Na vitrine"', async () => {
    const { u } = await abrir();
    expect(screen.queryByRole('button', { name: 'Categorias' })).toBeNull();
    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(screen.getByRole('button', { name: 'Categorias' })).toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: 'Meus produtos' }));
    expect(screen.queryByRole('button', { name: 'Categorias' })).toBeNull();
  });

  it('a busca filtra as linhas da aba pelo nome, sem acento e sem maiúscula', async () => {
    const { u, repos } = await abrir();
    const todos = await repos.produtos.listar();
    const termo = 'TORTA';
    const esperados = todos.filter((p) => semAcento(p.nome).includes('torta'));
    expect(esperados.length).toBeGreaterThan(0);
    expect(esperados.length).toBeLessThan(todos.length);
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), termo);
    expect(linhas()).toHaveLength(esperados.length);
  });

  it('com a seleção, "Tirar da vitrine" e "Pôr na vitrine" valem para todos os selecionados', async () => {
    const { u, repos } = await abrir();
    const naVitrine = (await repos.produtos.listar()).filter(apareceNaLoja);
    const [a, b] = naVitrine;
    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(linhas()).toHaveLength(naVitrine.length);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    await u.click(screen.getByLabelText(`Selecionar ${a.nome}`));
    await u.click(screen.getByLabelText(`Selecionar ${b.nome}`));
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    await u.click(within(screen.getByRole('group', { name: 'Ações em lote' })).getByRole('button', { name: 'Tirar da vitrine' }));
    await waitFor(() => expect(linhas()).toHaveLength(naVitrine.length - 2));
    const depois = await repos.produtos.listar();
    expect(depois.filter((p) => p.id === a.id || p.id === b.id).some(apareceNaLoja)).toBe(false);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();

    await u.click(screen.getByRole('tab', { name: 'Meus produtos' }));
    await u.click(screen.getByLabelText(`Selecionar ${a.nome}`));
    await u.click(screen.getByLabelText(`Selecionar ${b.nome}`));
    await u.click(within(screen.getByRole('group', { name: 'Ações em lote' })).getByRole('button', { name: 'Pôr na vitrine' }));
    await waitFor(async () => expect((await repos.produtos.listar()).filter((p) => p.id === a.id || p.id === b.id).every(apareceNaLoja)).toBe(true));
  });

  it('"Selecionar todos os visíveis" marca só as linhas que a busca deixou', async () => {
    const { u } = await abrir();
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'torta');
    const visiveis = linhas().length;
    await u.click(screen.getByLabelText('Selecionar todos os visíveis'));
    expect(screen.getByText(visiveis === 1 ? '1 selecionado' : `${visiveis} selecionados`)).toBeInTheDocument();
  });
});
