/**
 * A caixa de entrada nas telas (09/11/2026): o sino no topo do ADM, junto do sol/lua, com quantas faltam ler; a página
 * com as abas "Festa salva" e "Minha loja"; abrir um item marca como lido; "Marcar todas como lidas"; a lista vazia; e,
 * no Regra 3 (a administradora da plataforma), o "Novo aviso" para todos os buffets.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { AvisoDaPlataforma, ItemDoBuffet } from '@/dominio/caixa-de-entrada';
import { relogio } from '@/lib/relogio';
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
function servidor(
  inicio: {
    avisos?: AvisoDaPlataforma[];
    itens?: ItemDoBuffet[];
    enviados?: (AvisoDaPlataforma & { destinatarios?: string[] })[];
    /** A caixa do Regra 3 (a aba "Novidades Festa salva"). */
    regra3?: boolean;
    /** Os ids (no Regra 3) que o buffet já tem, na lista de Nossos modelos. */
    noBuffet?: string[];
    /** Proposta 10d: a lista dos destinatários recusa (o produto não está em Nossos modelos). */
    foraDosModelos?: boolean;
  } = {},
) {
  const avisos = inicio.avisos ?? [];
  const itens = inicio.itens ?? [];
  const enviados = [...(inicio.enviados ?? [])];
  const lidas = new Set<string>();
  const atualizados = new Set<string>();
  const pedidos: { endereco: string; corpo?: Record<string, unknown>; keepalive?: boolean }[] = [];
  const excluidas = new Set<string>();
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo, ...(opcoes.keepalive && { keepalive: true }) });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/caixa-de-entrada/lidas') {
      if (corpo.todas) [...avisos, ...itens].forEach((x) => lidas.add(x.id));
      else (corpo.ids as string[]).forEach((id) => lidas.add(id));
      return json({ ok: true });
    }
    if (endereco === '/api/caixa-de-entrada/atualizar') {
      if (corpo.id === 'sem-copia') return json({ erro: 'Este item não está mais na sua loja. Para ter a versão do Festa salva, copie de novo em "Modelos festa salva".' }, 400);
      atualizados.add(corpo.id);
      lidas.add(corpo.id);
      return json({ ok: true });
    }
    if (endereco === '/api/caixa-de-entrada') {
      const festaSalva = avisos.map((a) => ({ ...a, lida: lidas.has(a.id), ...(a.acao && { atualizado: atualizados.has(a.id) }) }));
      const meuBuffet = itens.map((i) => ({ ...i, lida: lidas.has(i.id) }));
      return json({ festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length, ...(inicio.regra3 && { regra3: true }) });
    }
    if (endereco === '/api/caixa-de-entrada/copiar') return json({ ok: true });
    if (endereco === '/api/nossos-modelos/produtos/torta-nova') return json({ produto: { id: 'torta-nova', nome: 'Torta nova', categoria: 'Tortas', descricao: 'Massa amanteigada', unidadeDeVenda: 'unidade', preco: 50, fotos: [], videos: [] } });
    if (endereco === '/api/nossos-modelos') {
      const tem = new Set(inicio.noBuffet ?? []);
      const produto = (id: string, nome: string) => ({ id, nome, categoria: 'Tortas', natal: true, noBuffet: tem.has(id) });
      return json({ regra3: false, produtos: [produto('torta-nova', 'Torta nova'), produto('torta-velha', 'Torta velha')], receitas: [{ id: 'r-creme', titulo: 'Creme', categoria: 'Bases', noBuffet: tem.has('r-creme') }] });
    }
    if (endereco === '/api/plataforma/novidades/excluir') {
      excluidas.add(corpo.id);
      return json({ excluida: true });
    }
    if (endereco === '/api/plataforma/novidades')
      return json({
        entradas: [
          { id: 'e1', tipo: 'produto-alterado', item: 'produto', itemId: 'torta-nova', nome: 'Torta nova', dia: '2026-11-09', em: '2026-11-09T15:00:00.000Z' },
          { id: 'e2', tipo: 'receita-nova', item: 'receita', itemId: 'r-creme', nome: 'Creme', dia: '2026-11-08', em: '2026-11-08T15:00:00.000Z', compartilhado: { em: '2026-11-08T16:00:00.000Z', buffets: 2, avisoId: 'x' } },
        ],
        sistema: [
          { id: 'n1', data: '2026-11-07', titulo: 'Central de novidades na caixa de entrada', texto: 'Texto da novidade.' },
          // a de mais de 30 dias não aparece (11/11/2026)
          { id: 'n0', data: '2026-09-01', titulo: 'Novidade antiga', texto: 'Texto antigo.' },
        ].filter((n) => !excluidas.has(n.id)),
      });
    if (endereco.startsWith('/api/plataforma/destinatarios')) {
      if (inicio.foraDosModelos) return json({ erro: 'Este produto não está em "Modelos festa salva": está fora da vitrine ou sem receita.' }, 400);
      // a entrada e2 já foi para o Buffet Um (proposta 10a)
      const jaFoi = endereco.includes('origem=registro&id=e2');
      return json({ buffets: [{ id: 'b1', nome: 'Buffet Um', ...(jaFoi && { jaRecebeu: true }) }, { id: 'b2', nome: 'Buffet Dois' }] });
    }
    if (endereco === '/api/plataforma/compartilhar') return json({ aviso: { id: 'z' }, buffets: corpo.para === 'todos' ? 2 : corpo.para.length });
    if (endereco === '/api/plataforma/avisos' && opcoes.method === 'POST') {
      if (!corpo.titulo.trim() || !corpo.texto.trim()) return json({ erro: 'Escreva o título e o texto do aviso.' }, 400);
      const aviso = {
        id: `a${enviados.length + 1}`,
        tipo: 'aviso',
        titulo: corpo.titulo,
        texto: corpo.texto,
        em: '2026-11-09T12:00:00.000Z',
        ...(corpo.para && { para: corpo.para, destinatarios: (corpo.para as string[]).map((id) => (id === 'b1' ? 'Buffet Um' : 'Buffet Dois')) }),
      };
      enviados.unshift(aviso);
      return json({ aviso });
    }
    if (endereco === '/api/plataforma/avisos') return json({ avisos: enviados });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos, lidas };
}

