import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };
const ORIGEM_LIMAO = `2026-12-24::${LIMAO.produtoId}`;
const ORIGEM_ALHO = `2026-12-24::${ALHO.produtoId}`;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, quantidade: number, data?: string, produto = LIMAO) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: `ana${Math.random()}@ex.com`, senha: 'segredo1' });
  const extra: Partial<NovoPedido> = data ? { entrega: { tipo: 'entrega', data } } : {};
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ ...produto, modo: 'unidades', quantidade, precoAplicado: 100, valor: 100 * quantidade }],
    subtotal: 100 * quantidade,
    total: 100 * quantidade,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    ...extra,
  });
}

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

const produtoNaLista = (nome: RegExp) => within(screen.getByRole('list', { name: 'Produtos' })).getByRole('listitem', { name: nome });
/** Abre o produto (se fechado) e devolve a tabela de ingredientes necessários dele. */
async function ingredientesDe(u: Usuario, nome: RegExp) {
  await screen.findByRole('list', { name: 'Produtos' });
  const fechado = within(produtoNaLista(nome)).queryByRole('button', { expanded: false });
  if (fechado) await u.click(fechado);
  return within(produtoNaLista(nome)).getByRole('table', { name: /^Ingredientes necessários/ });
}
const linhaEm = (tabela: HTMLElement, nome: RegExp) => within(tabela).getByRole('row', { name: nome });
const linhaDaLista = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: nome });
const irPara = (u: Usuario, area: string) => u.click(within(screen.getByRole('navigation', { name: 'Áreas da administração' })).getByRole('link', { name: area }));

