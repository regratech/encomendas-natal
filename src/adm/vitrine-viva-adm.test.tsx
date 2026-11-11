/**
 * A vitrine viva no ADM (pedido da dona de 11/11/2026): o "Destaque na vitrine" no cadastro do produto e o "Ícone da
 * categoria" na janela Categorias da vitrine.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const NOME_DA_TORTA = 'Torta Mousse de Alho Poró';
const TORTA = 'torta-mousse-de-alho-poro';

async function entrarEmProdutos() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/produtos', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) });
  return { u, repos };
}

describe('ADM: Destaque na vitrine', () => {
  it('marcar no produto guarda o destaque; desmarcar tira', async () => {
    const { u, repos } = await entrarEmProdutos();
    await u.click(screen.getByRole('button', { name: new RegExp(NOME_DA_TORTA) }));
    let janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    const caixa = within(janela).getByRole('checkbox', { name: 'Destaque na vitrine' });
    expect(caixa).not.toBeChecked();
    await u.click(caixa);
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.destaqueNaVitrine).toBe(true));

    janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    expect(within(janela).getByRole('checkbox', { name: 'Destaque na vitrine' })).toBeChecked();
    await u.click(within(janela).getByRole('checkbox', { name: 'Destaque na vitrine' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)).not.toHaveProperty('destaqueNaVitrine'));
  });

  it('o produto novo pode nascer em destaque', async () => {
    const { u, repos } = await entrarEmProdutos();
    await u.click(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    await u.type(within(janela).getByLabelText('Nome'), 'Panetone trufado');
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '60');
    await u.click(within(janela).getByRole('checkbox', { name: 'Destaque na vitrine' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.nome === 'Panetone trufado')?.destaqueNaVitrine).toBe(true));
  });
});

describe('ADM: Ícone da categoria', () => {
  it('escolhe, troca e tira o ícone de uma categoria', async () => {
    const { u, repos } = await entrarEmProdutos();
    await u.click(await screen.findByRole('tab', { name: 'Na vitrine' }));
    await u.click(await screen.findByRole('button', { name: 'Categorias' }));
    const janela = await screen.findByRole('dialog', { name: 'Categorias da vitrine' });

    await u.click(within(janela).getByRole('button', { name: 'Ícone da categoria Tortas' }));
    const escolha = within(janela).getByRole('group', { name: 'Ícone da categoria Tortas' });
    await u.click(within(escolha).getByRole('button', { name: 'Fatia de bolo' }));
    await waitFor(async () => expect(await repos.categorias.icones()).toEqual({ Tortas: 'fatia-de-bolo' }));
    // o botão da linha passa a mostrar o ícone escolhido; a escolha fecha
    expect(await within(janela).findByTestId('icone-fatia-de-bolo')).toBeInTheDocument();
    expect(within(janela).queryByRole('group', { name: 'Ícone da categoria Tortas' })).toBeNull();

    await u.click(within(janela).getByRole('button', { name: 'Ícone da categoria Tortas' }));
    const deNovo = within(janela).getByRole('group', { name: 'Ícone da categoria Tortas' });
    expect(within(deNovo).getByRole('button', { name: 'Fatia de bolo' })).toHaveAttribute('aria-pressed', 'true');
    await u.click(within(deNovo).getByRole('button', { name: 'Sem ícone' }));
    await waitFor(async () => expect(await repos.categorias.icones()).toEqual({}));
  });
});