const AVISO: AvisoDaPlataforma = { id: 'a1', tipo: 'aviso', titulo: 'Modelos de Natal', texto: 'Chegaram os modelos de Natal em Nossos modelos.', em: '2026-11-08T12:00:00.000Z' };
const MODELO = (id: string): AvisoDaPlataforma => ({
  id,
  tipo: 'modelo-atualizado',
  titulo: `Produto atualizado no Festa salva: Torta ${id}`,
  texto: 'Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.',
  em: '2026-11-09T09:00:00.000Z',
  acao: { tipo: 'atualizar-modelo', item: 'produto', id: `torta-${id}`, nome: `Torta ${id}` },
});
/** O aviso de uma novidade compartilhada (o produto ou a receita do Regra 3). */
const NOVIDADE = (id: string, item: 'produto' | 'receita', itemId: string): AvisoDaPlataforma => ({
  id,
  tipo: 'novidade',
  titulo: `Novidade ${id}`,
  texto: `Texto ${id}`,
  em: '2026-11-09T09:30:00.000Z',
  acao: { tipo: 'atualizar-modelo', item, id: itemId, nome: itemId },
});
const PEDIDO: ItemDoBuffet = { id: 'i1', tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: 'p1', numero: 5401 };
const ESGOTOU: ItemDoBuffet = { id: 'i2', tipo: 'produto-esgotado', em: '2026-11-09T11:00:00.000Z', produtoId: 'beef-wellington', produto: 'Beef Wellington' };

