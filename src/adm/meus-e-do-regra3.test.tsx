/**
 * Os itens do buffet e os copiados do Regra 3 em abas separadas (decisão da dona, 09/11/2026, para todos os buffets):
 * Receitas tem "Minhas receitas" (sem a marca `origemNoRegra3`; abre nela) e "Do Regra 3" (com a marca); Produtos tem
 * "Na vitrine" (todas as origens), "Meus produtos" (sem a marca; abre nela) e "Do Regra 3". Desde 10/11/2026 as abas do Regra 3 chamam-se "Receitas Festa salva" e "Produtos Festa salva". No próprio Regra 3 nada é
 * "do Regra 3": a aba some e tudo conta como dele.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { apareceNaLoja } from '@/dominio/produtos';
import { renderizarApp } from '../../testes/renderizar';

const RECEITA_COPIADA = 'torta-de-limao-e-merengue';
const NOME_DA_RECEITA = /Torta de limão com merengue tostado/;
const PRODUTO_COPIADO = 'torta-mousse-de-alho-poro';
const NOME_DO_PRODUTO = /Torta Mousse de Alho Poró/;

/** Marca uma receita e um produto como copiados do Regra 3, como o botão "Produtos Festa salva" grava. */
async function comCopiados() {
  const repos = criarRepositoriosLocais(localStorage);
  const receitas = (await repos.receitas.listar()).map((r) => (r.id === RECEITA_COPIADA ? { ...r, origemNoRegra3: 'r3-receita' } : r));
  localStorage.setItem('encomendas:receitas', JSON.stringify(receitas));
  const produtos = (await repos.produtos.listar()).map((p) => (p.id === PRODUTO_COPIADO ? { ...p, origemNoRegra3: 'r3-produto' } : p));
  localStorage.setItem('encomendas:produtos', JSON.stringify(produtos));
  return criarRepositoriosLocais(localStorage);
}

/**
 * Abre a página no ADM. `outroBuffet`: a tela não é do Regra 3 (aqui, a administradora da plataforma dentro de outro
 * buffet, como o servidor diria; a tela de um buffet com a barra no endereço também não é).
 */
async function abrir(rota: string, repos: ReturnType<typeof criarRepositoriosLocais>, outroBuffet = false) {
  const u = userEvent.setup();
  const local = criarAcessoLocal(repos);
  const acesso = outroBuffet
    ? {
        ...local,
        estado: async (caminho?: string) => ({
          ...(await local.estado(caminho)),
          dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' },
        }),
      }
    : local;
  renderizarApp(rota, { repositorios: repos, acesso });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findAllByRole('tab');
  return u;
}
const abas = () => screen.getAllByRole('tab').map((t) => t.textContent);

describe('ADM: Receitas "Minhas receitas" e "Do Regra 3"', () => {
  it('em outro buffet, abre em "Minhas receitas" sem as copiadas; "Do Regra 3" mostra só as copiadas, com a busca de sempre', async () => {
    const repos = await comCopiados();
    const u = await abrir('/adm/receitas', repos, true);
    expect(abas()).toEqual(['Minhas receitas', 'Receitas Festa salva']);
    expect(screen.getByRole('tab', { name: 'Minhas receitas' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('link', { name: /Torta de frango/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: NOME_DA_RECEITA })).toBeNull();

    await u.click(screen.getByRole('tab', { name: 'Receitas Festa salva' }));
    expect(screen.getByRole('link', { name: NOME_DA_RECEITA })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de frango/ })).toBeNull();
    expect(
      screen
        .getAllByRole('link', { name: /./ })
        .filter((l) => l.getAttribute('href')?.startsWith('/adm/receitas/') && l.getAttribute('href') !== '/adm/receitas/nova'),
    ).toHaveLength(1);
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'zzzz');
    expect(screen.getByText('Nenhuma receita encontrada.')).toBeInTheDocument();
    // "Nova receita" só em "Minhas receitas" (pedido da dona de 11/11/2026)
    expect(screen.queryByRole('link', { name: /Nova receita/ })).toBeNull();
  });

  it('no Regra 3, não há a aba "Do Regra 3" e todas as receitas estão em "Minhas receitas"', async () => {
    const repos = await comCopiados();
    await abrir('/adm/receitas', repos);
    expect(abas()).toEqual(['Minhas receitas']);
    expect(await screen.findByRole('link', { name: NOME_DA_RECEITA })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Torta de frango/ })).toBeInTheDocument();
  });
});

describe('ADM: Produtos "Na vitrine", "Meus produtos" e "Do Regra 3"', () => {
  it('em outro buffet, abre em "Meus produtos" sem os copiados; "Do Regra 3" só os copiados; "Na vitrine" de todas as origens', async () => {
    const repos = await comCopiados();
    const u = await abrir('/adm/produtos', repos, true);
    expect(abas()).toEqual(['Na vitrine', 'Meus produtos', 'Produtos Festa salva']);
    expect(screen.getByRole('tab', { name: 'Meus produtos' })).toHaveAttribute('aria-selected', 'true');
    const todos = await repos.produtos.listar();
    const linhas = () => screen.queryAllByRole('combobox', { name: /: disponibilidade$/ });
    expect(screen.queryByRole('button', { name: NOME_DO_PRODUTO })).toBeNull();
    expect(linhas()).toHaveLength(todos.length - 1);

    await u.click(screen.getByRole('tab', { name: 'Produtos Festa salva' }));
    expect(linhas()).toHaveLength(1);
    expect(
      within(screen.getByRole('tabpanel')).getByRole('button', {
        name: NOME_DO_PRODUTO,
      }),
    ).toBeInTheDocument();

    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(linhas()).toHaveLength(todos.filter(apareceNaLoja).length);
    expect(screen.getByRole('button', { name: NOME_DO_PRODUTO })).toBeInTheDocument();
  });

  it('no Regra 3, não há a aba "Do Regra 3" e todos os produtos estão em "Meus produtos"', async () => {
    const repos = await comCopiados();
    await abrir('/adm/produtos', repos);
    expect(abas()).toEqual(['Na vitrine', 'Meus produtos']);
    expect(screen.getByRole('button', { name: NOME_DO_PRODUTO })).toBeInTheDocument();
    expect(screen.queryAllByRole('combobox', { name: /: disponibilidade$/ })).toHaveLength((await repos.produtos.listar()).length);
  });
});
