/**
 * Vários buffets, F4: as lojas nas telas, desde 11/11/2026 em Administração geral › Lojas (`/adm/geral/lojas`; o
 * endereço antigo `/adm/outros-buffets` leva para lá). Só a administradora da plataforma (o servidor diz, na resposta
 * da sessão; aqui, o acesso local com a resposta trocada); o menu da loja não tem mais "Outras lojas"; dentro de outro
 * buffet, o indicador (a moldura) e "Voltar à administração geral"; a página lista (sem o Regra 3), procura, cria (com o
 * endereço conferido enquanto digita) e pede o nome digitado para suspender.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { comAbaNoEndereco, marcarDentroDeOutroBuffet } from '@/autenticacao/aba';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { MENU_DO_ADM } from './menu-lateral';
import { textoDoPrazo } from './outros-buffets';

type Usuario = ReturnType<typeof userEvent.setup>;
const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]);

/** O app com o acesso local, mas com o que o servidor diria da plataforma. */
function montar(rota: string, plataforma: Partial<EstadoDaSessao>) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  const acesso = { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...plataforma }) };
  return renderizarApp(rota, { repositorios, acesso });
}
async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** O servidor de mentira da plataforma (`/api/plataforma/*`). */
function servidorDaPlataforma() {
  const pedidos: { endereco: string; metodo: string; corpo?: unknown }[] = [];
  const buffets = [
    { id: 'r3', nome: 'Regra 3', situacao: 'ativo', subdominios: ['regra3'], protegido: true },
    { id: 'b1', nome: 'Buffet Bela', situacao: 'ativo', subdominios: ['bela'] },
    { id: 'b2', nome: 'Casa Doce', situacao: 'em exclusao', subdominios: ['casa-doce'], apagarEm: '2026-11-27T17:00:00.000Z' },
  ];
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, metodo: opcoes.method ?? 'GET', corpo });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/plataforma/buffets' && !corpo) return json({ buffets, dominio: null });
    if (endereco.startsWith('/api/plataforma/subdominio')) {
      const nome = new URL(endereco, 'http://x').searchParams.get('nome');
      return json(nome === 'bela' ? { nome, disponivel: false, erro: 'Este endereço já está em uso.' } : { nome, disponivel: true });
    }
    if (endereco === '/api/plataforma/buffets' && corpo) return json({ buffet: { id: 'b3', nome: corpo.nome, situacao: 'ativo', subdominios: [corpo.subdominio] } });
    if (endereco.endsWith('/excluir')) return json({ buffet: { ...buffets[1], situacao: 'em exclusao' } });
    if (endereco.endsWith('/apagar-definitivamente')) return json({ apagado: true });
    if (endereco.endsWith('/suspender')) return json({ buffet: { ...buffets[1], situacao: 'suspenso' } });
    if (endereco.endsWith('/entrar')) return json({ buffet: { id: buffets[1].id, nome: buffets[1].nome }, endereco: '/bela/adm/pedidos' });
    if (endereco === '/api/plataforma/sair') return json({ saiu: true, voltar: '/regra3/adm/geral/lojas' });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos, buffets };
}

