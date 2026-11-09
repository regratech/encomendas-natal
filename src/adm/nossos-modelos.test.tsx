/**
 * "Nossos modelos" nas telas (desenho de 09/11/2026): o item do menu logo acima de Relatório, as abas Produtos, Receitas e
 * Eventos (Natal) com as caixinhas, "Já está no seu buffet", copiar (produtos com a receita pelas rotas de "Produtos
 * Festa salva"; receitas sozinhas), excluir o copiado com o aviso de sempre, e no Regra 3 só a marca do Natal.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';
import { AVISO_DE_EXCLUIR } from './produtos-festasalva';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** O servidor de mentira de `/api/nossos-modelos*` e das rotas de cópia dos produtos. */
function servidor(regra3 = false) {
  const pedidos: { endereco: string; corpo?: Record<string, unknown> }[] = [];
  const noBuffet = new Set(['torta', 'r-torta']);
  const foraDoNatal = new Set(['bolo']);
  const oferecidas = new Set(['r-torta']);
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown) => new Response(JSON.stringify(dados), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/produtos-festasalva/importar' || endereco === '/api/nossos-modelos/receitas/copiar') (corpo.ids as string[]).forEach((id) => noBuffet.add(id));
    if (endereco === '/api/produtos-festasalva/excluir') {
      (corpo.ids as string[]).forEach((id) => noBuffet.delete(id));
      return json({ excluidos: { mantidos: [] } });
    }
    if (endereco === '/api/nossos-modelos/receitas/oferecer') {
      if (corpo.oferecida) oferecidas.add(corpo.id);
      else oferecidas.delete(corpo.id);
      return json({ ok: true });
    }
    if (endereco === '/api/nossos-modelos/avisar') return json({ buffets: corpo.id === 'salada' ? 0 : 2 });
    if (endereco === '/api/nossos-modelos/natal') {
      if (corpo.natal) foraDoNatal.delete(corpo.id);
      else foraDoNatal.add(corpo.id);
      return json({ ok: true });
    }
    if (endereco === '/api/nossos-modelos') {
      const produto = (id: string, nome: string, categoria: string) => ({ id, nome, categoria, natal: !foraDoNatal.has(id), noBuffet: !regra3 && noBuffet.has(id) });
      return json({
        regra3,
        produtos: [produto('torta', 'Torta de frango', 'Tortas'), produto('salada', 'Salada de grãos', 'Saladas'), produto('bolo', 'Bolo de cenoura', 'Bolos')],
        receitas: [
          { id: 'r-torta', titulo: 'Massa de torta', categoria: 'Tortas', noBuffet: !regra3 && noBuffet.has('r-torta'), ...(regra3 && { oferecida: oferecidas.has('r-torta') }) },
          { id: 'r-salada', titulo: 'Molho da salada', categoria: 'Saladas', noBuffet: !regra3 && noBuffet.has('r-salada'), ...(regra3 && { oferecida: oferecidas.has('r-salada') }) },
        ],
      });
    }
    return json({ erro: 'Endereço não encontrado' });
  });
  return { fetch, pedidos };
}

const painel = () => within(screen.getByRole('tabpanel'));
const linhaDa = (nome: string) => painel().getByText(new RegExp(nome)).closest('li')!;

