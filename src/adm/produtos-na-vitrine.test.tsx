/**
 * Produtos em duas abas (desenho de 09/11/2026): "Na vitrine" (o que o cliente vê) e "Meus produtos" (todos do buffet).
 * "Tirar da vitrine" e "Pôr na vitrine" só mudam a disponibilidade de sempre (Fora da vitrine / À venda): nada se apaga.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { disponibilidadeDe } from '@/dominio/produtos';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';
const NOME = 'Torta Mousse de Alho Poró';

async function abrir() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/produtos', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: new RegExp(NOME) });
  return { u, repos };
}
const linha = () => screen.getByRole('button', { name: new RegExp(NOME) }).closest('li')!;
const torta = async (repos: ReturnType<typeof criarRepositoriosLocais>) => (await repos.produtos.listar()).find((p) => p.id === TORTA)!;

describe('ADM: Produtos "Na vitrine" e "Meus produtos"', () => {
  it('abre em "Meus produtos" (todos); "Tirar da vitrine" esconde do cliente sem apagar; "Pôr na vitrine" volta', async () => {
    const { u, repos } = await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Na vitrine', 'Meus produtos']);
    expect(screen.getByRole('tab', { name: 'Meus produtos' })).toHaveAttribute('aria-selected', 'true');
    const total = (await repos.produtos.listar()).length;

    await u.click(within(linha()).getByRole('button', { name: 'Tirar da vitrine' }));
    await waitFor(async () => expect(disponibilidadeDe(await torta(repos))).toBe('oculto'));
    expect((await repos.produtos.listar()).length).toBe(total);
    // continua em Meus produtos, agora com "Pôr na vitrine"
    expect(await within(linha()).findByRole('button', { name: 'Pôr na vitrine' })).toBeInTheDocument();

    // em Na vitrine, não aparece
    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(screen.queryByRole('button', { name: new RegExp(NOME) })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Tirar da vitrine' }).length).toBe(total - 1);
    expect(screen.queryByRole('button', { name: 'Pôr na vitrine' })).toBeNull();

    await u.click(screen.getByRole('tab', { name: 'Meus produtos' }));
    await u.click(within(linha()).getByRole('button', { name: 'Pôr na vitrine' }));
    await waitFor(async () => expect(disponibilidadeDe(await torta(repos))).toBe('a-venda'));
    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(await screen.findByRole('button', { name: new RegExp(NOME) })).toBeInTheDocument();
  });

  it('"Na vitrine" é o que o cliente vê: o produto "À venda" sem preço de venda não está nela e o "Pôr na vitrine" dele fica desativado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    // como um produto antigo guardado sem preço (o cadastro de hoje recusa gravar assim)
    const todos = await repos.produtos.listar();
    localStorage.setItem('encomendas:produtos', JSON.stringify(todos.map((p) => (p.id === TORTA ? { ...p, modoDePreco: 'informado', disponibilidade: 'a-venda' } : p))));
    const { u } = await abrir();
    expect(within(linha()).getByRole('button', { name: 'Pôr na vitrine' })).toBeDisabled();
    expect(within(linha()).queryByRole('button', { name: 'Tirar da vitrine' })).toBeNull();
    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(screen.queryByRole('button', { name: new RegExp(NOME) })).toBeNull();
  });
});
