import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };
const ORIGEM_LIMAO = `produto:${LIMAO.produtoId}`;
const ORIGEM_ALHO = `produto:${ALHO.produtoId}`;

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
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado', // só pedidos com pagamento confirmado entram na produção
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    ...extra,
  });
}

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

const produtoNaLista = (nome: RegExp) => within(screen.getByRole('list', { name: 'Produtos' })).getByRole('listitem', { name: nome });
/** A janela aberta do produto. */
const janela = () => screen.getByRole('dialog');
/** Fecha a janela do produto (o botão "Fechar" do rodapé), se houver uma aberta. */
async function fecharJanela(u: Usuario) {
  const aberta = screen.queryByRole('dialog');
  if (!aberta) return;
  const botoes = within(aberta).getAllByRole('button', { name: 'Fechar' });
  await u.click(botoes[botoes.length - 1]);
}
/** Abre a janela do produto (fechando a de outro, se aberta) e devolve a tabela de ingredientes necessários dele. */
async function ingredientesDe(u: Usuario, nome: RegExp) {
  const aberta = screen.queryByRole('dialog');
  if (aberta && !within(aberta).queryByRole('heading', { name: nome, level: 2 })) await fecharJanela(u);
  if (!screen.queryByRole('dialog')) {
    await screen.findByRole('list', { name: 'Produtos' });
    await u.click(within(produtoNaLista(nome)).getByRole('button'));
  }
  return within(await screen.findByRole('dialog')).getByRole('table', { name: /^Ingredientes Necessários/ });
}
const linhaEm = (tabela: HTMLElement, nome: RegExp) => within(tabela).getByRole('row', { name: nome });
const linhaDaLista = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de Compras' })).getByRole('row', { name: nome });
async function irPara(u: Usuario, area: string) {
  await fecharJanela(u);
  await u.click(within(screen.getByRole('navigation', { name: 'Áreas da Administração' })).getByRole('link', { name: new RegExp(`^${area}$`, 'i') })); // o menu escreve "Lista De Compras"
}

