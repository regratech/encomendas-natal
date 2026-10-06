import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('ADM: embalagens', () => {
  it('a lista começa com "Embalagem da planilha"', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    expect(await screen.findByText('Embalagem da planilha')).toBeInTheDocument();
  });

  it('cadastrar "Caixa kraft" a R$ 12 aparece na lista', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12,50');
    await u.type(within(janela).getByLabelText('Descrição (opcional)'), 'Com alça');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Caixa kraft')).toBeInTheDocument();
    expect(screen.getByText('R$ 12,50')).toBeInTheDocument();
    expect(screen.getByText('Com alça')).toBeInTheDocument();
    expect((await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')?.custo).toBe(12.5);
  });

  it('exige nome e custo válido e não grava', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByLabelText('Unidade')).toHaveValue('unidade');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome')).toBeInTheDocument();
    expect(within(janela).getByText(/Informe o custo/)).toBeInTheDocument();
    expect(await repos.embalagens.listar()).toHaveLength(1);
  });

  it('editar o custo da embalagem da planilha para 11 muda o produto de alho poró para R$ 165,40', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    const custo = within(janela).getByLabelText('Custo (R$)');
    await u.clear(custo);
    await u.type(custo, '11');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await u.click(screen.getByRole('link', { name: 'Produtos' }));
    const link = await screen.findByRole('link', { name: /Torta Mousse de Alho Poró/ });
    expect(within(link).getByText('R$ 165,40')).toBeInTheDocument();
  });
});
