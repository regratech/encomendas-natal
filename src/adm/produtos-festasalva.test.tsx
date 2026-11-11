/**
 * Desde 10/11/2026 (proposta 12) copiar do Festa salva é só em Nossos modelos: as abas listam o que a loja já copiou, como
 * as outras abas, com "Ver em Nossos modelos"; o painel de importar saiu (copiar e excluir são testados em Nossos modelos).
 *
 * "Produtos Festa salva" nas telas (pedido da dona de 05/11/2026; desde 09/11/2026 "a aba já é a janela"): a aba
 * "Do Regra 3" em Produtos e em Receitas (desde 10/11/2026 "Produtos Festa salva" e "Receitas Festa salva"; o conteúdo é o da antiga janela), só em outro buffet (o Regra 3 não vê), com as
 * caixinhas e a marca "Já no seu cardápio" (que abre a cópia do buffet), "Importar" com os marcados que ainda não estão
 * no buffet e "Excluir" com o aviso antes. Não há mais o botão no alto da página.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

/** A administradora dentro de outro buffet (a tela não é a do Regra 3), como o servidor diria. */
const OUTRO_BUFFET: Partial<EstadoDaSessao> = { produtosFestasalva: true, dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' } };
/** O produto do buffet que é a cópia da "Torta de frango" do Regra 3 (id "torta" lá), como o "Importar" grava. */
const COPIA = 'torta-mousse-de-alho-poro';

async function comACopia() {
  const repos = criarRepositoriosLocais(localStorage);
  const produtos = (await repos.produtos.listar()).map((p) => (p.id === COPIA ? { ...p, origemNoRegra3: 'torta' } : p));
  localStorage.setItem('encomendas:produtos', JSON.stringify(produtos));
  return produtos.find((p) => p.id === COPIA)!;
}

function montar(rota: string, sessao: Partial<EstadoDaSessao>) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  const acesso = { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...sessao }) };
  return renderizarApp(rota, { repositorios, acesso });
}
async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}
/** Abre a aba e devolve o painel dela. */
async function abrirAba(u: Usuario, nome: string) {
  await u.click(await screen.findByRole('tab', { name: nome }));
  return screen.getByRole('tabpanel');
}

/** O servidor de mentira das rotas `/api/produtos-festasalva*`. */
function servidor(comEncomenda: string[] = []) {
  const pedidos: { endereco: string; corpo?: { ids: string[] } }[] = [];
  const noCardapio = new Set(['torta']);
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown) => new Response(JSON.stringify(dados), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/produtos-festasalva/importar') (corpo.ids as string[]).forEach((id) => noCardapio.add(id));
    if (endereco === '/api/produtos-festasalva/excluir') {
      const ids = corpo.ids as string[];
      ids.filter((id) => !comEncomenda.includes(id)).forEach((id) => noCardapio.delete(id));
      return json({ excluidos: { mantidos: ids.filter((id) => comEncomenda.includes(id)) } });
    }
    if (endereco.startsWith('/api/produtos-festasalva')) {
      return json({
        produtos: [
          { id: 'torta', nome: 'Torta de frango', categoria: 'Tortas', noCardapio: noCardapio.has('torta') },
          { id: 'salada', nome: 'Salada de grãos', categoria: 'Saladas', noCardapio: noCardapio.has('salada') },
        ],
      });
    }
    return json({ erro: 'Endereço não encontrado' });
  });
  return { fetch, pedidos };
}