describe('ADM: Produção → Lista de compras (ingredientes na janela de cada produto)', () => {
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
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Na Lista de Compras')).toBeInTheDocument();
    await fecharJanela(u);
    expect(within(produtoNaLista(/Torta de Limão/)).getByText('1 em Falta')).toBeInTheDocument();

    // produto B (Alho Poró) usa a mesma manteiga: lá continua Disponível até marcar
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    await u.click(within(alho).getByRole('checkbox', { name: 'Falta: manteiga sem sal' }));
    expect(await within(linhaEm(alho, /manteiga sem sal/i)).findByText('Na Lista de Compras')).toBeInTheDocument();

    // "Marcar todos" no produto A: a manteiga não duplica
    const limaoDeNovo = await ingredientesDe(u, /Torta de Limão/);
    await u.click(within(janela()).getByRole('button', { name: 'Marcar Todos como Faltando' }));
    expect(await within(linhaEm(limaoDeNovo, /Claras/)).findByText('Na Lista de Compras')).toBeInTheDocument();
    await fecharJanela(u);

    const manteiga = (await repos.compras.listar()).filter((i) => i.chave === 'manteiga sem sal');
    expect(manteiga).toHaveLength(1);
    expect(manteiga[0].partes.map((p) => p.origem)).toEqual([ORIGEM_LIMAO, ORIGEM_ALHO]);

    await u.click(screen.getByRole('link', { name: 'Ver Lista de Compras' }));
    expect(await screen.findByRole('heading', { name: 'Lista de Compras', level: 1 })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Lista de Compras' })).getAllByRole('row', { name: /manteiga sem sal/i })).toHaveLength(1);
    expect(within(linhaDaLista(/Manteiga sem sal/i)).getByText('263,7 g')).toBeInTheDocument();
    expect(
      await within(linhaDaLista(/Manteiga sem sal/i)).findByText('Torta de Limão com Merengue Tostado - 20cm, Torta Mousse de Alho Poró'),
    ).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('140 g')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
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
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na Lista de Compras')).toBeInTheDocument();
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

    await screen.findByRole('table', { name: 'Lista de Compras' });
    await u.click(screen.getByRole('button', { name: 'Remover Manteiga sem sal' }));
    expect(within(screen.getByRole('table', { name: 'Lista de Compras' })).queryByText('Manteiga sem sal')).not.toBeInTheDocument();

    await irPara(u, 'Ordem de Produção');
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' })).not.toBeChecked();
    expect(within(linhaEm(limao, /Claras/)).getByText('Na Lista de Compras')).toBeInTheDocument();
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    unmount();

    // reabrir (outra montagem, mesmos dados guardados)
    renderizarApp('/adm/producao', { repositorios: criarRepositoriosLocais(localStorage) }); // a sessão do ADM continua
    const limaoDeNovo = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limaoDeNovo, /Claras/)).getByText('Na Lista de Compras')).toBeInTheDocument();
    expect(within(linhaEm(limaoDeNovo, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
  });

  it('dados antigos (origens com data) passam para a origem do produto; a marca só da data vale para todos; desmarcar num produto mantém os outros', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    localStorage.setItem(
      'encomendas:lista-de-compras',
      JSON.stringify([
        { chave: 'manteiga sem sal', nome: 'Manteiga sem sal', partes: [{ origem: '2026-12-24', unidade: 'g', quantidade: 263.7 }] },
        {
          chave: 'claras',
          nome: 'Claras',
          partes: [
            { origem: `2026-12-24::${LIMAO.produtoId}`, unidade: 'g', quantidade: 100 },
            { origem: `sem-data::${LIMAO.produtoId}`, unidade: 'g', quantidade: 40 },
          ],
        },
      ]),
    );
    localStorage.setItem(
      'encomendas:producao-faltas',
      JSON.stringify({ '2026-12-24': ['manteiga sem sal|g'], [`2026-12-24::${LIMAO.produtoId}`]: ['claras|g'], [`sem-data::${LIMAO.produtoId}`]: ['claras|g'] }),
    );
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);
    // a origem mostra só os nomes dos produtos; as duas partes antigas do Limão somam numa só
    await screen.findByRole('table', { name: 'Lista de Compras' });
    expect(within(linhaDaLista(/Claras/)).getByText('140 g')).toBeInTheDocument();
    expect(await within(linhaDaLista(/Claras/)).findByText('Torta de Limão com Merengue Tostado - 20cm')).toBeInTheDocument();
    expect(within(linhaDaLista(/Manteiga sem sal/)).getByText('263,7 g')).toBeInTheDocument();
    expect(screen.queryByText(/24\/12|Sem data/)).not.toBeInTheDocument();

    await irPara(u, 'Ordem de Produção');
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na Lista de Compras')).toBeInTheDocument();
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Claras/)).getByText('Na Lista de Compras')).toBeInTheDocument();
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Na Lista de Compras')).toBeInTheDocument();

    // desmarcar no Limão: sai a marca antiga; o Alho Poró continua na lista, agora com a origem dele (147 g)
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Disponível')).toBeInTheDocument();
    expect(within(linhaEm(await ingredientesDe(u, /Alho Poró/), /manteiga sem sal/i)).getByText('Na Lista de Compras')).toBeInTheDocument();
    const manteiga = (await repos.compras.listar()).find((i) => i.chave === 'manteiga sem sal');
    expect(manteiga?.partes.map((p) => [p.origem, Math.round(p.quantidade)])).toEqual([[ORIGEM_ALHO, 147]]);
    expect(JSON.parse(localStorage.getItem('encomendas:producao-faltas') ?? '{}')).toEqual({ [ORIGEM_LIMAO]: ['claras|g'], [ORIGEM_ALHO]: ['manteiga sem sal|g'] });
  });

  it('falta marcada com o item fora da lista aparece como "Falta"; lista vazia avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    localStorage.setItem('encomendas:producao-faltas', JSON.stringify({ [ORIGEM_LIMAO]: ['claras|g'] }));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(limao, /Claras/)).getByText('Falta')).toBeInTheDocument();
    await fecharJanela(u);
    await u.click(screen.getByRole('link', { name: 'Ver Lista de Compras' }));
    expect(await screen.findByText('Nenhum Ingrediente na Lista.')).toBeInTheDocument();
  });

  it('marcar como comprado: sai da lista, fica em "Comprados" (fechado) e na Produção aparece "Comprado"; não volta sozinho; desfazer devolve', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const limao = await ingredientesDe(u, /Torta de Limão/);
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Claras' }));
    expect(await within(linhaEm(limao, /Claras/)).findByText('Na Lista de Compras')).toBeInTheDocument();

    await irPara(u, 'Lista de compras');
    await screen.findByRole('table', { name: 'Lista de Compras' });
    await u.click(screen.getByRole('button', { name: 'Marcar como Comprado: Claras' }));
    expect(await screen.findByText('Nenhum Ingrediente na Lista.')).toBeInTheDocument();
    const comprados = screen.getByRole('button', { name: /Comprados/ });
    expect(comprados).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table', { name: 'Comprados' })).not.toBeInTheDocument();
    await u.click(comprados);
    expect(within(screen.getByRole('table', { name: 'Comprados' })).getByRole('row', { name: /Claras/ })).toHaveTextContent('140 g');

    // na Produção: "Comprado", marcado e travado; reabrir a página não traz de volta para a lista
    await irPara(u, 'Ordem de Produção');
    const depois = await ingredientesDe(u, /Torta de Limão/);
    expect(within(linhaEm(depois, /Claras/)).getByText('Comprado')).toHaveClass('text-success');
    expect(within(depois).getByRole('checkbox', { name: 'Falta: Claras' })).toBeChecked();
    expect(within(depois).getByRole('checkbox', { name: 'Falta: Claras' })).toBeDisabled();
    await fecharJanela(u);
    expect(within(produtoNaLista(/Torta de Limão/)).queryByText(/Em Falta/)).not.toBeInTheDocument();
    await irPara(u, 'Lista de compras');
    expect(await screen.findByText('Nenhum Ingrediente na Lista.')).toBeInTheDocument();

    // desfazer: volta inteiro para a lista e, na Produção, para "Na lista de compras"
    await u.click(screen.getByRole('button', { name: /Comprados/ }));
    await u.click(screen.getByRole('button', { name: 'Desfazer: Claras' }));
    expect(within(await screen.findByRole('table', { name: 'Lista de Compras' })).getByRole('row', { name: /Claras/ })).toHaveTextContent('140 g');
    expect(screen.queryByRole('button', { name: /Comprados/ })).not.toBeInTheDocument();
    await irPara(u, 'Ordem de Produção');
    expect(within(linhaEm(await ingredientesDe(u, /Torta de Limão/), /Claras/)).getByText('Na Lista de Compras')).toBeInTheDocument();
  });

  it('nova necessidade depois da compra: mais pedidos do mesmo produto ou outro produto voltam à lista só com o que falta', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 116.7 }, ORIGEM_LIMAO);
    await repos.compras.comprar('acucar refinado');
    await repos.compras.comprar('manteiga sem sal');
    // chega mais uma torta de limão (outra data, mas a produção não tem data)
    await criarPedido(repos, 1, '2026-12-31');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    // a linha marcada do Limão passa a pedir 840 g: entra só a diferença (280 g)
    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(await within(linhaEm(limao, /Açúcar refinado/)).findByText('Na Lista de Compras')).toBeInTheDocument();
    // o Alho Poró usa a mesma manteiga: marcar entra só a parte dele
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    await u.click(within(alho).getByRole('checkbox', { name: 'Falta: manteiga sem sal' }));
    expect(await within(linhaEm(alho, /manteiga sem sal/i)).findByText('Na Lista de Compras')).toBeInTheDocument();

    await irPara(u, 'Lista de compras');
    await screen.findByRole('table', { name: 'Lista de Compras' });
    expect(linhaDaLista(/Açúcar refinado/)).toHaveTextContent('280 g');
    expect(within(linhaDaLista(/Açúcar refinado/)).getByText('Torta de Limão com Merengue Tostado - 20cm')).toBeInTheDocument();
    // a manteiga pendente: o que falta do Limão (3ª torta) e a parte do Alho Poró
    expect(within(linhaDaLista(/manteiga sem sal/i)).getByText('Torta de Limão com Merengue Tostado - 20cm, Torta Mousse de Alho Poró')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /Comprados/ }));
    const comprados = screen.getByRole('table', { name: 'Comprados' });
    expect(within(comprados).getByRole('row', { name: /Açúcar refinado/ })).toHaveTextContent('560 g');
    expect(within(comprados).getByRole('row', { name: /Manteiga sem sal/i })).toHaveTextContent('116,7 g');
    const manteiga = (await repos.compras.listar()).find((i) => i.chave === 'manteiga sem sal');
    expect(manteiga?.partes.map((p) => [p.origem, Math.round(p.quantidade), p.comprada ? Math.round(p.comprada) : null])).toEqual([
      [ORIGEM_LIMAO, 175, 117],
      [ORIGEM_ALHO, 147, null],
    ]);
  });

  it('"Desmarcar todos" num produto desmarca só os dele, tira da lista só as origens dele e o comprado continua comprado', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-24', ALHO);
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    await repos.compras.comprar('claras');
    await repos.compras.adicionar({ nome: 'manteiga sem sal', unidade: 'g', quantidade: 147 }, ORIGEM_ALHO);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    const limao = await ingredientesDe(u, /Torta de Limão/);
    expect(within(janela()).queryByRole('button', { name: 'Desmarcar Todos' })).not.toBeInTheDocument();
    await u.click(within(janela()).getByRole('button', { name: 'Marcar Todos como Faltando' }));
    expect(await within(linhaEm(limao, /Açúcar refinado/)).findByText('Na Lista de Compras')).toBeInTheDocument();
    expect(within(janela()).queryByRole('button', { name: 'Marcar Todos como Faltando' })).not.toBeInTheDocument();

    await u.click(within(janela()).getByRole('button', { name: 'Desmarcar Todos' }));
    expect(await within(linhaEm(limao, /Açúcar refinado/)).findByText('Disponível')).toBeInTheDocument();
    expect(within(limao).getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).not.toBeChecked();
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(linhaEm(limao, /Claras/)).getByText('Comprado')).toBeInTheDocument();
    expect(within(janela()).queryByRole('button', { name: 'Desmarcar Todos' })).not.toBeInTheDocument();
    // o outro produto fica como estava
    const alho = await ingredientesDe(u, /Alho Poró/);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Na Lista de Compras')).toBeInTheDocument();
    expect(within(janela()).getByRole('button', { name: 'Desmarcar Todos' })).toBeInTheDocument();

    const lista = await repos.compras.listar();
    expect(lista.map((i) => [i.chave, i.partes.map((p) => [p.origem, Math.round(p.quantidade), p.comprada ?? null])])).toEqual([
      ['claras', [[ORIGEM_LIMAO, 140, 140]]],
      ['manteiga sem sal', [[ORIGEM_ALHO, 147, null]]],
    ]);
  });
});