describe('ADM: Produção → Lista de compras (ingredientes dentro de cada produto)', () => {
  it('marcar Falta num produto põe na lista na hora; o mesmo ingrediente noutro produto soma num item só, com duas origens', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    // produto A (Limão, 2 tortas): estado padrão Disponível
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('116,7 g')).toBeInTheDocument();
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Na lista de compras')).toBeInTheDocument();
    expect(within(produtoNaLista(/Torta de Limão/)).getByText('1 em falta')).toBeInTheDocument();

    // produto B (Alho Poró) usa a mesma manteiga: lá continua Disponível até marcar
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    await u.click(within(alho).getByRole('checkbox', { name: 'Falta: manteiga sem sal' }));
    expect(await within(linhaEm(alho, /manteiga sem sal/i)).findByText('Na lista de compras')).toBeInTheDocument();

    // "Marcar todos" no produto A: a manteiga não duplica
    await u.click(within(produtoNaLista(/Torta de Limão/)).getByRole('button', { name: 'Marcar todos como faltando' }));
    expect(await within(linhaEm(limao, /Claras/)).findByText('Na lista de compras')).toBeInTheDocument();

    const manteiga = (await repos.compras.listar()).filter((i) => i.chave === 'manteiga sem sal');
    expect(manteiga).toHaveLength(1);
    expect(manteiga[0].partes.map((p) => p.origem)).toEqual([ORIGEM_LIMAO, ORIGEM_ALHO]);

    await u.click(screen.getByRole('link', { name: 'Ver lista de compras' }));
    expect(await screen.findByRole('heading', { name: 'Lista de compras', level: 1 })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).getAllByRole('row', { name: /manteiga sem sal/i })).toHaveLength(1);
    expect(within(linhaDaLista(/Manteiga sem sal/i)).getByText('263,7 g')).toBeInTheDocument();
    expect(
      await within(linhaDaLista(/Manteiga sem sal/i)).findByText('qui, 24/12 (Torta de Limão com Merengue Tostado - 20cm, Torta Mousse de Alho Poró)'),
    ).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('140 g')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('outra data soma no mesmo item, com a data dela', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-31');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(within(await ingredientesDe(u, /Torta de Limão/)).getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await within(linhaEm(await ingredientesDe(u, /Torta de Limão/), /Açúcar refinado/)).findByText('Na lista de compras')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Data'), '2026-12-31');
    const dia31 = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(dia31, /Açúcar refinado/)).getByText('Disponível')).toBeInTheDocument();
    await u.click(within(dia31).getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await within(linhaEm(dia31, /Açúcar refinado/)).findByText('Na lista de compras')).toBeInTheDocument();

    await irPara(u, 'Lista de compras');
    expect(within(await screen.findByRole('table', { name: 'Lista de compras' })).getAllByRole('row', { name: /Açúcar refinado/ })).toHaveLength(1);
    expect(within(linhaDaLista(/Açúcar refinado/)).getByText('840 g')).toBeInTheDocument();
    expect(await within(linhaDaLista(/Açúcar refinado/)).findByText(/^qui, 24\/12 \(Torta de Limão.*\) · qui, 31\/12 \(Torta de Limão.*\)$/)).toBeInTheDocument();
  });

  it('desmarcar num produto tira só a origem daquele produto', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 116.7 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'manteiga sem sal', unidade: 'g', quantidade: 147 }, ORIGEM_ALHO);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    const limao = await ingredientesDe(u, /Torta de Limão/);
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Disponível')).toBeInTheDocument();
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na lista de compras')).toBeInTheDocument();
    const lista = await repos.compras.listar();
    expect(lista).toHaveLength(1);
    expect(lista[0].partes.map((p) => [p.origem, p.quantidade])).toEqual([[ORIGEM_ALHO, 147]]);
  });

  it('remover da lista volta a Disponível em todos os produtos; ao reabrir, tudo continua igual', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 116.7 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'manteiga sem sal', unidade: 'g', quantidade: 147 }, ORIGEM_ALHO);
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    const { unmount } = renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);

    await screen.findByRole('table', { name: 'Lista de compras' });
    await u.click(screen.getByRole('button', { name: 'Remover Manteiga sem sal' }));
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).queryByText('Manteiga sem sal')).not.toBeInTheDocument();

    await irPara(u, 'Ingredientes');
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' })).not.toBeChecked();
    expect(within(linhaEm(limao, /Claras/)).getByText('Na lista de compras')).toBeInTheDocument();
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    unmount();

    // reabrir (outra montagem, mesmos dados guardados)
    renderizarApp('/adm/producao', { repositorios: criarRepositoriosLocais(localStorage) }); // a sessão do ADM continua
    const limaoDeNovo = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limaoDeNovo, /Claras/)).getByText('Na lista de compras')).toBeInTheDocument();
    expect(within(linhaEm(limaoDeNovo, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
  });

  it('dados antigos (origem só da data) continuam: valem em todos os produtos da data; desmarcar num produto mantém os outros', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    await criarPedido(repos, 1); // sem data
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 263.7 }, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 70 }, 'sem-data');
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);
    expect(within(await screen.findByRole('table', { name: 'Lista de compras' })).getByText('qui, 24/12')).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('Sem data')).toBeInTheDocument();

    await irPara(u, 'Ingredientes');
    const limao = await ingredientesDe(u, /Torta de Limão/);
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Na lista de compras')).toBeInTheDocument();
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na lista de compras')).toBeInTheDocument();

    // desmarcar no Limão: sai a marca do dia; o Alho Poró continua na lista, agora com a origem dele (147 g)
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Disponível')).toBeInTheDocument();
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na lista de compras')).toBeInTheDocument();
    const manteiga = (await repos.compras.listar()).find((i) => i.chave === 'manteiga sem sal');
    expect(manteiga?.partes.map((p) => [p.origem, Math.round(p.quantidade)])).toEqual([[ORIGEM_ALHO, 147]]);

    // "Sem data" antigo também continua
    await u.selectOptions(screen.getByLabelText('Data'), 'sem-data');
    const semData = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(semData, /Claras/)).getByText('Na lista de compras')).toBeInTheDocument();
  });

  it('falta marcada com o item fora da lista aparece como "Falta"; lista vazia avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    localStorage.setItem('encomendas:producao-faltas', JSON.stringify({ '2026-12-24': ['claras|g'] }));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Claras/)).getByText('Falta')).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Ver lista de compras' }));
    expect(await screen.findByText('Nenhum ingrediente na lista.')).toBeInTheDocument();
  });
});
