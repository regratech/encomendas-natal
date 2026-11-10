/**
 * Pedidos da dona de 10/11/2026 em Produtos e Receitas: a aba "Do Regra 3" passa a ser "Produtos Festa salva" (em
 * Produtos) e "Receitas Festa salva" (em Receitas); Produtos ganha as pílulas de categoria de Receitas; Receitas ganha a
 * caixinha em cada linha e a barra da seleção, com "Excluir" (as regras da receita sozinha), "Trocar categoria" e, na aba
 * "Receitas Festa salva", "Copiar para o meu buffet" das receitas que o Regra 3 oferece. O painel do Regra 3 fica numa
 * barra só (busca, "Marcar todos", contagem, "Excluir", "Importar") e com a lista por categoria.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { mensagemDaReceitaEmUso } from '@/dominio/fichas';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

const OUTRO_BUFFET: Partial<EstadoDaSessao> = { produtosFestasalva: true, dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' } };
const ID_DA_TORTA = 'torta-de-limao-com-merengue-tostado-20cm';

async function abrir(rota: string, sessao: Partial<EstadoDaSessao> = {}, repos: Repositorios = criarRepositoriosLocais(localStorage)) {
  const u = userEvent.setup();
  const local = criarAcessoLocal(repos);
  renderizarApp(rota, { repositorios: repos, acesso: { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...sessao }) } });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findAllByRole('tab', {}, { timeout: 5000 });
  return u;
}
const abas = () => screen.getAllByRole('tab').map((t) => t.textContent);
const pilulas = () => within(screen.getByRole('navigation', { name: 'Categorias' }));
const lote = () => within(screen.getByRole('group', { name: 'Ações em lote' }));

/** Uma receita nova pronta, sem nada ligado a ela. */
async function receitaNova(repos: Repositorios, titulo: string, categoria = 'Sobremesas') {
  const insumo = (await repos.insumos.listar()).find((i) => i.nome === 'Chocolate do teste')
    ?? (await repos.insumos.salvar({ categoria: 'Teste', alertaQuando: 'atingir', fc: 1, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 }));
  return repos.receitas.criar({ titulo, categoria, componentes: [{ tipo: 'insumo', id: insumo.id, quantidade: 100, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } });
}

/** O servidor de mentira de `/api/produtos-festasalva*` e de `/api/nossos-modelos*`. */
function servidor() {
  const pedidos: { endereco: string; corpo?: { ids: string[] } }[] = [];
  const copiadas = new Set(['r-torta']);
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown) => new Response(JSON.stringify(dados), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/nossos-modelos/receitas/copiar') (corpo.ids as string[]).forEach((id) => copiadas.add(id));
    if (endereco === '/api/nossos-modelos')
      return json({
        regra3: false,
        produtos: [],
        receitas: [
          { id: 'r-torta', titulo: 'Massa de torta', categoria: 'Tortas', noBuffet: copiadas.has('r-torta') },
          { id: 'r-salada', titulo: 'Molho da salada', categoria: 'Saladas', noBuffet: copiadas.has('r-salada') },
        ],
      });
    if (endereco.startsWith('/api/produtos-festasalva'))
      return json({
        produtos: [
          { id: 'torta', nome: 'Torta de frango', categoria: 'Tortas', noCardapio: true },
          { id: 'salada', nome: 'Salada de grãos', categoria: 'Saladas', noCardapio: false, preco: 42 },
        ],
      });
    return json({ erro: 'Endereço não encontrado' });
  });
  return { fetch, pedidos };
}

