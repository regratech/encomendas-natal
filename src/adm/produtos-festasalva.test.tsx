/**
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
import { AVISO_DE_ENCOMENDAS_EM_ABERTO, AVISO_DE_EXCLUIR } from './produtos-festasalva';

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

  it('em Receitas, a aba "Receitas Festa salva" mostra a mesma lista; "Já no seu cardápio" abre a receita da cópia', async () => {
    const copia = await comACopia();
    const u = userEvent.setup();
    montar('/adm/receitas', OUTRO_BUFFET);
    await entrar(u);
    await screen.findAllByRole('tab');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Minhas receitas', 'Receitas Festa salva']);
    expect(screen.queryByRole('button', { name: 'Produtos Festa salva' })).toBeNull();
    const painel = await abrirAba(u, 'Receitas Festa salva');
    const lista = await within(painel).findByRole('list', { name: 'Produtos Festa salva' });
    expect(within(lista).getByLabelText('Salada de grãos (Saladas)')).toBeInTheDocument();
    const marca = within(within(lista).getByText(/Torta de frango/).closest('li')!).getByRole('link', { name: 'Já no seu cardápio' });
    expect(marca).toHaveAttribute('href', `/adm/receitas/${copia.receitaId}`);
  });

  it('em Produtos, "Já no seu cardápio" abre a janela do produto do buffet (a cópia)', async () => {
    await comACopia();
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const painel = await abrirAba(u, 'Produtos Festa salva');
    const lista = await within(painel).findByRole('list', { name: 'Produtos Festa salva' });
    await u.click(within(within(lista).getByText(/Torta de frango/).closest('li')!).getByRole('button', { name: 'Já no seu cardápio' }));
    expect(within(await screen.findByRole('dialog')).getByRole('heading', { name: /Torta mousse de alho poró/i })).toBeInTheDocument();
  });

  it('a aba: marca "Já no seu cardápio", importa os marcados que faltam e exclui com o aviso antes', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const janela = await abrirAba(u, 'Produtos Festa salva');
    const lista = await within(janela).findByRole('list', { name: 'Produtos Festa salva' });
    const linhaDa = (nome: string) => within(lista).getByText(new RegExp(nome)).closest('li')!;
    expect(within(linhaDa('Torta de frango')).getByText('Já no seu cardápio')).toBeInTheDocument();
    expect(within(linhaDa('Salada de grãos')).queryByText('Já no seu cardápio')).toBeNull();
    const importar = within(janela).getByRole('button', { name: 'Importar' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    expect(importar).toBeDisabled();
    expect(excluir).toBeDisabled();

    // importar: só os marcados que ainda não estão no buffet
    await u.click(within(janela).getByLabelText('Salada de grãos (Saladas)'));
    await u.click(within(janela).getByLabelText('Torta de frango (Tortas)'));
    await u.click(importar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada'] }));
    await waitFor(() => expect(within(linhaDa('Salada de grãos')).getByText('Já no seu cardápio')).toBeInTheDocument());
    expect((within(janela).getByLabelText('Salada de grãos (Saladas)') as HTMLInputElement).checked).toBe(false);

    // excluir: pergunta antes; "Cancelar" não manda nada
    await u.click(within(janela).getByLabelText('Torta de frango (Tortas)'));
    await u.click(within(janela).getByRole('button', { name: 'Excluir' }));
    expect(within(janela).getByText(AVISO_DE_EXCLUIR)).toBeInTheDocument();
    expect(AVISO_DE_EXCLUIR).toBe('Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.');
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect(within(janela).queryByText(AVISO_DE_EXCLUIR)).toBeNull();
    expect(s.pedidos.some((p) => p.endereco === '/api/produtos-festasalva/excluir')).toBe(false);
    await u.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await u.click(within(within(janela).getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/excluir')?.corpo).toEqual({ ids: ['torta'] }));
    await waitFor(() => expect(within(linhaDa('Torta de frango')).queryByText('Já no seu cardápio')).toBeNull());
  });

  it('o produto com encomenda em aberto fica: a aba avisa', async () => {
    vi.stubGlobal('fetch', servidor(['torta']).fetch);
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const janela = await abrirAba(u, 'Produtos Festa salva');
    await u.click(await within(janela).findByLabelText('Torta de frango (Tortas)'));
    expect(within(janela).queryByText(AVISO_DE_ENCOMENDAS_EM_ABERTO)).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await u.click(within(within(janela).getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    expect(await within(janela).findByText('Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.')).toBeInTheDocument();
    expect(within(janela).getByText('Já no seu cardápio')).toBeInTheDocument();
  });

  it('a busca da aba filtra a lista do Regra 3 pelo nome (sem acento e sem maiúscula)', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const painel = await abrirAba(u, 'Produtos Festa salva');
    const lista = await within(painel).findByRole('list', { name: 'Produtos Festa salva' });
    await u.type(within(painel).getByRole('searchbox', { name: 'Buscar produto' }), 'GRAOS');
    expect(within(lista).getByLabelText('Salada de grãos (Saladas)')).toBeInTheDocument();
    expect(within(lista).queryByLabelText('Torta de frango (Tortas)')).toBeNull();
  });

  it('"Marcar todos" marca e desmarca a lista inteira de uma vez', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', OUTRO_BUFFET);
    await entrar(u);
    const janela = await abrirAba(u, 'Produtos Festa salva');
    const todos = (await within(janela).findByLabelText('Marcar todos')) as HTMLInputElement;
    const caixas = () => within(within(janela).getByRole('list', { name: 'Produtos Festa salva' })).getAllByRole('checkbox') as HTMLInputElement[];
    await u.click(todos);
    expect(caixas().every((c) => c.checked)).toBe(true);
    expect(within(janela).getByRole('button', { name: 'Importar' })).toBeEnabled();
    expect(within(janela).getByRole('button', { name: 'Excluir' })).toBeEnabled();
    await u.click(todos);
    expect(caixas().some((c) => c.checked)).toBe(false);
    // com só parte marcada, a caixa fica no traço
    await u.click(caixas()[0]);
    expect(todos.indeterminate).toBe(true);
  });
});
