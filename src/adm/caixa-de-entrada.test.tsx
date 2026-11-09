/**
 * A caixa de entrada nas telas (09/11/2026): o sino no topo do ADM, junto do sol/lua, com quantas faltam ler; a página
 * com as abas "Festa salva" e "Meu buffet"; abrir um item marca como lido; "Marcar todas como lidas"; a lista vazia; e,
 * no Regra 3 (a administradora da plataforma), o "Novo aviso" para todos os buffets.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { AvisoDaPlataforma, ItemDoBuffet } from '@/dominio/caixa-de-entrada';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

function montar(rota: string, sessao: Partial<EstadoDaSessao> = {}) {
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

/** O servidor de mentira das rotas da caixa. */
function servidor(inicio: { avisos?: AvisoDaPlataforma[]; itens?: ItemDoBuffet[]; enviados?: AvisoDaPlataforma[] } = {}) {
  const avisos = inicio.avisos ?? [];
  const itens = inicio.itens ?? [];
  const enviados = [...(inicio.enviados ?? [])];
  const lidas = new Set<string>();
  const atualizados = new Set<string>();
  const pedidos: { endereco: string; corpo?: Record<string, unknown> }[] = [];
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/caixa-de-entrada/lidas') {
      if (corpo.todas) [...avisos, ...itens].forEach((x) => lidas.add(x.id));
      else (corpo.ids as string[]).forEach((id) => lidas.add(id));
      return json({ ok: true });
    }
    if (endereco === '/api/caixa-de-entrada/atualizar') {
      if (corpo.id === 'sem-copia') return json({ erro: 'Este item não está mais no seu buffet. Para ter a versão do Regra 3, copie de novo em "Nossos modelos".' }, 400);
      atualizados.add(corpo.id);
      lidas.add(corpo.id);
      return json({ ok: true });
    }
    if (endereco === '/api/caixa-de-entrada') {
      const festaSalva = avisos.map((a) => ({ ...a, lida: lidas.has(a.id), ...(a.acao && { atualizado: atualizados.has(a.id) }) }));
      const meuBuffet = itens.map((i) => ({ ...i, lida: lidas.has(i.id) }));
      return json({ festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length });
    }
    if (endereco === '/api/plataforma/avisos' && opcoes.method === 'POST') {
      if (!corpo.titulo.trim() || !corpo.texto.trim()) return json({ erro: 'Escreva o título e o texto do aviso.' }, 400);
      const aviso = { id: `a${enviados.length + 1}`, tipo: 'aviso', titulo: corpo.titulo, texto: corpo.texto, em: '2026-11-09T12:00:00.000Z' };
      enviados.unshift(aviso);
      return json({ aviso });
    }
    if (endereco === '/api/plataforma/avisos') return json({ avisos: enviados });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos };
}

const AVISO: AvisoDaPlataforma = { id: 'a1', tipo: 'aviso', titulo: 'Modelos de Natal', texto: 'Chegaram os modelos de Natal em Nossos modelos.', em: '2026-11-08T12:00:00.000Z' };
const MODELO = (id: string): AvisoDaPlataforma => ({
  id,
  tipo: 'modelo-atualizado',
  titulo: `Produto atualizado no Regra 3: Torta ${id}`,
  texto: 'Você pode atualizar a sua cópia com a versão do Regra 3 ou continuar com a sua.',
  em: '2026-11-09T09:00:00.000Z',
  acao: { tipo: 'atualizar-modelo', item: 'produto', id: `torta-${id}`, nome: `Torta ${id}` },
});
const PEDIDO: ItemDoBuffet = { id: 'i1', tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: 'p1', numero: 5401 };
const ESGOTOU: ItemDoBuffet = { id: 'i2', tipo: 'produto-esgotado', em: '2026-11-09T11:00:00.000Z', produtoId: 'beef-wellington', produto: 'Beef Wellington' };

