/**
 * Vários buffets, F4: a aba "Outros buffets" nas telas. O item do menu vem da resposta da sessão do servidor (aqui, o
 * acesso local com a resposta trocada), na última posição; dentro de outro buffet, o aviso no topo e "Voltar ao Regra
 * 3"; a página lista, procura, cria (com o endereço conferido enquanto digita) e pede o nome digitado para suspender.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { comAbaNoEndereco, marcarDentroDeOutroBuffet } from '@/autenticacao/aba';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { comOutrosBuffets, menuDoPerfil } from './menu-lateral';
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
    if (endereco === '/api/plataforma/sair') return json({ saiu: true, voltar: '/regra3/adm/outros-buffets' });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos, buffets };
}

describe('"Outros buffets" nas telas', () => {
  let servidor: ReturnType<typeof servidorDaPlataforma>;
  const assign = vi.fn();
  beforeEach(() => {
    servidor = servidorDaPlataforma();
    vi.stubGlobal('fetch', servidor.fetch);
    vi.stubGlobal('location', { ...window.location, assign, pathname: '/adm/pedidos' });
    marcarDentroDeOutroBuffet(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    assign.mockReset();
    marcarDentroDeOutroBuffet(false);
  });

  it('o item fica na última posição, depois de Configurações (29/10/2026), e só quando o servidor diz', () => {
    const nomes = (outros: boolean) => comOutrosBuffets(menuDoPerfil('adm'), outros).map((g) => g.nome);
    expect(nomes(false)).not.toContain('Outros buffets');
    const com = nomes(true);
    expect(com.slice(-2)).toEqual(['Configurações', 'Outros buffets']);
    expect(com).toHaveLength(nomes(false).length + 1);
  });

  it('no menu: sem a resposta do servidor, nada; com ela, o link para a página', async () => {
    const u = userEvent.setup();
    const { unmount } = montar('/adm/pedidos', {});
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(menu().queryByRole('link', { name: 'Outros buffets' })).toBeNull();
    unmount();
    localStorage.clear();
    montar('/adm/pedidos', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(await menu().findByRole('link', { name: 'Outros buffets' })).toHaveAttribute('href', '/adm/outros-buffets');
    expect(menu().getAllByRole('link').map((l) => l.textContent).slice(-2)).toEqual(['Configurações', 'Outros buffets']);
  });

  it('a página só abre para quem o servidor diz', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', {});
    await entrar(u);
    expect(await screen.findByText('Você não tem acesso a esta área.')).toBeInTheDocument();
    // nada pedido à plataforma (só a leitura da caixa do buffet pelo sino, 09/11/2026: um GET de /api/caixa-de-entrada)
    expect(servidor.pedidos.filter((p) => !(p.endereco === '/api/caixa-de-entrada' && p.metodo === 'GET'))).toEqual([]);
  });

  it('a lista: endereço sem domínio, situação, busca, sem ações no Regra 3; suspender pede o nome digitado', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Buffets' });
    const itens = within(lista).getAllByRole('listitem');
    expect(itens.map((i) => within(i).getByRole('heading').textContent)).toEqual(['Regra 3', 'Buffet Bela']);
    expect(within(itens[0]).queryByRole('button')).toBeNull();
    // o lápis (28/10/2026): nos buffets que se editam; o Regra 3 só se consulta
    expect(itens[0].querySelector('[data-icone="editar"]')).toBeNull();
    expect(itens[1].querySelector('[data-icone="editar"]')).not.toBeNull();
    expect(within(itens[1]).getByRole('link', { name: 'Buffet Bela' })).toBeInTheDocument();
    // sem domínio, o endereço é o da loja com a barra, num link que abre em outra aba (pedido da dona de 03/11/2026)
    const endereco = within(itens[1]).getByRole('link', { name: `${window.location.origin}/bela` });
    // o link abre a vitrine com a conta do Regra 3 dentro (09/11/2026): a página que entra no buffet nesta aba nova
    expect(endereco).toHaveAttribute('href', '/adm/outros-buffets/b1/vitrine');
    expect(within(itens[0]).getByRole('link', { name: `${window.location.origin}/regra3` })).toHaveAttribute('href', `${window.location.origin}/regra3`);
    expect(endereco).toHaveAttribute('target', '_blank');
    expect(within(itens[1]).queryByText(/depois que o domínio/)).toBeNull();

    await u.type(screen.getByLabelText('Buscar buffet'), 'bela');
    expect(within(screen.getByRole('list', { name: 'Buffets' })).getAllByRole('listitem')).toHaveLength(1);
    await u.clear(screen.getByLabelText('Buscar buffet'));

    await u.click(within(screen.getAllByRole('listitem')[1]).getByRole('button', { name: 'Suspender' }));
    const janela = await screen.findByRole('dialog');
    const botao = within(janela).getByRole('button', { name: 'Suspender' });
    expect(botao).toBeDisabled();
    await u.type(within(janela).getByLabelText('Digite o nome do buffet para confirmar'), 'Buffet Bela');
    expect(botao).toBeEnabled();
    await u.click(botao);
    await waitFor(() => expect(servidor.pedidos.some((p) => p.endereco === '/api/plataforma/buffets/b1/suspender')).toBe(true));
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/suspender'))?.corpo).toEqual({ confirmacao: 'Buffet Bela' });

    // "Entrar no buffet": a página inteira no endereço que o servidor diz (/<nome>/adm pelo endereço com barra)
    await u.click(within(screen.getAllByRole('listitem')[1]).getByRole('button', { name: 'Entrar no buffet' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/bela/adm/pedidos'));
    expect(servidor.pedidos.map((p) => p.endereco)).toContain('/api/plataforma/buffets/b1/entrar');
  });

  it('textoDoPrazo: hora cheia sem minutos, senão com os minutos, no horário de Brasília', () => {
    expect(textoDoPrazo('2026-11-08T17:00:00.000Z')).toBe('Apaga em 08/11/2026, às 14h');
    expect(textoDoPrazo('2026-11-08T17:30:00.000Z')).toBe('Apaga em 08/11/2026, às 14h30');
    expect(textoDoPrazo('2026-11-08T12:05:00.000Z')).toBe('Apaga em 08/11/2026, às 9h05');
  });

  it('duas abas: Buffets com os ativos e suspensos, Excluídos com os em exclusão', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('tab', { name: 'Buffets' })).toHaveAttribute('aria-selected', 'true');
    const lista = screen.getByRole('list', { name: 'Buffets' });
    expect(within(lista).getAllByRole('listitem').map((i) => within(i).getByRole('heading').textContent)).toEqual(['Regra 3', 'Buffet Bela']);
    await u.click(screen.getByRole('tab', { name: 'Excluídos' }));
    const itens = within(screen.getByRole('list', { name: 'Buffets' })).getAllByRole('listitem');
    expect(itens).toHaveLength(1);
    expect(within(itens[0]).getByRole('heading')).toHaveTextContent('Casa Doce');
    expect(within(itens[0]).getByText('Apaga em 27/11/2026, às 14h')).toBeInTheDocument();
    expect(within(itens[0]).getByRole('button', { name: 'Desfazer exclusão' })).toBeInTheDocument();
    expect(within(itens[0]).getByRole('button', { name: 'Apagar definitivamente' })).toBeInTheDocument();
  });

  it('Excluir: o texto novo da janela', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('list', { name: 'Buffets' });
    await u.click(within(screen.getAllByRole('listitem')[1]).getByRole('button', { name: 'Excluir' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('O buffet vai para os Excluídos. Depois de 3 dias, ele é apagado de vez. Até lá dá para desfazer.')).toBeInTheDocument();
  });

  it('Apagar definitivamente pede o nome e manda a confirmação', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Excluídos' }));
    await u.click(within(screen.getByRole('listitem')).getByRole('button', { name: 'Apagar definitivamente' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Apagar o buffet Casa Doce de vez?')).toBeInTheDocument();
    expect(within(janela).getByText('Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta.')).toBeInTheDocument();
    const botao = within(janela).getByRole('button', { name: 'Apagar definitivamente' });
    expect(botao).toBeDisabled();
    await u.type(within(janela).getByLabelText('Digite o nome do buffet para confirmar'), 'Casa Doce');
    expect(botao).toBeEnabled();
    const listagens = () => servidor.pedidos.filter((p) => p.endereco === '/api/plataforma/buffets' && !p.corpo).length;
    const antes = listagens();
    await u.click(botao);
    await waitFor(() => expect(servidor.pedidos.some((p) => p.endereco === '/api/plataforma/buffets/b2/apagar-definitivamente')).toBe(true));
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/apagar-definitivamente'))?.corpo).toEqual({ confirmacao: 'Casa Doce' });
    await waitFor(() => expect(listagens()).toBeGreaterThan(antes));
  });

  it('Excluídos vazio: Nenhum buffet excluído.', async () => {
    const u = userEvent.setup();
    servidor.buffets.splice(2, 1);
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('tab', { name: 'Excluídos' }));
    expect(await screen.findByText('Nenhum buffet excluído.')).toBeInTheDocument();
  });

  it('novo buffet: o endereço com a barra sai do nome (sem campo de subdomínio), conferido no servidor; a senha temporária; sem escolha de produtos (nasce vazio, 05/11/2026)', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets', { outrosBuffets: true });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Novo buffet' }));
    expect(screen.queryByLabelText(/subdomínio/i)).toBeNull();
    await u.type(screen.getByLabelText('Nome do buffet'), 'Bela');
    expect(await screen.findByText('Este endereço já está em uso.')).toBeInTheDocument();
    await u.clear(screen.getByLabelText('Nome do buffet'));
    await u.type(screen.getByLabelText('Nome do buffet'), 'Buffet Novo');
    expect(await screen.findByText(`${window.location.origin}/buffet-novo (disponível)`)).toBeInTheDocument();
    await u.type(screen.getByLabelText('Nome do administrador'), 'Ana');
    await u.type(screen.getByLabelText('E-mail do administrador'), 'ana@novo.com');
    await u.type(screen.getByLabelText('Senha temporária'), 'temporaria1');
    expect(screen.getByText(/Passe esta senha ao administrador do buffet/)).toBeInTheDocument();
    expect(screen.queryByText('Copiar produtos do Regra 3')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Criar buffet' }));
    expect(await screen.findByText('Buffet Buffet Novo criado. Passe ao administrador o e-mail ana@novo.com e a senha temporária.')).toBeInTheDocument();
    expect(servidor.pedidos.find((p) => p.endereco === '/api/plataforma/buffets' && p.corpo)?.corpo).toEqual({
      nome: 'Buffet Novo',
      subdominio: 'buffet-novo',
      administrador: { nome: 'Ana', email: 'ana@novo.com', senha: 'temporaria1' },
    });
  });


  it('dentro de outro buffet: o aviso no topo, sem o item do menu, e "Voltar ao Regra 3"', async () => {
    const u = userEvent.setup();
    montar('/adm/pedidos', { dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' } });
    await entrar(u);
    const aviso = await screen.findByRole('status');
    expect(aviso).toHaveTextContent('Você está no buffet Buffet Bela como administradora da plataforma');
    // amarelo, não vermelho (pedido de 28/10/2026)
    expect(aviso.className).toMatch(/bg-\[#FDE047\]/);
    expect(aviso.className).not.toMatch(/bg-destructive/);
    expect(menu().queryByRole('link', { name: 'Outros buffets' })).toBeNull();
    // as fotos e os logos desta aba levam a vaga dela (o servidor confere)
    expect(comAbaNoEndereco('/api/midia/f1')).toMatch(/^\/api\/midia\/f1\?aba=/);
    await u.click(within(aviso).getByRole('button', { name: 'Voltar ao Regra 3' }));
    // a volta vai para onde o servidor diz (pelo endereço com barra, o Regra 3 em /regra3)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/regra3/adm/outros-buffets'));
    expect(servidor.pedidos.map((p) => p.endereco)).toContain('/api/plataforma/sair');
    expect(comAbaNoEndereco('/api/midia/f1')).toBe('/api/midia/f1');
  });
});
