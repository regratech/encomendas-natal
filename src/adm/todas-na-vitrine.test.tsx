/**
 * "Todas" na vitrine no ADM (pedido da dona de 12/11/2026): em Configurações › Identidade visual › Produtos na loja, a
 * escolha "Como mostrar os produtos" (com "Ver todas", o padrão, ou "Cardápio completo"); com "Ver todas", em Produtos ›
 * Na vitrine, a estrela "Destaque na categoria" (até 4 por categoria) escolhe os que aparecem primeiro.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrar(u: Usuario, rota: string, repos: Repositorios) {
  renderizarApp(rota, { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('Como mostrar os produtos (Identidade visual)', () => {
  it('vem em "Com Ver todas" nas lojas de antes; escolher "Cardápio completo" e salvar grava na loja', async () => {
    localStorage.clear();
    const repos = criarRepositoriosLocais(localStorage);
    const u = userEvent.setup();
    await entrar(u, '/adm/configuracoes?aba=identidade-visual', repos);
    const secao = await screen.findByRole('region', { name: 'Produtos na loja' });
    const grupo = within(secao).getByRole('radiogroup', { name: 'Como mostrar os produtos' });
    expect(within(grupo).getByRole('radio', { name: /Com “Ver todas”/ })).toBeChecked();
    await u.click(within(grupo).getByRole('radio', { name: /Cardápio completo/ }));
    await u.click(within(secao).getByRole('button', { name: 'Salvar produtos na loja' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).comoMostrarTodas).toBe('cardapio-completo'));
  });
});

describe('Destaque na categoria (Produtos › Na vitrine)', () => {
  async function abrirNaVitrine(repos: Repositorios) {
    const u = userEvent.setup();
    await entrar(u, '/adm/produtos', repos);
    await u.click(await screen.findByRole('tab', { name: 'Na vitrine' }));
    return u;
  }

  it('a estrela marca e desmarca; com 4 na categoria, as outras estrelas dela ficam desligadas', async () => {
    localStorage.clear();
    const repos = criarRepositoriosLocais(localStorage);
    const tortas = (await repos.produtos.listar()).filter((p) => p.categoria === 'Tortas');
    const u = await abrirNaVitrine(repos);
    const secao = await screen.findByRole('region', { name: 'Tortas' });
    expect(within(secao).getByText('Até 4 por categoria.')).toBeInTheDocument();
    // uma estrela por linha, na ordem da lista (a de sempre)
    const estrela = (i: number) => within(secao).getAllByRole('button', { name: 'Destaque na categoria' })[i];
    expect(within(secao).getAllByRole('button', { name: 'Destaque na categoria' })).toHaveLength(tortas.length);
    expect(estrela(0)).toHaveAttribute('aria-pressed', 'false');
    for (const i of [3, 0, 1, 2]) {
      await u.click(estrela(i));
      await waitFor(() => expect(estrela(i)).toHaveAttribute('aria-pressed', 'true'));
    }
    expect((await repos.configuracao.obter()).destaquesNaCategoria).toEqual([3, 0, 1, 2].map((i) => tortas[i].id));
    expect(estrela(4)).toBeDisabled();
    await u.click(estrela(0));
    await waitFor(() => expect(estrela(0)).toHaveAttribute('aria-pressed', 'false'));
    expect(estrela(4)).toBeEnabled();
    expect((await repos.configuracao.obter()).destaquesNaCategoria).toEqual([3, 1, 2].map((i) => tortas[i].id));
  });

  it('com "Cardápio completo", as estrelas não aparecem (não mudam nada na vitrine)', async () => {
    localStorage.clear();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), comoMostrarTodas: 'cardapio-completo' });
    await abrirNaVitrine(repos);
    const secao = await screen.findByRole('region', { name: 'Tortas' });
    expect(within(secao).queryByRole('button', { name: 'Destaque na categoria' })).toBeNull();
  });

  it('nas outras abas, sem estrela', async () => {
    localStorage.clear();
    const repos = criarRepositoriosLocais(localStorage);
    const u = userEvent.setup();
    await entrar(u, '/adm/produtos', repos);
    await screen.findByRole('tab', { name: 'Meus produtos' });
    await screen.findAllByRole('region');
    expect(screen.queryByRole('button', { name: 'Destaque na categoria' })).toBeNull();
  });
});