describe('ADM: Produção e Lista de compras — impressão e falhas ao salvar', () => {
  it('Imprimir na Produção: um bloco só da impressão traz cada produto com os ingredientes (nome, quantidade, unidade e estado)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Produtos' });

    const impressa = screen.getByTestId('producao-impressa');
    expect(impressa).toHaveClass('hidden', 'print:block');
    expect(screen.getByRole('list', { name: 'Produtos' })).toHaveClass('print:hidden');
    expect(within(impressa).getByRole('heading', { name: LIMAO.nome })).toBeInTheDocument();
    const tabela = within(impressa).getByRole('table', { name: `Ingredientes de ${LIMAO.nome}` });
    expect(within(tabela).getByRole('row', { name: /Claras/ })).toHaveTextContent(/Claras\s*140 g\s*Na Lista de Compras/);
    expect(within(tabela).getByRole('row', { name: /Açúcar refinado/ })).toHaveTextContent(/Açúcar refinado\s*560 g\s*Disponível/);
  });

  it('o "crescer" automático que falha avisa e não tenta o mesmo de novo sem parar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 280 }, ORIGEM_LIMAO); // 2 tortas pedem 560 g
    // como no servidor, a resposta (com erro) demora um pouco
    const adicionar = vi.spyOn(repos.compras, 'adicionar').mockImplementation(() => new Promise((_, falhar) => setTimeout(() => falhar(new Error('sem conexão')), 20)));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    expect(await screen.findByText('Não Foi Possível Salvar.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300)); // tempo de sobra para as consultas voltarem e o efeito rodar de novo
    expect(adicionar).toHaveBeenCalledTimes(1);
  });

  it('Lista de compras: falha ao salvar avisa; no celular "Desfazer" é só o ícone, com nome', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, ORIGEM_LIMAO);
    await repos.compras.comprar('acucar refinado');
    vi.spyOn(repos.compras, 'comprar').mockRejectedValue(new Error('sem conexão'));
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);

    await u.click(await screen.findByRole('button', { name: 'Marcar como Comprado: Claras' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Salvar.');
    expect(linhaDaLista(/Claras/)).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: /Comprados/ }));
    const desfazer = screen.getByRole('button', { name: 'Desfazer: Açúcar refinado' });
    expect(desfazer).toHaveAttribute('title', 'Desfazer');
    expect(within(desfazer).getByText('Desfazer')).toHaveClass('hidden', 'sm:inline');
  });
});
