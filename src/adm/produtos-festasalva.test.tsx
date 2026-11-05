/**
 * "Produtos Festa salva" nas telas (pedido da dona de 05/11/2026): o botão em Produtos e em Receitas só quando o servidor
 * diz (o administrador de outro buffet; o Regra 3 não vê), a janela com as caixinhas e a marca "Já no seu cardápio",
 * "Importar" com os marcados que ainda não estão no buffet e "Excluir" com o aviso antes.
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

  it('sem o aviso do servidor (o Regra 3), o botão não aparece', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', {});
    await entrar(u);
    expect(await screen.findByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Produtos Festa salva' })).toBeNull();
  });

  it('em Receitas também há o botão', async () => {
    const u = userEvent.setup();
    montar('/adm/receitas', { produtosFestasalva: true });
    await entrar(u);
    expect(await screen.findByRole('button', { name: 'Produtos Festa salva' })).toBeInTheDocument();
  });

  it('a janela: marca "Já no seu cardápio", importa os marcados que faltam e exclui com o aviso antes', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', { produtosFestasalva: true });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Produtos Festa salva' }));
    const janela = await screen.findByRole('dialog');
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

  it('o produto com encomenda em aberto fica: a janela avisa', async () => {
    vi.stubGlobal('fetch', servidor(['torta']).fetch);
    const u = userEvent.setup();
    montar('/adm/produtos', { produtosFestasalva: true });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Produtos Festa salva' }));
    const janela = await screen.findByRole('dialog');
    await u.click(await within(janela).findByLabelText('Torta de frango (Tortas)'));
    expect(within(janela).queryByText(AVISO_DE_ENCOMENDAS_EM_ABERTO)).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await u.click(within(within(janela).getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    expect(await within(janela).findByText('Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.')).toBeInTheDocument();
    expect(within(janela).getByText('Já no seu cardápio')).toBeInTheDocument();
  });

  it('"Marcar todos" marca e desmarca a lista inteira de uma vez', async () => {
    const u = userEvent.setup();
    montar('/adm/produtos', { produtosFestasalva: true });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Produtos Festa salva' }));
    const janela = await screen.findByRole('dialog');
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