describe('caixa de entrada nas telas', () => {
  let s: ReturnType<typeof servidor>;
  afterEach(() => vi.unstubAllGlobals());

  describe('num buffet', () => {
    beforeEach(() => {
      s = servidor({ avisos: [AVISO], itens: [ESGOTOU, PEDIDO] });
      vi.stubGlobal('fetch', s.fetch);
    });

    it('o sino fica no topo, antes do sol/lua, com quantas faltam ler, e leva à caixa', async () => {
      const u = userEvent.setup();
      montar('/adm/produtos');
      await entrar(u);
      const sino = await screen.findByRole('link', { name: 'Caixa de entrada, 3 não lidas' });
      expect(sino).toHaveTextContent('3');
      const acoes = document.querySelector('[data-acoes-do-topo]')!;
      const ordem = [...acoes.querySelectorAll('a, button')];
      expect(ordem.indexOf(sino)).toBeLessThan(ordem.indexOf(acoes.querySelector('[data-botao-do-tema]')!));
      await u.click(sino);
      expect(await screen.findByRole('heading', { name: 'Caixa de entrada' })).toBeInTheDocument();
    });

    it('as duas abas; abrir um aviso marca como lido e mostra o texto; abrir um item leva ao pedido ou ao produto', async () => {
      const u = userEvent.setup();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      const festa = await screen.findByRole('tab', { name: /Festa salva/ });
      expect(festa).toHaveAttribute('aria-selected', 'true');
      expect(screen.queryByText(AVISO.texto)).toBeNull();
      await u.click(screen.getByRole('button', { name: /Modelos de Natal/ }));
      expect(await screen.findByText(AVISO.texto)).toBeInTheDocument();
      // já aparece como lido (o sino também), mas a marca só é gravada ao sair da caixa, junto com as outras
      await waitFor(() => expect(screen.getByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument());
      expect(s.pedidos.some((p) => p.endereco === '/api/caixa-de-entrada/lidas')).toBe(false);

      await u.click(screen.getByRole('tab', { name: /Meu buffet/ }));
      const lista = await screen.findByRole('list', { name: 'Meu buffet' });
      const links = within(lista).getAllByRole('link');
      expect(links.map((l) => [l.textContent?.includes('Beef Wellington esgotou') || l.textContent?.includes('Encomenda nova #5401'), l.getAttribute('href')])).toEqual([
        [true, '/adm/produtos/beef-wellington'],
        [true, '/adm/pedidos/p1'],
      ]);
      await u.click(within(lista).getByRole('link', { name: /Encomenda nova #5401/ }));
      // sair da caixa: uma gravação só, com as duas marcas
      await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/caixa-de-entrada/lidas').map((p) => p.corpo)).toEqual([{ ids: ['a1', 'i1'] }]));
      await waitFor(() => expect(screen.getByRole('link', { name: 'Caixa de entrada, 1 não lida' })).toBeInTheDocument());
    });

    it('"Marcar todas como lidas" marca as duas abas e o sino fica sem número', async () => {
      const u = userEvent.setup();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      await u.click(await screen.findByRole('button', { name: 'Marcar todas como lidas' }));
      await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/caixa-de-entrada/lidas')?.corpo).toEqual({ todas: true }));
      expect(await screen.findByRole('link', { name: 'Caixa de entrada' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled();
    });

    it('sem a ferramenta do Regra 3: nada de "Novo aviso"', async () => {
      const u = userEvent.setup();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      await screen.findByRole('tab', { name: /Festa salva/ });
      expect(screen.queryByRole('heading', { name: 'Novo aviso' })).toBeNull();
    });
  });

  it('a caixa vazia: "Nenhuma novidade por aqui." nas duas abas', async () => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    expect(await screen.findByText('Nenhuma novidade por aqui.')).toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: /Meu buffet/ }));
    expect(await screen.findByText('Nenhuma novidade por aqui.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Caixa de entrada' })).toBeInTheDocument();
  });

  it('no Regra 3 (a administradora da plataforma): "Novo aviso" com título e texto, "Enviar para todos os buffets" e a lista dos enviados', async () => {
    s = servidor({ enviados: [AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Novo aviso' })).toBeInTheDocument();
    const enviados = await screen.findByRole('list', { name: 'Avisos enviados' });
    expect(within(enviados).getByText('Modelos de Natal')).toBeInTheDocument();
    const enviar = screen.getByRole('button', { name: 'Enviar para todos os buffets' });
    expect(enviar).toBeDisabled();
    await u.type(screen.getByLabelText('Título'), 'Novidade');
    await u.type(screen.getByLabelText('Texto'), 'Chegou o novo modelo.');
    await u.click(enviar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/avisos' && p.corpo)?.corpo).toEqual({ titulo: 'Novidade', texto: 'Chegou o novo modelo.' }));
    expect(await within(enviados).findByText('Novidade')).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('');
    expect(screen.getByLabelText('Texto')).toHaveValue('');
  });

  it('sem o administrador (a página de entrar): nem o sino, nem a caixa', async () => {
    s = servidor({ itens: [PEDIDO] });
    vi.stubGlobal('fetch', s.fetch);
    // sem administrador: a página de entrar, nada pedido à caixa
    montar('/adm/pedidos');
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Caixa de entrada/ })).toBeNull();
    expect(s.pedidos.some((p) => p.endereco.startsWith('/api/caixa-de-entrada'))).toBe(false);
  });

  it('o aviso de modelo atualizado: "Atualizar com a versão do Regra 3" troca a cópia e mostra "Atualizado"; o erro aparece', async () => {
    s = servidor({ avisos: [MODELO('m1'), MODELO('sem-copia'), AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    // o aviso comum não tem o botão
    await u.click(await screen.findByRole('button', { name: /Modelos de Natal/ }));
    expect(await screen.findByText(AVISO.texto)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atualizar com a versão do Regra 3' })).toBeNull();

    const m1 = screen.getByRole('button', { name: /Torta m1/ }).closest('li')!;
    await u.click(within(m1).getByRole('button', { name: /Torta m1/ }));
    await u.click(within(m1).getByRole('button', { name: 'Atualizar com a versão do Regra 3' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/caixa-de-entrada/atualizar')?.corpo).toEqual({ id: 'm1' }));
    expect(await within(m1).findByText('Atualizado')).toBeInTheDocument();
    expect(within(m1).queryByRole('button', { name: 'Atualizar com a versão do Regra 3' })).toBeNull();

    const semCopia = screen.getByRole('button', { name: /Torta sem-copia/ }).closest('li')!;
    await u.click(within(semCopia).getByRole('button', { name: /Torta sem-copia/ }));
    await u.click(within(semCopia).getByRole('button', { name: 'Atualizar com a versão do Regra 3' }));
    expect(await within(semCopia).findByText(/Este item não está mais no seu buffet/)).toBeInTheDocument();
    expect(within(semCopia).queryByText('Atualizado')).toBeNull();
  });
});