describe('"Produtos Festa salva" e "Receitas Festa salva" (as abas)', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('os nomes das abas em outro buffet; no Regra 3 elas não aparecem', async () => {
    await abrir('/adm/produtos', OUTRO_BUFFET);
    expect(abas()).toEqual(['Na vitrine', 'Meus produtos', 'Produtos Festa salva']);
  });

  it('em Receitas, "Receitas Festa salva"; no Regra 3, só "Minhas receitas"', async () => {
    await abrir('/adm/receitas', OUTRO_BUFFET);
    expect(abas()).toEqual(['Minhas receitas', 'Receitas Festa salva']);
  });

  it('o painel: a busca na barra do alto com "Marcar todos", a contagem, "Excluir" e "Importar"; a lista por categoria, com a marca na linha da cópia', async () => {
    // a cópia da "Torta de frango" do Regra 3 (id "torta" lá)
    const repos = criarRepositoriosLocais(localStorage);
    const produtos = (await repos.produtos.listar()).map((p) => (p.id === 'torta-mousse-de-alho-poro' ? { ...p, origemNoRegra3: 'torta' } : p));
    localStorage.setItem('encomendas:produtos', JSON.stringify(produtos));
    const u = await abrir('/adm/produtos', OUTRO_BUFFET, criarRepositoriosLocais(localStorage));
    await u.click(screen.getByRole('tab', { name: 'Produtos Festa salva' }));
    const barra = within(await screen.findByRole('toolbar', { name: 'Produtos Festa salva' }));
    expect(barra.getByRole('searchbox', { name: 'Buscar produto' })).toBeInTheDocument();
    expect(barra.getByLabelText('Marcar todos')).toBeInTheDocument();
    expect(barra.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(barra.getByRole('button', { name: 'Excluir' })).toBeDisabled();
    expect(barra.getByRole('button', { name: 'Importar' })).toBeDisabled();
    await u.click(screen.getByLabelText('Salada de grãos (Saladas)'));
    expect(barra.getByText('1 selecionado')).toBeInTheDocument();
    expect(barra.getByRole('button', { name: 'Importar' })).toBeEnabled();

    const lista = screen.getByRole('list', { name: 'Produtos Festa salva' });
    const tortas = within(lista).getByRole('region', { name: 'Tortas' });
    expect(within(tortas).getByRole('button', { name: 'Já no seu cardápio' })).toBeInTheDocument();
    expect(within(tortas).getByText(/R\$/)).toBeInTheDocument();
    const saladas = within(lista).getByRole('region', { name: 'Saladas' });
    expect(within(saladas).queryByText('Já no seu cardápio')).toBeNull();
    // antes de importar: o preço da vitrine do Regra 3, e nenhuma foto em linha nenhuma (10/11/2026)
    expect(within(saladas).getByText('R$ 42,00')).toBeInTheDocument();
    expect(lista.querySelector('img, .lucide-utensils-crossed')).toBeNull();
  });
});

describe('Produtos: as pílulas de categoria', () => {
  it('"Todas" e uma por categoria da aba; filtra a lista; ao trocar de aba volta a "Todas"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const u = await abrir('/adm/produtos', {}, repos);
    const categorias = [...new Set((await repos.produtos.listar()).map((p) => p.categoria))];
    expect(categorias.length).toBeGreaterThan(1);
    const nomes = pilulas()
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(nomes[0]).toBe('Todas');
    expect([...nomes.slice(1)].sort()).toEqual([...categorias].sort());
    expect(pilulas().getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');

    const [primeira, segunda] = categorias;
    await u.click(pilulas().getByRole('button', { name: primeira }));
    expect(screen.getByRole('region', { name: primeira })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: segunda })).toBeNull();

    await u.click(screen.getByRole('tab', { name: 'Na vitrine' }));
    expect(pilulas().getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Receitas: a seleção e as ações em lote', () => {
  it('a barra da seleção: "Selecionar todos os visíveis", a contagem e "Limpar seleção"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const u = await abrir('/adm/receitas', {}, repos);
    expect(await screen.findByText('Nenhum selecionado')).toBeInTheDocument();
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'torta de limao');
    await u.click(screen.getByLabelText('Selecionar todos os visíveis'));
    const marcadas = screen.getAllByRole('checkbox', { name: /^Selecionar (?!todos)/ }).filter((c) => (c as HTMLInputElement).checked);
    expect(marcadas.length).toBeGreaterThan(0);
    expect(screen.getByText(marcadas.length === 1 ? '1 selecionado' : `${marcadas.length} selecionados`)).toBeInTheDocument();
    await u.click(lote().getByRole('button', { name: 'Limpar seleção' }));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('"Excluir": pergunta antes; a receita ligada a um produto fica, com o motivo de sempre; a outra sai', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const livre = await receitaNova(repos, 'Brigadeiro do teste');
    const presa = await receitaNova(repos, 'Beijinho do teste');
    const torta = (await repos.produtos.listar()).find((p) => p.id === ID_DA_TORTA)!;
    await repos.produtos.salvar({ ...torta, receitaId: presa.id });
    const u = await abrir('/adm/receitas', {}, repos);
    await u.click(await screen.findByLabelText('Selecionar Brigadeiro do teste'));
    await u.click(screen.getByLabelText('Selecionar Beijinho do teste'));
    await u.click(lote().getByRole('button', { name: 'Excluir' }));

    let janela = await screen.findByRole('dialog', { name: 'Excluir as receitas selecionadas?' });
    const motivo = mensagemDaReceitaEmUso([`${torta.nome} (produto)`]);
    expect(await within(janela).findByText(motivo)).toBeInTheDocument();
    expect(within(janela).getByText('Não dá para desfazer.')).toBeInTheDocument();
    // cancelar não apaga nada
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect((await repos.receitas.listar()).some((r) => r.id === livre.id)).toBe(true);

    await u.click(lote().getByRole('button', { name: 'Excluir' }));
    janela = await screen.findByRole('dialog', { name: 'Excluir as receitas selecionadas?' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    await u.click(excluir);
    janela = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(within(within(janela).getByText('Brigadeiro do teste').closest('li')!).getByText('Receita excluída.')).toBeInTheDocument();
    expect(within(within(janela).getByText('Beijinho do teste').closest('li')!).getByText(motivo)).toBeInTheDocument();
    const depois = await repos.receitas.listar();
    expect(depois.some((r) => r.id === livre.id)).toBe(false);
    expect(depois.some((r) => r.id === presa.id)).toBe(true);
    await u.click(within(janela).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /Brigadeiro do teste/ })).toBeNull());
    expect(screen.getByRole('link', { name: /Beijinho do teste/ })).toBeInTheDocument();
  });

  it('com uma só, a janela pergunta como a receita sozinha', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await receitaNova(repos, 'Brigadeiro do teste');
    const u = await abrir('/adm/receitas', {}, repos);
    await u.click(await screen.findByLabelText('Selecionar Brigadeiro do teste'));
    await u.click(lote().getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' })).toBeInTheDocument();
  });

  it('"Trocar categoria": escolhe uma das categorias e vale para todas as selecionadas', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const a = await receitaNova(repos, 'Brigadeiro do teste');
    const b = await receitaNova(repos, 'Beijinho do teste');
    const u = await abrir('/adm/receitas', {}, repos);
    await u.click(await screen.findByLabelText('Selecionar Brigadeiro do teste'));
    await u.click(screen.getByLabelText('Selecionar Beijinho do teste'));
    await u.click(lote().getByRole('button', { name: 'Trocar categoria' }));
    const janela = await screen.findByRole('dialog', { name: 'Trocar categoria' });
    const salvar = within(janela).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    const seletor = within(janela).getByLabelText('Categoria');
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha a categoria', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    await u.selectOptions(seletor, 'Saladas');
    await u.click(salvar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const depois = await repos.receitas.listar();
    expect(depois.filter((r) => r.id === a.id || r.id === b.id).map((r) => r.categoria)).toEqual(['Saladas', 'Saladas']);
    expect(within(await screen.findByRole('region', { name: 'Saladas' })).getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });
});