describe('Nossos modelos nas telas', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('o item do menu fica logo acima de Relatório', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    const menu = within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]);
    const links = menu.getAllByRole('link').map((l) => l.textContent);
    expect(links.slice(-3)).toEqual(['Nossos modelos', 'Relatório', 'Configurações']);
    expect(menu.getByRole('link', { name: 'Nossos modelos' })).toHaveAttribute('href', '/adm/nossos-modelos');
  });

  it('Produtos: "Já está no seu buffet", copia os marcados que faltam e exclui o copiado com o aviso', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Nossos modelos', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Produtos', 'Receitas', 'Eventos']);
    await painel().findByText(/Torta de frango/);
    expect(within(linhaDa('Torta de frango')).getByText('Já está no seu buffet')).toBeInTheDocument();
    expect(within(linhaDa('Salada de grãos')).queryByText('Já está no seu buffet')).toBeNull();
    const copiar = painel().getByRole('button', { name: 'Copiar para o meu buffet' });
    expect(copiar).toBeDisabled();

    await u.click(painel().getByLabelText('Marcar todos'));
    await u.click(copiar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada', 'bolo'] }));
    await waitFor(() => expect(within(linhaDa('Salada de grãos')).getByText('Já está no seu buffet')).toBeInTheDocument());

    await u.click(painel().getByLabelText('Torta de frango (Tortas)'));
    await u.click(painel().getByRole('button', { name: 'Excluir' }));
    expect(painel().getByText(AVISO_DE_EXCLUIR)).toBeInTheDocument();
    await u.click(within(painel().getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/excluir')?.corpo).toEqual({ ids: ['torta'] }));
    await waitFor(() => expect(within(linhaDa('Torta de frango')).queryByText('Já está no seu buffet')).toBeNull());
  });

  it('Receitas: copia só a receita', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    await painel().findByText(/Molho da salada/);
    expect(within(linhaDa('Massa de torta')).getByText('Já está no seu buffet')).toBeInTheDocument();
    expect(painel().queryByRole('button', { name: 'Excluir' })).toBeNull();
    await u.click(painel().getByLabelText('Molho da salada (Saladas)'));
    await u.click(painel().getByRole('button', { name: 'Copiar para o meu buffet' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/copiar')?.corpo).toEqual({ ids: ['r-salada'] }));
    expect(s.pedidos.some((p) => p.endereco === '/api/produtos-festasalva/importar')).toBe(false);
  });

  it('Eventos › Natal: "Pegar tudo do Natal" copia os do Natal que faltam; "Escolher itens" mostra só os do Natal', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Eventos' }));
    expect(await painel().findByRole('heading', { name: 'Natal' })).toBeInTheDocument();
    await u.click(painel().getByRole('button', { name: 'Escolher itens' }));
    expect(painel().getByText(/Salada de grãos/)).toBeInTheDocument();
    expect(painel().queryByText(/Bolo de cenoura/)).toBeNull();
    await u.click(painel().getByRole('button', { name: 'Pegar tudo do Natal' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada'] }));
    await waitFor(() => expect(painel().getByRole('button', { name: 'Pegar tudo do Natal' })).toBeDisabled());
  });

  it('no Regra 3: sem copiar; a marca do Natal de cada produto muda na hora', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: 'Copiar para o meu buffet' })).toBeNull();
    expect(screen.queryByText('Já está no seu buffet')).toBeNull();
    const bolo = painel().getByLabelText('Bolo de cenoura: Natal') as HTMLInputElement;
    expect(bolo.checked).toBe(false);
    expect((painel().getByLabelText('Torta de frango: Natal') as HTMLInputElement).checked).toBe(true);
    await u.click(bolo);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/natal')?.corpo).toEqual({ id: 'bolo', natal: true }));
    await waitFor(() => expect((painel().getByLabelText('Bolo de cenoura: Natal') as HTMLInputElement).checked).toBe(true));
    await u.click(screen.getByRole('tab', { name: 'Eventos' }));
    expect(painel().queryByRole('button', { name: 'Pegar tudo do Natal' })).toBeNull();
    expect(await painel().findByText(/Bolo de cenoura/)).toBeInTheDocument();
  });

  it('no Regra 3, Receitas: "Oferecer" em cada receita, que muda na hora (decisão da dona, 09/11/2026)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    const molho = (await painel().findByLabelText('Molho da salada: oferecer')) as HTMLInputElement;
    expect(molho.checked).toBe(false);
    expect((painel().getByLabelText('Massa de torta: oferecer') as HTMLInputElement).checked).toBe(true);
    expect(within(linhaDa('Molho da salada')).getByText('Oferecer')).toBeInTheDocument();
    expect(painel().queryByRole('button', { name: 'Copiar para o meu buffet' })).toBeNull();
    await u.click(molho);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/oferecer')?.corpo).toEqual({ id: 'r-salada', oferecida: true }));
    await waitFor(() => expect((painel().getByLabelText('Molho da salada: oferecer') as HTMLInputElement).checked).toBe(true));
  });

  it('no Regra 3: "Avisar os buffets" num produto e numa receita, com o recado opcional', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    const torta = within(linhaDa('Torta de frango'));
    await u.click(torta.getByRole('button', { name: 'Avisar os buffets' }));
    await u.type(torta.getByLabelText('Recado (opcional)'), 'Foto nova.');
    await u.click(torta.getByRole('button', { name: 'Enviar aviso' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/avisar')?.corpo).toEqual({ item: 'produto', id: 'torta', recado: 'Foto nova.' }));
    expect(await torta.findByText('Aviso enviado para 2 buffets.')).toBeInTheDocument();
    expect(torta.queryByLabelText('Recado (opcional)')).toBeNull();

    // nenhum buffet com a cópia
    const salada = within(linhaDa('Salada de grãos'));
    await u.click(salada.getByRole('button', { name: 'Avisar os buffets' }));
    await u.click(salada.getByRole('button', { name: 'Enviar aviso' }));
    expect(await salada.findByText('Nenhum buffet tem uma cópia deste item.')).toBeInTheDocument();
    // cancelar fecha sem enviar
    const bolo = within(linhaDa('Bolo de cenoura'));
    await u.click(bolo.getByRole('button', { name: 'Avisar os buffets' }));
    await u.click(bolo.getByRole('button', { name: 'Cancelar' }));
    expect(bolo.queryByLabelText('Recado (opcional)')).toBeNull();
    expect(s.pedidos.filter((p) => p.endereco === '/api/nossos-modelos/avisar')).toHaveLength(2);

    await u.click(screen.getByRole('tab', { name: 'Receitas' }));
    const massa = within((await painel().findByText(/Massa de torta/)).closest('li')!);
    await u.click(massa.getByRole('button', { name: 'Avisar os buffets' }));
    await u.click(massa.getByRole('button', { name: 'Enviar aviso' }));
    await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/nossos-modelos/avisar').at(-1)?.corpo).toEqual({ item: 'receita', id: 'r-torta', recado: '' }));
  });

  it('num buffet: sem "Avisar os buffets"', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: 'Avisar os buffets' })).toBeNull();
  });
});
