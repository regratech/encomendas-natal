/**
 * "Modelos festa salva" nas telas (desenho de 09/11/2026): o item do menu logo acima de Relatório, as abas Produtos, Receitas e
 * Eventos (Natal) com as caixinhas, "Já está na sua loja", copiar (produtos com a receita pelas rotas de "Produtos
 * Festa salva"; receitas sozinhas), excluir o copiado com o aviso de sempre, e no Regra 3 só a marca do Natal.
 */
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

/** A tela como a administradora da plataforma no Regra 3 (o servidor diz `outrosBuffets`). */
function comoDaPlataforma(rota: string) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  return renderizarApp(rota, { repositorios, acesso: { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), outrosBuffets: true }) } });
}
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
  const oferecidas = new Set(['r-torta']);
  // os eventos (11/11/2026): o Natal (sem o bolo) e a Páscoa, com datas e descrição
  let eventos: { id: string; nome: string; inicio?: string; fim?: string; descricao?: string; produtos: string[] }[] = [
    { id: 'natal', nome: 'Natal', produtos: ['torta', 'salada'] },
    { id: 'pascoa', nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos e colombas', produtos: ['bolo'] },
  ];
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
      for (const id of (corpo.ids as string[] | undefined) ?? [corpo.id as string]) {
        if (corpo.oferecida) oferecidas.add(id);
        else oferecidas.delete(id);
      }
      return json({ ok: true });
    }
    if (endereco === '/api/nossos-modelos/avisar') return json({ buffets: corpo.id === 'salada' ? 0 : 2 });
    // a janela "Compartilhar" (central de avisos): os buffets ativos; com o item, os que têm a cópia
    if (endereco.startsWith('/api/plataforma/destinatarios')) {
      const comItem = endereco.includes('id=torta');
      // lida de novo, a lista muda (um buffet novo ficou ativo)
      const vezes = pedidos.filter((p) => p.endereco === endereco).length;
      const buffets = [{ id: 'b1', nome: 'Buffet Um', ...(endereco.includes('item=') && { temCopia: comItem }) }, { id: 'b2', nome: 'Buffet Dois', ...(endereco.includes('item=') && { temCopia: false }) }];
      return json({ buffets: vezes > 1 ? [...buffets, { id: 'b3', nome: 'Buffet Três', ...(endereco.includes('item=') && { temCopia: false }) }] : buffets });
    }
    if (endereco === '/api/plataforma/compartilhar') return json({ aviso: { id: 'a1' }, buffets: corpo.para === 'todos' ? 2 : corpo.para.length });
    if (endereco === '/api/nossos-modelos/eventos') {
      const novo = { id: 'novo', ...corpo, produtos: [] };
      eventos = [...eventos, novo];
      return json({ evento: novo });
    }
    const doEvento = /^\/api\/nossos-modelos\/eventos\/([^/]+)(?:\/(excluir|itens))?$/.exec(endereco);
    if (doEvento) {
      const [, id, acao] = doEvento;
      if (acao === 'excluir') eventos = eventos.filter((e) => e.id !== id);
      else if (acao === 'itens')
        eventos = eventos.map((e) =>
          e.id !== id ? e : { ...e, produtos: corpo.dentro ? [...e.produtos, ...(corpo.ids as string[])] : e.produtos.filter((p) => !(corpo.ids as string[]).includes(p)) },
        );
      else eventos = eventos.map((e) => (e.id === id ? { id, ...corpo, produtos: e.produtos } : e));
      return json({ ok: true });
    }
    if (endereco === '/api/nossos-modelos') {
      const produto = (id: string, nome: string, categoria: string) => ({ id, nome, categoria, natal: id !== 'bolo', noBuffet: !regra3 && noBuffet.has(id) });
      return json({
        regra3,
        produtos: [produto('torta', 'Torta de frango', 'Tortas'), produto('salada', 'Salada de grãos', 'Saladas'), produto('bolo', 'Bolo de cenoura', 'Bolos')],
        receitas: [
          { id: 'r-torta', titulo: 'Massa de torta', categoria: 'Tortas', noBuffet: !regra3 && noBuffet.has('r-torta'), ...(regra3 && { oferecida: oferecidas.has('r-torta') }) },
          { id: 'r-salada', titulo: 'Molho da salada', categoria: 'Saladas', noBuffet: !regra3 && noBuffet.has('r-salada'), ...(regra3 && { oferecida: oferecidas.has('r-salada') }) },
        ],
        eventos,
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

  it('o item do menu é o 1º de Cardápio (pedido da dona de 11/11/2026)', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    const menu = within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]);
    await u.click(menu.getByRole('button', { name: 'Cardápio' }));
    const links = menu.getAllByRole('link').map((l) => l.textContent);
    expect(links.slice(links.indexOf('Modelos festa salva'), links.indexOf('Modelos festa salva') + 5)).toEqual(['Modelos festa salva', 'Produtos', 'Receitas', 'Embalagens', 'Relatório']);
    expect(menu.getByRole('link', { name: 'Modelos festa salva' })).toHaveAttribute('href', '/adm/nossos-modelos');
  });

  it('Produtos: "Já está na sua loja", copia os marcados que faltam e exclui o copiado com o aviso', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Modelos festa salva', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Produtos', 'Receitas', 'Eventos']);
    await painel().findByText(/Torta de frango/);
    expect(within(linhaDa('Torta de frango')).getByText('Já está na sua loja')).toBeInTheDocument();
    expect(within(linhaDa('Salada de grãos')).queryByText('Já está na sua loja')).toBeNull();
    const copiar = painel().getByRole('button', { name: 'Copiar para a minha loja' });
    expect(copiar).toBeDisabled();

    await u.click(painel().getByLabelText('Marcar todos'));
    await u.click(copiar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada', 'bolo'] }));
    await waitFor(() => expect(within(linhaDa('Salada de grãos')).getByText('Já está na sua loja')).toBeInTheDocument());

    await u.click(painel().getByLabelText('Torta de frango (Tortas)'));
    await u.click(painel().getByRole('button', { name: 'Excluir' }));
    expect(painel().getByText(AVISO_DE_EXCLUIR)).toBeInTheDocument();
    await u.click(within(painel().getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/excluir')?.corpo).toEqual({ ids: ['torta'] }));
    await waitFor(() => expect(within(linhaDa('Torta de frango')).queryByText('Já está na sua loja')).toBeNull());
  });

  it('Produtos: por categoria, com a busca e as pílulas; "Marcar todos" marca só os que estão à vista', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    const tortas = await painel().findByRole('region', { name: 'Tortas' });
    expect(within(tortas).getByText('Torta de frango')).toBeInTheDocument();
    expect(within(painel().getByRole('region', { name: 'Saladas' })).getByText('Salada de grãos')).toBeInTheDocument();
    await u.type(painel().getByLabelText('Buscar produto'), 'salada');
    expect(painel().queryByText(/Torta de frango/)).toBeNull();
    expect(painel().queryByText(/Bolo de cenoura/)).toBeNull();
    await u.click(painel().getByLabelText('Marcar todos'));
    expect(painel().getByText('1 selecionado')).toBeInTheDocument();
    await u.click(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada'] }));
    await u.clear(painel().getByLabelText('Buscar produto'));
    await u.click(within(painel().getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: 'Bolos' }));
    expect(painel().getByText(/Bolo de cenoura/)).toBeInTheDocument();
    expect(painel().queryByText(/Torta de frango/)).toBeNull();
  });

  it('Receitas: a busca pelo nome', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    await painel().findByText(/Molho da salada/);
    await u.type(painel().getByLabelText('Buscar receita'), 'massa');
    expect(painel().queryByText(/Molho da salada/)).toBeNull();
    expect(painel().getByText(/Massa de torta/)).toBeInTheDocument();
  });

  it('Eventos: um cartão por evento, com quantos itens tem, as datas e a descrição', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Eventos' }));
    const natal = await painel().findByRole('region', { name: 'Natal' });
    expect(within(natal).getByText('2')).toBeInTheDocument();
    const pascoa = painel().getByRole('region', { name: 'Páscoa' });
    expect(within(pascoa).getByText('1')).toBeInTheDocument();
    expect(within(pascoa).getByText('De 20/03/2027 a 28/03/2027')).toBeInTheDocument();
    expect(within(pascoa).getByText('Ovos e colombas')).toBeInTheDocument();
    // a loja não cria nem muda eventos
    expect(painel().queryByRole('button', { name: 'Novo evento' })).toBeNull();
    expect(painel().queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('Receitas: copia só a receita', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    await painel().findByText(/Molho da salada/);
    expect(within(linhaDa('Massa de torta')).getByText('Já está na sua loja')).toBeInTheDocument();
    expect(painel().queryByRole('button', { name: 'Excluir' })).toBeNull();
    await u.click(painel().getByLabelText('Molho da salada (Saladas)'));
    await u.click(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/copiar')?.corpo).toEqual({ ids: ['r-salada'] }));
    expect(s.pedidos.some((p) => p.endereco === '/api/produtos-festasalva/importar')).toBe(false);
  });

  it('Eventos: "Adicionar todos à minha loja" copia os do evento que faltam; "Escolher itens" mostra só os do evento', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Eventos' }));
    const natal = within(await painel().findByRole('region', { name: 'Natal' }));
    await u.click(natal.getByRole('button', { name: 'Escolher itens' }));
    expect(natal.getByText(/Salada de grãos/)).toBeInTheDocument();
    expect(natal.queryByText(/Bolo de cenoura/)).toBeNull();
    await u.click(natal.getByRole('button', { name: 'Adicionar todos à minha loja' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada'] }));
    await waitFor(() => expect(natal.getByRole('button', { name: 'Adicionar todos à minha loja' })).toBeDisabled());
    // o outro evento, com o seu item
    const pascoa = within(painel().getByRole('region', { name: 'Páscoa' }));
    await u.click(pascoa.getByRole('button', { name: 'Adicionar todos à minha loja' }));
    await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/produtos-festasalva/importar').at(-1)?.corpo).toEqual({ ids: ['bolo'] }));
  });

  it('no Regra 3: sem copiar e sem a marca do Natal em Produtos (o Natal é um evento)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
    expect(screen.queryByText('Já está na sua loja')).toBeNull();
    expect(painel().queryByLabelText('Bolo de cenoura: Natal')).toBeNull();
  });

  it('na Loja de Testes (11/11/2026): a lista como as lojas veem, só para ver; a gestão fica na Administração geral', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: /Avisar as lojas/ })).toBeNull();
    await u.click(screen.getByRole('tab', { name: 'Receitas' }));
    await painel().findByPlaceholderText('Buscar receita');
    expect(painel().queryByLabelText('Molho da salada: oferecer')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Oferecer todas' })).toBeNull();
    await u.click(screen.getByRole('tab', { name: 'Eventos' }));
    expect(screen.queryByRole('button', { name: 'Novo evento' })).toBeNull();
    expect(screen.queryByText(/Os modelos são os produtos e receitas da Loja Regra 3/)).toBeNull();
  });

  it('na Administração geral › Modelos: a gestão, sem o texto de como os modelos funcionam por dentro (pedido da dona de 14/11/2026)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos?aba=receitas');
    await entrar(u);
    expect(await painel().findByLabelText('Molho da salada: oferecer')).toBeInTheDocument();
    expect(screen.queryByText(/Os modelos são os produtos e receitas/)).toBeNull();
    expect(screen.queryByText(/As lojas veem essa lista na hora/)).toBeNull();
  });

  it('no Regra 3, Eventos: criar um evento (o nome é obrigatório; datas e descrição opcionais)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos?aba=eventos');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: 'Novo evento' }));
    const form = within(painel().getByRole('form', { name: 'Novo evento' }));
    expect(form.getByRole('button', { name: 'Criar evento' })).toBeDisabled();
    await u.type(form.getByLabelText('Nome do evento'), 'Dia das mães');
    await u.type(form.getByLabelText('Início (opcional)'), '2027-05-01');
    await u.type(form.getByLabelText('Fim (opcional)'), '2027-05-09');
    await u.type(form.getByLabelText('Descrição curta (opcional)'), 'Cestas e bolos');
    // o ícone (11/11/2026): 16 para escolher, o calendário já escolhido
    const icones = within(form.getByRole('radiogroup', { name: 'Ícone' }));
    expect(icones.getAllByRole('radio')).toHaveLength(16);
    expect(icones.getByRole('radio', { name: 'Calendário' })).toHaveAttribute('aria-checked', 'true');
    await u.click(icones.getByRole('radio', { name: 'Coração' }));
    expect(icones.getByRole('radio', { name: 'Coração' })).toHaveAttribute('aria-checked', 'true');
    await u.click(form.getByRole('button', { name: 'Criar evento' }));
    await waitFor(() =>
      expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/eventos')?.corpo).toEqual({ nome: 'Dia das mães', inicio: '2027-05-01', fim: '2027-05-09', descricao: 'Cestas e bolos', icone: 'coracao' }),
    );
    const cartao = await painel().findByRole('region', { name: 'Dia das mães' });
    // o ícone escolhido no cartão; os eventos sem ícone mostram o calendário
    expect(cartao.querySelector('[data-icone-do-evento="coracao"]')).not.toBeNull();
    expect(painel().getByRole('region', { name: 'Páscoa' }).querySelector('[data-icone-do-evento="calendario"]')).not.toBeNull();
    expect(painel().queryByRole('form', { name: 'Novo evento' })).toBeNull();
  });

  it('no Regra 3, Eventos: só com o nome também cria (as datas não são obrigatórias)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos?aba=eventos');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: 'Novo evento' }));
    const form = within(painel().getByRole('form', { name: 'Novo evento' }));
    expect(form.getByLabelText('Início (opcional)')).not.toBeRequired();
    expect(form.getByLabelText('Fim (opcional)')).not.toBeRequired();
    await u.type(form.getByLabelText('Nome do evento'), 'Aniversário');
    await u.click(form.getByRole('button', { name: 'Criar evento' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/eventos')?.corpo).toEqual({ nome: 'Aniversário', inicio: '', fim: '', descricao: '', icone: 'calendario' }));
  });

  it('no Regra 3, Eventos: editar, pôr e tirar itens (muda na hora) e excluir com o aviso', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos?aba=eventos');
    await entrar(u);
    const pascoa = within(await painel().findByRole('region', { name: 'Páscoa' }));
    await u.click(pascoa.getByRole('button', { name: 'Editar' }));
    const form = within(pascoa.getByRole('form', { name: 'Editar evento' }));
    expect(form.getByLabelText('Nome do evento')).toHaveValue('Páscoa');
    await u.clear(form.getByLabelText('Descrição curta (opcional)'));
    await u.type(form.getByLabelText('Descrição curta (opcional)'), 'Ovos de chocolate');
    await u.click(within(form.getByRole('radiogroup', { name: 'Ícone' })).getByRole('radio', { name: 'Coelho' }));
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/eventos/pascoa')?.corpo).toEqual({ nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos de chocolate', icone: 'coelho' }),
    );
    expect(await pascoa.findByText('Ovos de chocolate')).toBeInTheDocument();

    // os itens: todos os produtos, com a marca dos que estão no evento
    await u.click(pascoa.getByRole('button', { name: 'Escolher itens' }));
    const bolo = (await pascoa.findByLabelText('Bolo de cenoura: no evento')) as HTMLInputElement;
    expect(bolo.checked).toBe(true);
    await u.click(pascoa.getByLabelText('Torta de frango: no evento'));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/eventos/pascoa/itens')?.corpo).toEqual({ ids: ['torta'], dentro: true }));
    await waitFor(() => expect(within(pascoa.getByRole('heading', { name: /Páscoa/ }).closest('div')!).getByText('2')).toBeInTheDocument());
    await u.click(bolo);
    await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/nossos-modelos/eventos/pascoa/itens').at(-1)?.corpo).toEqual({ ids: ['bolo'], dentro: false }));

    await u.click(pascoa.getByRole('button', { name: 'Excluir' }));
    const aviso = within(pascoa.getByRole('alertdialog'));
    expect(aviso.getByText('Excluir o evento "Páscoa"? As lojas que já copiaram os itens continuam com eles.')).toBeInTheDocument();
    await u.click(aviso.getByRole('button', { name: 'Excluir evento' }));
    await waitFor(() => expect(s.pedidos.some((p) => p.endereco === '/api/nossos-modelos/eventos/pascoa/excluir')).toBe(true));
    await waitFor(() => expect(painel().queryByRole('region', { name: 'Páscoa' })).toBeNull());
  });

  it('no Regra 3: a busca e os produtos por categoria', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    const bolos = await painel().findByRole('region', { name: 'Bolos' });
    expect(within(bolos).getByText(/Bolo de cenoura/)).toBeInTheDocument();
    await u.type(painel().getByLabelText('Buscar produto'), 'torta');
    expect(painel().queryByText(/Bolo de cenoura/)).toBeNull();
    expect(painel().getByText(/Torta de frango/)).toBeInTheDocument();
  });

  it('no Regra 3, Receitas: "Oferecer" em cada receita, que muda na hora (decisão da dona, 09/11/2026)', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    const molho = (await painel().findByLabelText('Molho da salada: oferecer')) as HTMLInputElement;
    expect(molho.checked).toBe(false);
    expect((painel().getByLabelText('Massa de torta: oferecer') as HTMLInputElement).checked).toBe(true);
    expect(within(linhaDa('Molho da salada')).getByText('Oferecer')).toBeInTheDocument();
    expect(painel().queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
    await u.click(molho);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/oferecer')?.corpo).toEqual({ id: 'r-salada', oferecida: true }));
    await waitFor(() => expect((painel().getByLabelText('Molho da salada: oferecer') as HTMLInputElement).checked).toBe(true));
  });

  it('no Regra 3, Receitas: "Oferecer todas" e "Tirar todas" (proposta 10e), nas receitas à vista', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos');
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Receitas' }));
    await painel().findByLabelText('Molho da salada: oferecer');
    await u.click(painel().getByRole('button', { name: 'Oferecer todas' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.corpo?.ids)?.corpo).toEqual({ ids: ['r-salada'], oferecida: true }));
    await waitFor(() => expect((painel().getByLabelText('Molho da salada: oferecer') as HTMLInputElement).checked).toBe(true));
    expect(painel().getByRole('button', { name: 'Oferecer todas' })).toBeDisabled();
    // com a busca, só as que estão à vista
    await u.type(painel().getByLabelText('Buscar receita'), 'massa');
    await u.click(painel().getByRole('button', { name: 'Tirar todas' }));
    await waitFor(() => expect(s.pedidos.filter((p) => p.corpo?.ids).at(-1)?.corpo).toEqual({ ids: ['r-torta'], oferecida: false }));
  });

  it('no Regra 3, o ADM que não é da plataforma: sem "Avisar as lojas"', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: 'Avisar as lojas' })).toBeNull();
  });

  it('no Regra 3 (a administradora da plataforma): "Avisar as lojas" abre a janela "Compartilhar" com os buffets que têm a cópia marcados e o texto já escrito', async () => {
    s = servidor(true);
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    comoDaPlataforma('/adm/geral/modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    const torta = within(linhaDa('Torta de frango'));
    await u.click(torta.getByRole('button', { name: 'Avisar as lojas' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('radio', { name: 'Escolher lojas' })).toBeChecked();
    expect(await janela.findByRole('checkbox', { name: 'Buffet Um' })).toBeChecked();
    expect(janela.getByRole('checkbox', { name: 'Buffet Dois' })).not.toBeChecked();
    expect(janela.getByLabelText('Título')).toHaveValue('Produto atualizado no Festa salva: Torta de frango');
    expect(janela.getByLabelText('Texto')).toHaveValue('Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.');
    // a escolha da administradora fica, mesmo quando a lista dos buffets é lida de novo
    await u.click(janela.getByRole('checkbox', { name: 'Buffet Dois' }));
    const pedidosDaLista = () => s.pedidos.filter((p) => p.endereco.startsWith('/api/plataforma/destinatarios')).length;
    const antes = pedidosDaLista();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(pedidosDaLista()).toBeGreaterThan(antes));
    expect(await janela.findByRole('checkbox', { name: 'Buffet Três' })).toBeInTheDocument();
    expect(janela.getByRole('checkbox', { name: 'Buffet Dois' })).toBeChecked();
    await u.click(janela.getByRole('checkbox', { name: 'Buffet Dois' }));
    act(() => focusManager.setFocused(undefined));
    await u.type(janela.getByLabelText('Texto'), ' Foto nova.');
    await u.click(janela.getByRole('button', { name: 'Compartilhar' }));
    await waitFor(() =>
      expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/compartilhar')?.corpo).toEqual({
        origem: { tipo: 'modelo', item: 'produto', id: 'torta' },
        para: ['b1'],
        titulo: 'Produto atualizado no Festa salva: Torta de frango',
        texto: 'Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua. Foto nova.',
      }),
    );
    expect(await torta.findByText('Aviso enviado para 1 loja.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();

    // nenhum buffet com a cópia: nada marcado, "Compartilhar" só depois de escolher; cancelar fecha sem enviar
    const salada = within(linhaDa('Salada de grãos'));
    await u.click(salada.getByRole('button', { name: 'Avisar as lojas' }));
    const outra = within(await screen.findByRole('dialog'));
    expect(await outra.findByRole('checkbox', { name: 'Buffet Um' })).not.toBeChecked();
    expect(outra.getByRole('button', { name: 'Compartilhar' })).toBeDisabled();
    await u.click(outra.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(s.pedidos.filter((p) => p.endereco === '/api/plataforma/compartilhar')).toHaveLength(1);

    await u.click(screen.getByRole('tab', { name: 'Receitas' }));
    const massa = within((await painel().findByText(/Massa de torta/)).closest('li')!);
    await u.click(massa.getByRole('button', { name: 'Avisar as lojas' }));
    const daReceita = within(await screen.findByRole('dialog'));
    expect(daReceita.getByLabelText('Título')).toHaveValue('Receita atualizada no Festa salva: Massa de torta');
    await u.click(await daReceita.findByRole('radio', { name: 'Todas as lojas' }));
    await u.click(daReceita.getByRole('button', { name: 'Compartilhar' }));
    await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/plataforma/compartilhar').at(-1)?.corpo).toMatchObject({ origem: { tipo: 'modelo', item: 'receita', id: 'r-torta' }, para: 'todos' }));
  });

  it('"?aba=receitas" abre direto na aba Receitas (o "Ver em Nossos modelos" da caixa)', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos?aba=receitas');
    await entrar(u);
    expect(await screen.findByRole('tab', { name: 'Receitas' })).toHaveAttribute('aria-selected', 'true');
  });

  it('num buffet: sem "Avisar as lojas"', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await painel().findByText(/Torta de frango/);
    expect(screen.queryByRole('button', { name: 'Avisar as lojas' })).toBeNull();
  });
});