describe('Receitas Festa salva: copiar as receitas oferecidas', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('as oferecidas aparecem na lista; "Copiar para o meu buffet" leva as selecionadas que faltam (a já copiada fica de fora)', async () => {
    // a cópia da "Massa de torta" do Regra 3 (id "r-torta" lá)
    const repos = criarRepositoriosLocais(localStorage);
    const receitas = (await repos.receitas.listar()).map((r) => (r.id === 'torta-de-limao-e-merengue' ? { ...r, origemNoRegra3: 'r-torta' } : r));
    localStorage.setItem('encomendas:receitas', JSON.stringify(receitas));
    const copia = receitas.find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const u = await abrir('/adm/receitas', OUTRO_BUFFET, criarRepositoriosLocais(localStorage));
    await u.click(screen.getByRole('tab', { name: 'Receitas Festa salva' }));
    const secao = within(await screen.findByRole('region', { name: 'Receitas Festa salva' }));
    expect(await secao.findByText('Molho da salada')).toBeInTheDocument();
    // a já copiada é a receita do buffet (a linha leva até ela)
    expect(secao.getByRole('link', { name: new RegExp(copia.titulo) })).toBeInTheDocument();
    await u.click(secao.getByLabelText('Selecionar Molho da salada'));
    await u.click(secao.getByLabelText(`Selecionar ${copia.titulo}`));
    await u.click(lote().getByRole('button', { name: 'Copiar para o meu buffet' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/copiar')?.corpo).toEqual({ ids: ['r-salada'] }));
  });
});

describe('A barra do painel com o aviso amarelo da plataforma', () => {
  beforeEach(() => vi.stubGlobal('fetch', servidor().fetch));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('o aviso guarda a própria altura na página e a barra do painel fica logo abaixo dele', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-aviso-da-plataforma') ? 52 : 0;
    });
    const u = await abrir('/adm/produtos', OUTRO_BUFFET);
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--altura-do-aviso')).toBe('52px'));
    await u.click(screen.getByRole('tab', { name: 'Produtos Festa salva' }));
    const barra = await screen.findByRole('toolbar', { name: 'Produtos Festa salva' });
    expect(barra.parentElement!.className).toContain('top-[calc(4rem+var(--altura-do-aviso,0px))]');
  });

  it('sem o aviso (no Regra 3), a altura não fica guardada', async () => {
    await abrir('/adm/produtos');
    expect(document.documentElement.style.getPropertyValue('--altura-do-aviso')).toBe('');
  });
});