describe('caixa de entrada nas telas', () => {
  let s: ReturnType<typeof servidor>;
  const lidasGravadas = () => s.pedidos.filter((p) => p.endereco === '/api/caixa-de-entrada/lidas').map((p) => p.corpo);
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
      // já aparece como lido (o sino também); a marca é gravada logo depois (10/11/2026), sem precisar sair da caixa
      await waitFor(() => expect(screen.getByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument());
      await waitFor(() => expect(lidasGravadas()).toEqual([{ ids: ['a1'] }]), { timeout: 5000 });

      await u.click(screen.getByRole('tab', { name: /Minha loja/ }));
      const lista = await screen.findByRole('list', { name: 'Minha loja' });
      const links = within(lista).getAllByRole('link');
      expect(links.map((l) => [l.textContent?.includes('Beef Wellington esgotou') || l.textContent?.includes('Encomenda nova #5401'), l.getAttribute('href')])).toEqual([
        [true, '/adm/produtos/beef-wellington'],
        [true, '/adm/pedidos/p1'],
      ]);
      await u.click(within(lista).getByRole('link', { name: /Encomenda nova #5401/ }));
      // sair da caixa: a marca aberta por último vai na hora
      await waitFor(() => expect(lidasGravadas()).toEqual([{ ids: ['a1'] }, { ids: ['i1'] }]));
      await waitFor(() => expect(screen.getByRole('link', { name: 'Caixa de entrada, 1 não lida' })).toBeInTheDocument());
    });

    it('uma vez lido, nunca volta a não lido (10/11/2026): a marca vai pouco depois de abrir, sem sair da caixa, e vale numa sessão nova', async () => {
      const u = userEvent.setup();
      const tela = montar('/adm/caixa-de-entrada');
      await entrar(u);
      await u.click(await screen.findByRole('button', { name: /Modelos de Natal/ }));
      await waitFor(() => expect(s.lidas.has('a1')).toBe(true), { timeout: 5000 });
      expect(lidasGravadas()).toEqual([{ ids: ['a1'] }]);
      // fecha tudo e entra de novo (outra sessão, sem nada guardado na aba): continua lido
      tela.unmount();
      localStorage.clear();
      sessionStorage.clear();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      expect(await screen.findByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument();
      // a aba "Festa salva" sem número (o aviso aberto continua lido)
      expect(await screen.findByRole('tab', { name: 'Festa salva' })).toBeInTheDocument();
      expect(lidasGravadas()).toHaveLength(1);
    });

    it('fechar a aba (ou ela ir para o fundo) manda as marcas na hora, com keepalive; o que já foi não vai de novo', async () => {
      s = servidor({ avisos: [AVISO, { ...AVISO, id: 'a2', titulo: 'Horário de Natal' }], itens: [ESGOTOU, PEDIDO] });
      vi.stubGlobal('fetch', s.fetch);
      const u = userEvent.setup();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      await u.click(await screen.findByRole('button', { name: /Modelos de Natal/ }));
      await u.click(screen.getByRole('button', { name: /Horário de Natal/ }));
      window.dispatchEvent(new Event('pagehide'));
      await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/caixa-de-entrada/lidas')).toEqual([{ endereco: '/api/caixa-de-entrada/lidas', corpo: { ids: ['a1', 'a2'] }, keepalive: true }]));
      // a espera de depois de abrir não manda de novo
      await new Promise((r) => setTimeout(r, 2500));
      expect(lidasGravadas()).toHaveLength(1);

      await u.click(screen.getByRole('tab', { name: /Minha loja/ }));
      const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      await u.click(within(await screen.findByRole('list', { name: 'Minha loja' })).getByRole('link', { name: /Beef Wellington/ }));
      visibilidade.mockRestore();
      // ao sair da caixa (o link) a marca já foi; ir para o fundo depois não manda nada a mais
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => expect(lidasGravadas()).toEqual([{ ids: ['a1', 'a2'] }, { ids: ['i2'] }]));
    }, 15_000);

    it('ir para o fundo (outra aba, minimizar) também manda as marcas na hora', async () => {
      const u = userEvent.setup();
      montar('/adm/caixa-de-entrada');
      await entrar(u);
      await u.click(await screen.findByRole('button', { name: /Modelos de Natal/ }));
      const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      visibilidade.mockRestore();
      await waitFor(() => expect(s.pedidos.filter((p) => p.endereco === '/api/caixa-de-entrada/lidas')).toEqual([{ endereco: '/api/caixa-de-entrada/lidas', corpo: { ids: ['a1'] }, keepalive: true }]));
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

  it('a caixa vazia: "Nenhuma mensagem no momento." nas duas abas', async () => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    expect(await screen.findByText('Nenhuma mensagem no momento.')).toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: /Minha loja/ }));
    expect(await screen.findByText('Nenhuma mensagem no momento.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Caixa de entrada' })).toBeInTheDocument();
  });

  it('no Regra 3 (a administradora da plataforma): "Novo aviso" com título e texto, "Enviar para todas as lojas" e a lista dos enviados', async () => {
    s = servidor({ enviados: [AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/avisos', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Novo aviso' })).toBeInTheDocument();
    const enviados = await screen.findByRole('list', { name: 'Avisos enviados' });
    expect(within(enviados).getByText('Modelos de Natal')).toBeInTheDocument();
    const enviar = screen.getByRole('button', { name: 'Enviar para todas as lojas' });
    expect(enviar).toBeDisabled();
    await u.type(screen.getByLabelText('Título'), 'Novidade');
    await u.type(screen.getByLabelText('Texto'), 'Chegou o novo modelo.');
    await u.click(enviar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/avisos' && p.corpo)?.corpo).toEqual({ titulo: 'Novidade', texto: 'Chegou o novo modelo.' }));
    expect(await within(enviados).findByText('Novidade')).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('');
    expect(screen.getByLabelText('Texto')).toHaveValue('');
  });

  it('na Loja de Testes (a administradora da plataforma): sem as abas da plataforma; a dica leva a Avisos da Administração geral', async () => {
    s = servidor({ regra3: true, enviados: [AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByText('Os avisos para as lojas ficam na Administração geral.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Avisos' })).toHaveAttribute('href', '/adm/geral/avisos');
    expect(screen.queryByRole('tab', { name: 'Novidades Festa salva' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Novo aviso' })).toBeNull();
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

  it('o aviso de modelo atualizado: "Atualizar com a versão do Festa salva" troca a cópia e mostra "Atualizado"; o erro aparece', async () => {
    s = servidor({ avisos: [MODELO('m1'), MODELO('sem-copia'), AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    // o aviso comum não tem o botão
    await u.click(await screen.findByRole('button', { name: /Modelos de Natal/ }));
    expect(await screen.findByText(AVISO.texto)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atualizar com a versão do Festa salva' })).toBeNull();

    const m1 = screen.getByRole('button', { name: /Torta m1/ }).closest('li')!;
    await u.click(within(m1).getByRole('button', { name: /Torta m1/ }));
    await u.click(within(m1).getByRole('button', { name: 'Atualizar com a versão do Festa salva' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/caixa-de-entrada/atualizar')?.corpo).toEqual({ id: 'm1' }));
    expect(await within(m1).findByText('Atualizado')).toBeInTheDocument();
    expect(within(m1).queryByRole('button', { name: 'Atualizar com a versão do Festa salva' })).toBeNull();

    const semCopia = screen.getByRole('button', { name: /Torta sem-copia/ }).closest('li')!;
    await u.click(within(semCopia).getByRole('button', { name: /Torta sem-copia/ }));
    await u.click(within(semCopia).getByRole('button', { name: 'Atualizar com a versão do Festa salva' }));
    expect(await within(semCopia).findByText(/Este item não está mais na sua loja/)).toBeInTheDocument();
    expect(within(semCopia).queryByText('Atualizado')).toBeNull();
  });
});

describe('a central de avisos nas telas', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('no buffet: o item que ele não tem traz "Ver em Nossos modelos" e "Copiar para a minha loja"; o que ele tem, "Atualizar"; a novidade do sistema, só o texto', async () => {
    const SISTEMA: AvisoDaPlataforma = { id: 's1', tipo: 'novidade-do-sistema', titulo: 'Novidade do sistema s1', texto: 'Só o texto.', em: '2026-11-09T08:00:00.000Z' };
    const s = servidor({ avisos: [NOVIDADE('n1', 'produto', 'torta-nova'), NOVIDADE('n2', 'produto', 'torta-velha'), SISTEMA], noBuffet: ['torta-velha'] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);

    const n1 = (await screen.findByRole('button', { name: /Novidade n1/ })).closest('li')!;
    await u.click(within(n1).getByRole('button', { name: /Novidade n1/ }));
    expect(await within(n1).findByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/adm/nossos-modelos?aba=produtos');
    expect(within(n1).queryByRole('button', { name: 'Atualizar com a versão do Festa salva' })).toBeNull();
    // abrir ao clicar (11/11/2026): o produto do aviso, inteiro e só para ler
    await u.click(within(n1).getByRole('button', { name: 'Ver produto' }));
    expect(await within(await screen.findByRole('dialog')).findByText('Massa amanteigada')).toBeInTheDocument();
    await u.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // nada entra sem o clique
    expect(s.pedidos.some((p) => p.endereco === '/api/caixa-de-entrada/copiar')).toBe(false);
    await u.click(within(n1).getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/caixa-de-entrada/copiar')?.corpo).toEqual({ id: 'n1' }));
    expect(await within(n1).findByText('Já está na sua loja')).toBeInTheDocument();

    const n2 = screen.getByRole('button', { name: /Novidade n2/ }).closest('li')!;
    await u.click(within(n2).getByRole('button', { name: /Novidade n2/ }));
    expect(await within(n2).findByRole('button', { name: 'Atualizar com a versão do Festa salva' })).toBeInTheDocument();
    expect(within(n2).queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();

    const s1 = screen.getByRole('button', { name: /Novidade do sistema s1/ }).closest('li')!;
    await u.click(within(s1).getByRole('button', { name: /Novidade do sistema s1/ }));
    expect(await within(s1).findByText('Só o texto.')).toBeInTheDocument();
    expect(within(s1).queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
    expect(within(s1).queryByRole('button', { name: 'Atualizar com a versão do Festa salva' })).toBeNull();
    expect(within(s1).queryByRole('link', { name: 'Ver em Modelos festa salva' })).toBeNull();
  });

  it('no Regra 3, o ADM que não é da plataforma: sem a aba "Novidades Festa salva"', async () => {
    vi.stubGlobal('fetch', servidor({ regra3: true }).fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    await screen.findByRole('tab', { name: /Festa salva/ });
    expect(screen.queryByRole('tab', { name: 'Novidades Festa salva' })).toBeNull();
  });

  it('no Regra 3 (a administradora da plataforma): Novidades só com as do sistema e as já compartilhadas, dos últimos 30 dias; "Compartilhar" abre a janela e envia aos escolhidos', async () => {
    vi.spyOn(relogio, 'agora').mockReturnValue(new Date('2026-11-11T12:00:00.000Z'));
    const s = servidor({ regra3: true });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/novidades', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Novidades Festa salva' });
    const linhas = within(lista).getAllByRole('listitem');
    // a entrada automática ainda não compartilhada ("Produto alterado") e a do sistema de mais de 30 dias não aparecem
    expect(linhas).toHaveLength(2);
    expect(within(lista).queryByText(/Torta nova/)).toBeNull();
    expect(within(lista).queryByText('Novidade antiga')).toBeNull();
    expect(linhas[0]).toHaveTextContent('Receita nova: Creme');
    expect(linhas[1]).toHaveTextContent('Central de novidades na caixa de entrada');
    expect(within(linhas[0]).getByText('Compartilhado em 08/11/2026 com 2 lojas')).toBeInTheDocument();
    expect(within(linhas[1]).getByText('Novidade do sistema')).toBeInTheDocument();

    await u.click(within(linhas[1]).getByRole('button', { name: 'Compartilhar' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('radio', { name: 'Todas as lojas' })).toBeChecked();
    expect(janela.getByLabelText('Título')).toHaveValue('Central de novidades na caixa de entrada');
    expect(janela.getByLabelText('Texto')).toHaveValue('Texto da novidade.');
    await u.click(janela.getByRole('radio', { name: 'Escolher lojas' }));
    expect(janela.getByRole('button', { name: 'Compartilhar' })).toBeDisabled();
    await u.click(janela.getByRole('checkbox', { name: 'Buffet Dois' }));
    await u.click(janela.getByRole('button', { name: 'Compartilhar' }));
    await waitFor(() =>
      expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/compartilhar')?.corpo).toEqual({
        origem: { tipo: 'sistema', id: 'n1' },
        para: ['b2'],
        titulo: 'Central de novidades na caixa de entrada',
        texto: 'Texto da novidade.',
      }),
    );
    expect(await within(lista).findByText('Aviso enviado para 1 loja.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Novidades: "Excluir" pergunta antes e tira a novidade da lista (11/11/2026)', async () => {
    vi.spyOn(relogio, 'agora').mockReturnValue(new Date('2026-11-11T12:00:00.000Z'));
    const s = servidor({ regra3: true });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/novidades', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Novidades Festa salva' });
    const linha = within(lista).getAllByRole('listitem')[1];
    await u.click(within(linha).getByRole('button', { name: 'Excluir' }));
    const aviso = within(within(linha).getByRole('alertdialog', { name: 'Excluir novidade' }));
    expect(aviso.getByText('Excluir a novidade "Central de novidades na caixa de entrada" da lista? Ela não volta a aparecer.')).toBeInTheDocument();
    await u.click(aviso.getByRole('button', { name: 'Cancelar' }));
    expect(s.pedidos.some((p) => p.endereco === '/api/plataforma/novidades/excluir')).toBe(false);
    await u.click(within(linha).getByRole('button', { name: 'Excluir' }));
    await u.click(within(linha).getByRole('button', { name: 'Excluir novidade' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/novidades/excluir')?.corpo).toEqual({ id: 'n1' }));
    await waitFor(() => expect(within(lista).queryByText('Central de novidades na caixa de entrada')).toBeNull());
  });

  it('compartilhar de novo (proposta 10a): a janela diz com quem já foi, a loja vem marcada como "já recebeu" e marcá-la avisa que vai de novo', async () => {
    const s = servidor({ regra3: true });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/novidades', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Novidades Festa salva' });
    await u.click(within(within(lista).getAllByRole('listitem')[0]).getByRole('button', { name: 'Compartilhar' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByText('Já compartilhado com 1 loja: Buffet Um.')).toBeInTheDocument();
    // o texto de quem fica de fora saiu (12/11/2026); quem já recebeu continua fora de "Todos os buffets"
    expect(janela.queryByText(/As lojas que já receberam não são incluídas/)).toBeNull();
    expect(s.pedidos.some((p) => p.endereco === '/api/plataforma/destinatarios?origem=registro&id=e2')).toBe(true);
    await u.click(janela.getByRole('radio', { name: 'Escolher lojas' }));
    const um = janela.getByRole('checkbox', { name: /Buffet Um/ });
    expect(um.closest('label')).toHaveTextContent('já recebeu');
    expect(janela.queryByText(/vai receber de novo/)).toBeNull();
    await u.click(um);
    expect(janela.getByText('1 loja marcada já recebeu e receberá novamente.')).toBeInTheDocument();
  });

  it('o produto fora de Nossos modelos (proposta 10d): a janela mostra por quê e não deixa compartilhar', async () => {
    vi.stubGlobal('fetch', servidor({ regra3: true, foraDosModelos: true }).fetch);
    const u = userEvent.setup();
    montar('/adm/geral/novidades', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Novidades Festa salva' });
    await u.click(within(within(lista).getAllByRole('listitem')[0]).getByRole('button', { name: 'Compartilhar' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByText(/está fora da vitrine ou sem receita/)).toBeInTheDocument();
    expect(janela.queryByRole('button', { name: 'Compartilhar' })).toBeNull();
  });

  it('na caixa da loja (proposta 10c): o aviso com produto ou receita tem a marca "Conteúdo"; o só de texto, "Aviso"', async () => {
    const conteudo: AvisoDaPlataforma = { ...AVISO, id: 'c1', tipo: 'novidade', titulo: 'Produto alterado: Torta nova', acao: { tipo: 'atualizar-modelo', item: 'produto', id: 'torta-nova', nome: 'Torta nova' } };
    vi.stubGlobal('fetch', servidor({ avisos: [conteudo, AVISO] }).fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    const [primeiro, segundo] = within(await screen.findByRole('list', { name: 'Festa salva' })).getAllByRole('listitem');
    expect(within(primeiro).getByText('Conteúdo')).toBeInTheDocument();
    expect(within(segundo).getByText('Aviso')).toBeInTheDocument();
  });

  it('num buffet: sem a aba "Novidades Festa salva"', async () => {
    vi.stubGlobal('fetch', servidor({ avisos: [AVISO] }).fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    await screen.findByRole('tab', { name: /Festa salva/ });
    expect(screen.queryByRole('tab', { name: 'Novidades Festa salva' })).toBeNull();
  });

  it('"Novo aviso" com "Escolher lojas": vai só para os escolhidos; os enviados mostram para quais', async () => {
    const s = servidor({ enviados: [AVISO] });
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/avisos', { outrosBuffets: true });
    await entrar(u);
    const enviados = await screen.findByRole('list', { name: 'Avisos enviados' });
    expect(within(enviados).getByText('Para todas as lojas')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Título'), 'Só para um');
    await u.type(screen.getByLabelText('Texto'), 'Texto.');
    await u.click(screen.getByRole('radio', { name: 'Escolher lojas' }));
    const enviar = screen.getByRole('button', { name: 'Enviar para as lojas escolhidas' });
    expect(enviar).toBeDisabled();
    await u.click(await screen.findByRole('checkbox', { name: 'Buffet Um' }));
    await u.click(enviar);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/plataforma/avisos' && p.corpo)?.corpo).toEqual({ titulo: 'Só para um', texto: 'Texto.', para: ['b1'] }));
    expect(await within(enviados).findByText('Para: Buffet Um')).toBeInTheDocument();
    // volta para "Todos os buffets"
    expect(screen.getByRole('button', { name: 'Enviar para todas as lojas' })).toBeInTheDocument();
  });
});