describe('"Outras lojas" nas telas', () => {
  let servidor: ReturnType<typeof servidorDaPlataforma>;
  const assign = vi.fn();
  const replace = vi.fn();
  const abrir = vi.fn();
  beforeEach(() => {
    servidor = servidorDaPlataforma();
    vi.stubGlobal('fetch', servidor.fetch);
    vi.stubGlobal('location', { ...window.location, assign, replace, pathname: '/adm/pedidos' });
    vi.stubGlobal('open', abrir);
    marcarDentroDeOutroBuffet(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    assign.mockReset();
    replace.mockReset();
    abrir.mockReset();
    marcarDentroDeOutroBuffet(false);
  });

  it('"Outras lojas" saiu do menu da loja (11/11/2026), também para a administradora da plataforma', async () => {
    expect(MENU_DO_ADM.map((g) => g.nome)).not.toContain('Outras lojas');
    const u = userEvent.setup();
    montar('/adm/pedidos', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(menu().queryByRole('link', { name: 'Outras lojas' })).toBeNull();
    expect(menu().getAllByRole('link').map((l) => l.textContent).at(-1)).toBe('Configurações');
  });

  it('a página só abre para quem o servidor diz: os outros vão para o ADM da loja', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', {});
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    // nada pedido à plataforma (só a leitura da caixa do buffet pelo sino, 09/11/2026: um GET de /api/caixa-de-entrada)
    expect(servidor.pedidos.filter((p) => !(p.endereco === '/api/caixa-de-entrada' && p.metodo === 'GET'))).toEqual([]);
  });

  it('a lista: endereço sem domínio, situação, busca, sem ações no Regra 3; suspender pede o nome digitado', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Lojas' });
    const itens = within(lista).getAllByRole('listitem');
    // o Regra 3 não está na lista (decisão da dona de 11/11/2026): ele é a Loja de Testes, no Início
    expect(itens.map((i) => within(i).getByRole('heading').textContent)).toEqual(['Buffet Bela']);
    // o lápis (28/10/2026): nos buffets que se editam
    expect(itens[0].querySelector('[data-icone="editar"]')).not.toBeNull();
    expect(within(itens[0]).getByRole('link', { name: 'Buffet Bela' })).toHaveAttribute('href', '/adm/geral/lojas/b1');
    // sem domínio, o endereço é o da loja com a barra, num link que abre em outra aba (pedido da dona de 03/11/2026)
    const endereco = within(itens[0]).getByRole('link', { name: `${window.location.origin}/bela` });
    // o link abre a vitrine com a conta do Regra 3 dentro (09/11/2026), numa aba NOVA (12/11/2026): a página que entra
    // na loja lá
    expect(endereco).toHaveAttribute('href', '/adm/geral/lojas/b1/vitrine');
    expect(endereco).toHaveAttribute('target', '_blank');
    expect(within(itens[0]).queryByText(/depois que o domínio/)).toBeNull();

    await u.type(screen.getByLabelText('Buscar loja'), 'bela');
    expect(within(screen.getByRole('list', { name: 'Lojas' })).getAllByRole('listitem')).toHaveLength(1);
    await u.clear(screen.getByLabelText('Buscar loja'));

    await u.click(within(within(screen.getByRole('list', { name: 'Lojas' })).getAllByRole('listitem')[0]).getByRole('button', { name: 'Suspender' }));
    const janela = await screen.findByRole('dialog');
    const botao = within(janela).getByRole('button', { name: 'Suspender' });
    expect(botao).toBeDisabled();
    await u.type(within(janela).getByLabelText('Digite o nome da loja para confirmar'), 'Buffet Bela');
    expect(botao).toBeEnabled();
    await u.click(botao);
    await waitFor(() => expect(servidor.pedidos.some((p) => p.endereco === '/api/plataforma/buffets/b1/suspender')).toBe(true));
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/suspender'))?.corpo).toEqual({ confirmacao: 'Buffet Bela' });

    // "Entrar na loja" (12/11/2026): abre uma aba NOVA na página que entra na loja lá (a entrada é só da aba); esta aba
    // não entra em nada
    await u.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'Entrar na loja' }));
    expect(abrir).toHaveBeenCalledWith('/adm/geral/lojas/b1/entrar', '_blank', 'noopener');
    // dois cliques no cartão: o mesmo
    abrir.mockClear();
    await u.dblClick(within(screen.getAllByRole('listitem')[0]).getByText(/^Ativ|^Suspens/));
    expect(abrir).toHaveBeenCalledWith('/adm/geral/lojas/b1/entrar', '_blank', 'noopener');
    expect(servidor.pedidos.map((p) => p.endereco)).not.toContain('/api/plataforma/buffets/b1/entrar');
    expect(assign).not.toHaveBeenCalled();
  });

  it('a aba nova de "Entrar na loja" (12/11/2026): entra na loja nesta aba e abre o ADM dela no endereço que o servidor diz', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas/b1/entrar', { outrosBuffets: true });
    await entrar(u);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/bela/adm/pedidos'));
    expect(servidor.pedidos.map((p) => p.endereco)).toContain('/api/plataforma/buffets/b1/entrar');
  });

  it('a aba nova do endereço da loja: entra na loja nesta aba e abre a vitrine dela', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas/b1/vitrine', { outrosBuffets: true });
    await entrar(u);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/bela'));
    expect(servidor.pedidos.map((p) => p.endereco)).toContain('/api/plataforma/buffets/b1/entrar');
  });

  it('textoDoPrazo: hora cheia sem minutos, senão com os minutos, no horário de Brasília', () => {
    expect(textoDoPrazo('2026-11-08T17:00:00.000Z')).toBe('Apaga em 08/11/2026, às 14h');
    expect(textoDoPrazo('2026-11-08T17:30:00.000Z')).toBe('Apaga em 08/11/2026, às 14h30');
    expect(textoDoPrazo('2026-11-08T12:05:00.000Z')).toBe('Apaga em 08/11/2026, às 9h05');
  });

  it('duas abas: Buffets com os ativos e suspensos, Excluídos com os em exclusão', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('tab', { name: 'Lojas' })).toHaveAttribute('aria-selected', 'true');
    const lista = screen.getByRole('list', { name: 'Lojas' });
    expect(within(lista).getAllByRole('listitem').map((i) => within(i).getByRole('heading').textContent)).toEqual(['Buffet Bela']);
    await u.click(screen.getByRole('tab', { name: 'Excluídos' }));
    const itens = within(screen.getByRole('list', { name: 'Lojas' })).getAllByRole('listitem');
    expect(itens).toHaveLength(1);
    expect(within(itens[0]).getByRole('heading')).toHaveTextContent('Casa Doce');
    expect(within(itens[0]).getByText('Apaga em 27/11/2026, às 14h')).toBeInTheDocument();
    expect(within(itens[0]).getByRole('button', { name: 'Desfazer exclusão' })).toBeInTheDocument();
    expect(within(itens[0]).getByRole('button', { name: 'Apagar definitivamente' })).toBeInTheDocument();
  });

  it('Excluir: o texto novo da janela', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('list', { name: 'Lojas' });
    await u.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'Excluir' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('A loja vai para os Excluídos e será apagada definitivamente após 3 dias. Até lá, é possível desfazer.')).toBeInTheDocument();
  });

  it('Apagar definitivamente pede o nome e manda a confirmação', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Excluídos' }));
    await u.click(within(screen.getByRole('listitem')).getByRole('button', { name: 'Apagar definitivamente' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Apagar a loja Casa Doce de vez?')).toBeInTheDocument();
    expect(within(janela).getByText('Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta.')).toBeInTheDocument();
    const botao = within(janela).getByRole('button', { name: 'Apagar definitivamente' });
    expect(botao).toBeDisabled();
    await u.type(within(janela).getByLabelText('Digite o nome da loja para confirmar'), 'Casa Doce');
    expect(botao).toBeEnabled();
    const listagens = () => servidor.pedidos.filter((p) => p.endereco === '/api/plataforma/buffets' && !p.corpo).length;
    const antes = listagens();
    await u.click(botao);
    await waitFor(() => expect(servidor.pedidos.some((p) => p.endereco === '/api/plataforma/buffets/b2/apagar-definitivamente')).toBe(true));
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/apagar-definitivamente'))?.corpo).toEqual({ confirmacao: 'Casa Doce' });
    await waitFor(() => expect(listagens()).toBeGreaterThan(antes));
  });

  it('Excluídos vazio: Nenhuma loja excluída.', async () => {
    const u = userEvent.setup();
    servidor.buffets.splice(2, 1);
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Excluídos' }));
    expect(await screen.findByText('Nenhuma loja excluída.')).toBeInTheDocument();
  });

  it('novo buffet: o endereço com a barra sai do nome (sem campo de subdomínio), conferido no servidor; a senha temporária; sem escolha de produtos (nasce vazio, 05/11/2026)', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Nova loja' }));
    expect(screen.queryByLabelText(/subdomínio/i)).toBeNull();
    await u.type(screen.getByLabelText('Nome da loja'), 'Bela');
    expect(await screen.findByText('Este endereço já está em uso.')).toBeInTheDocument();
    await u.clear(screen.getByLabelText('Nome da loja'));
    await u.type(screen.getByLabelText('Nome da loja'), 'Buffet Novo');
    expect(await screen.findByText(`${window.location.origin}/buffet-novo (disponível)`)).toBeInTheDocument();
    await u.type(screen.getByLabelText('Nome do administrador'), 'Ana');
    await u.type(screen.getByLabelText('E-mail do administrador'), 'ana@novo.com');
    await u.type(screen.getByLabelText('Senha temporária'), 'temporaria1');
    expect(screen.getByText(/Passe esta senha ao administrador da loja/)).toBeInTheDocument();
    expect(screen.queryByText('Copiar produtos do Regra 3')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Criar loja' }));
    expect(await screen.findByText('Loja Buffet Novo criada. Passe ao administrador o e-mail ana@novo.com e a senha temporária.')).toBeInTheDocument();
    expect(servidor.pedidos.find((p) => p.endereco === '/api/plataforma/buffets' && p.corpo)?.corpo).toEqual({
      nome: 'Buffet Novo',
      subdominio: 'buffet-novo',
      administrador: { nome: 'Ana', email: 'ana@novo.com', senha: 'temporaria1' },
    });
  });


  it('dentro de outro buffet: a moldura com o nome, sem o item do menu, e "Voltar à administração geral"', async () => {
    const u = userEvent.setup();
    montar('/adm/pedidos', { dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' } });
    await entrar(u);
    const aviso = await within(screen.getByRole('banner')).findByRole('status');
    expect(aviso).toHaveTextContent('Você está na loja Buffet Bela');
    // a cor da Administração geral (11/11/2026), no selo do topo e na moldura em volta da tela
    expect(aviso.innerHTML).toMatch(/bg-geral/);
    // o fundo amarelo claro é só da loja Regra 3 (12/11/2026): as outras lojas ficam como estavam
    expect(aviso).not.toHaveClass('bg-geral-regra3');
    expect(document.querySelector('[data-moldura-da-plataforma]')).not.toBeNull();
    expect(menu().queryByRole('link', { name: 'Outras lojas' })).toBeNull();
    // as fotos e os logos desta aba levam a vaga dela (o servidor confere)
    expect(comAbaNoEndereco('/api/midia/f1')).toMatch(/^\/api\/midia\/f1\?aba=/);
    await u.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Voltar à administração geral' }));
    // a volta vai para onde o servidor diz (pelo endereço com barra, a Administração geral do Regra 3)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/regra3/adm/geral/lojas'));
    expect(servidor.pedidos.map((p) => p.endereco)).toContain('/api/plataforma/sair');
    expect(comAbaNoEndereco('/api/midia/f1')).toBe('/api/midia/f1');
  });
});