describe('"Produtos Festa salva" nas telas', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('no Regra 3 não há as abas do Regra 3 nem o botão', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', {});
    await entrar(u);
    expect(await screen.findByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Produtos Festa salva' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Produtos Festa salva' })).toBeNull();
  });

  it('em outro buffet, a aba "Produtos Festa salva" e nenhum botão no alto', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    expect(await screen.findByRole('tab', { name: 'Produtos Festa salva' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Produtos Festa salva' })).toBeNull();
  });

  it('em Produtos, a aba "Produtos Festa salva" lista só os copiados, como as outras abas, e leva a Nossos modelos para copiar outros', async () => {
    const copia = await comACopia();
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const painel = await abrirAba(u, 'Produtos Festa salva');
    expect(within(painel).getByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/adm/nossos-modelos?aba=produtos');
    // a cópia, com a busca, a seleção e o resto da linha de sempre; o painel de importar saiu
    const linha = within(painel).getByText(/Torta mousse de alho poró/i).closest('li')!;
    expect(within(linha).getByLabelText(`${copia.nome}: disponibilidade`)).toBeInTheDocument();
    expect(within(painel).getAllByRole('listitem')).toHaveLength(1);
    expect(within(painel).queryByRole('button', { name: 'Importar' })).toBeNull();
    expect(within(painel).queryByRole('toolbar', { name: 'Produtos Festa salva' })).toBeNull();
    expect(s.pedidos.some((p) => p.endereco.startsWith('/api/produtos-festasalva'))).toBe(false);
    await u.type(within(painel).getByRole('searchbox', { name: 'Buscar produto' }), 'nada assim');
    expect(within(painel).queryByText(/Torta mousse de alho poró/i)).toBeNull();
  });

  it('"Novo produto" só na aba "Meus produtos" (pedido da dona de 11/11/2026)', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    expect(await screen.findByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
    await abrirAba(u, 'Na vitrine');
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull();
    await abrirAba(u, 'Produtos Festa salva');
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull();
    await abrirAba(u, 'Meus produtos');
    expect(screen.getByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
  });

  it('"Nova receita" só na aba "Minhas receitas" (pedido da dona de 11/11/2026)', async () => {
    const u = userEvent.setup();
    montar('/adm/receitas', OUTRO_BUFFET);
    await entrar(u);
    expect(await screen.findByRole('link', { name: 'Nova receita' })).toBeInTheDocument();
    await abrirAba(u, 'Receitas Festa salva');
    expect(screen.queryByRole('link', { name: 'Nova receita' })).toBeNull();
    await abrirAba(u, 'Minhas receitas');
    expect(screen.getByRole('link', { name: 'Nova receita' })).toBeInTheDocument();
  });

  it('a linha da cópia abre a janela do produto do buffet', async () => {
    await comACopia();
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const painel = await abrirAba(u, 'Produtos Festa salva');
    await u.click(within(painel).getByText(/Torta mousse de alho poró/i));
    expect(within(await screen.findByRole('dialog')).getByRole('heading', { name: /Torta mousse de alho poró/i })).toBeInTheDocument();
  });

  it('em Receitas, a aba "Receitas Festa salva" lista só as copiadas e leva a Nossos modelos para copiar outras', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const receitas = (await repos.receitas.listar()).map((r, i) => (i === 0 ? { ...r, origemNoRegra3: 'r-x' } : r));
    localStorage.setItem('encomendas:receitas', JSON.stringify(receitas));
    const u = userEvent.setup();
    montar('/adm/receitas', OUTRO_BUFFET);
    await entrar(u);
    await screen.findAllByRole('tab');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Minhas receitas', 'Receitas Festa salva']);
    const painel = await abrirAba(u, 'Receitas Festa salva');
    expect(within(painel).getByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/adm/nossos-modelos?aba=receitas');
    expect(within(painel).getAllByRole('link', { name: /preparo|ingrediente/ })).toHaveLength(1);
    expect(within(painel).getByRole('link', { name: new RegExp(receitas[0].titulo, 'i') })).toHaveAttribute('href', `/adm/receitas/${receitas[0].id}`);
    expect(within(painel).getByLabelText(`Selecionar ${receitas[0].titulo}`)).toBeInTheDocument();
    expect(within(painel).queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
    expect(within(painel).queryByRole('list', { name: 'Produtos Festa salva' })).toBeNull();
  });
});
