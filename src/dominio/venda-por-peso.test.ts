import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA as e, PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { itensDaComanda, pedidoProntoNaCozinha } from './comandas';
import { mensagemDoPedidoNovo } from './notificacoes';
import { montarItem, rotuloDaQuantidade, type ItemDoPedido, type Pedido } from './pedidos';
import { precoDoPeso, valorUnitario } from './precificacao';
import { ingredientesDoPedido, ingredientesParaComprar, itensDaProducao, produtosDaProducao, produtosDoPedido } from './producao';
import { apareceNaLoja, estaAVenda, menorPeso, PESOS_DE_VENDA, pesosDe, rotuloDoPeso, vendidoPorPeso, type Produto } from './produtos';
import { relatorio } from './relatorio';
import { composicaoDoPedido, novasTarefas, unidadesDoItem } from './tarefas';

const alho = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Torta Mousse de Alho Poró')!;
const LIMAO = PRODUTOS_DA_PLANILHA.find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
/** O limão vendido por peso, com a unidade de 500 g (a receita e a conta da produção são as dele). */
const LIMAO_POR_PESO: Produto = { ...LIMAO, pesoUnitario: 500, vendaPorPeso: { pesos: [1000, 500] } };

const informado = (preco: number, extra: Partial<Produto> = {}): Produto => ({
  ...alho,
  id: 'costela',
  nome: 'Costela',
  modoDePreco: 'informado',
  precoInformado: preco,
  pesoUnitario: 500,
  vendaPorPeso: { pesos: [500, 1000, 1500, 2000] },
  ...extra,
});

const itemDe = (p: Produto, quantidade: number, pesoEscolhido?: 500 | 1000 | 1500 | 2000): ItemDoPedido => ({
  produtoId: p.id,
  nome: p.nome,
  modo: 'unidades',
  quantidade,
  precoAplicado: 10,
  valor: 10 * quantidade,
  ...(pesoEscolhido ? { pesoEscolhido } : {}),
});

function pedido(itens: ItemDoPedido[], extra: Partial<Pedido> = {}): Pedido {
  return {
    id: 'p1',
    numero: 5400,
    contaId: 'c',
    criadoEm: '2026-12-01T12:00:00.000Z',
    itens,
    subtotal: 0,
    total: 0,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '1' },
    ...extra,
  };
}

describe('pesos de venda e rótulos', () => {
  it('os quatro pesos, com os rótulos da dona', () => {
    expect(PESOS_DE_VENDA).toEqual([500, 1000, 1500, 2000]);
    expect(PESOS_DE_VENDA.map(rotuloDoPeso)).toEqual(['500 g', '1 kg', '1,5 kg', '2 kg']);
  });
  it('produto sem a escolha nova é por unidade, como hoje', () => {
    expect(vendidoPorPeso(alho)).toBe(false);
    expect(pesosDe(alho)).toEqual([]);
    expect(menorPeso(alho)).toBeUndefined();
  });
  it('os pesos do produto saem em ordem, sem repetir e só os permitidos; o menor é o "pedido mínimo"', () => {
    const p = { ...alho, vendaPorPeso: { pesos: [2000, 1000, 2000, 750 as never] } } as Produto;
    expect(vendidoPorPeso(p)).toBe(true);
    expect(pesosDe(p)).toEqual([1000, 2000]);
    expect(menorPeso(p)).toBe(1000);
  });
});

describe('precoDoPeso', () => {
  it('é proporcional ao preço do kg (R$ 288,00 / kg)', () => {
    const p = informado(288);
    expect([500, 1000, 1500, 2000].map((g) => precoDoPeso(p, undefined, g as 500))).toEqual([144, 288, 432, 576]);
  });
  it('com preço calculado, o kg já inclui a embalagem, e os 500 g levam metade', () => {
    const p: Produto = { ...alho, pesoUnitario: 500, vendaPorPeso: { pesos: [500, 1000] } };
    const kg = valorUnitario(p, e);
    expect(kg).toBeGreaterThan(valorUnitario(p, undefined));
    expect(precoDoPeso(p, e, 1000)).toBe(Math.round(kg * 100) / 100);
    expect(precoDoPeso(p, e, 500)).toBe(Math.round((kg / 2) * 100) / 100);
  });
});

describe('montarItem por peso (Review Focus 1)', () => {
  it('o preço aplicado é o do peso, e o valor é preço × porções', () => {
    const p = informado(288);
    expect(montarItem(p, undefined, 'unidades', 2, 1500)).toEqual({
      produtoId: 'costela',
      nome: 'Costela',
      modo: 'unidades',
      quantidade: 2,
      pesoEscolhido: 1500,
      precoAplicado: 432,
      valor: 864,
    });
  });
  it('o preço do peso com o arredondamento em centavos (R$ 99,99 / kg, 500 g = R$ 50,00)', () => {
    const item = montarItem(informado(99.99), undefined, 'unidades', 3, 500);
    expect([item.precoAplicado, item.valor]).toEqual([50, 150]);
  });
  it('sem peso, como hoje (e o item não ganha o campo novo)', () => {
    const item = montarItem(alho, e, 'unidades', 2);
    expect(item).toMatchObject({ precoAplicado: 164.4, valor: 328.8, modo: 'unidades' });
    expect('pesoEscolhido' in item).toBe(false);
  });
});

describe('rotuloDaQuantidade', () => {
  it('o item por peso: "{quantidade} × {peso}"', () => {
    expect(rotuloDaQuantidade({ quantidade: 2, pesoEscolhido: 1000 })).toBe('2 × 1 kg');
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 1, pesoEscolhido: 1500 })).toBe('1 × 1,5 kg');
  });
  it('o item por unidade, como hoje', () => {
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 2 })).toBe('2 unidades');
    expect(rotuloDaQuantidade({ modo: 'pessoas', quantidade: 30 })).toBe('30 pessoas');
  });
});

describe('unidadesDoItem (Review Focus 3 e 4)', () => {
  it('2 × 1 kg de um produto de unidade 500 g são 4 unidades', () => {
    expect(unidadesDoItem(pedido([itemDe(LIMAO_POR_PESO, 2, 1000)]), LIMAO.id, LIMAO_POR_PESO)).toBe(4);
  });
  it('soma os pesos diferentes e os itens antigos do mesmo produto', () => {
    const p = pedido([itemDe(LIMAO_POR_PESO, 2, 1000), itemDe(LIMAO_POR_PESO, 1, 500), itemDe(LIMAO_POR_PESO, 3)]);
    expect(unidadesDoItem(p, LIMAO.id, LIMAO_POR_PESO)).toBe(4 + 1 + 3);
  });
  it('o pedido antigo (sem peso) de um produto que passou a ser por peso conta como antes', () => {
    const antigo = pedido([itemDe(LIMAO, 2)]);
    expect(unidadesDoItem(antigo, LIMAO.id, LIMAO_POR_PESO)).toBe(2);
    expect(unidadesDoItem(antigo, LIMAO.id)).toBe(2);
    expect(rotuloDaQuantidade(antigo.itens[0])).toBe('2 unidades');
  });
});

describe('produção com o item por peso', () => {
  const PRODUTOS = [LIMAO_POR_PESO];
  const p = pedido([itemDe(LIMAO_POR_PESO, 2, 1000)]);

  it('Ordem de produção: por pedido e por item, 4 unidades e os ingredientes de 4', () => {
    const de4 = ingredientesParaComprar({ [LIMAO.id]: 4 }, PRODUTOS, RECEITAS, {});
    expect(ingredientesDoPedido(p, PRODUTOS, RECEITAS, {})).toEqual(de4);
    expect(produtosDoPedido(p, PRODUTOS, RECEITAS, {})[0]).toMatchObject({ unidades: 4, ingredientes: de4 });
    const [item] = itensDaProducao([p], PRODUTOS, RECEITAS, {});
    expect(item).toMatchObject({ unidades: 4, pedidos: [{ pedidoId: 'p1', unidades: 4 }], ingredientes: de4 });
    expect(produtosDaProducao([p], PRODUTOS)[0].unidades).toBe(4);
  });
  it('o pedido antigo continua com as unidades dele na produção', () => {
    const antigo = pedido([itemDe(LIMAO, 2)]);
    expect(produtosDoPedido(antigo, PRODUTOS, RECEITAS, {})[0].unidades).toBe(2);
    expect(itensDaProducao([antigo], PRODUTOS, RECEITAS, {})[0].unidades).toBe(2);
  });
  it('comandas e tarefas: 4 unidades', () => {
    const [comanda] = itensDaComanda(p, PRODUTOS, RECEITAS, [], []);
    expect(comanda.unidades).toBe(4);
    expect(composicaoDoPedido(p, PRODUTOS, RECEITAS, [])[0].unidades).toBe(4);
    const t = novasTarefas(p, LIMAO_POR_PESO, RECEITAS.find((r) => r.id === LIMAO.receitaId), [], [{ bloco: 0, unidades: 4 }], { agora: '2026-12-01T12:00:00.000Z', id: () => 't1' });
    expect(t[0].unidades).toBe(4);
  });
  it('o pedido só fica pronto com as 4 unidades concluídas', () => {
    const tarefa = (unidades: number) => ({ pedidoId: 'p1', produtoId: LIMAO.id, bloco: 0, estado: 'Concluída' as const, unidades });
    expect(pedidoProntoNaCozinha(p, [tarefa(2)], PRODUTOS)).toBe(false);
    expect(pedidoProntoNaCozinha(p, [tarefa(4)], PRODUTOS)).toBe(true);
  });
});

describe('vitrine: o produto "Por peso" precisa do peso da unidade e de um peso', () => {
  it('sem peso da unidade, não aparece e não se vende', () => {
    const p = informado(288, { pesoUnitario: 0 });
    expect([apareceNaLoja(p), estaAVenda(p)]).toEqual([false, false]);
  });
  it('sem nenhum peso marcado, não aparece', () => {
    expect(apareceNaLoja(informado(288, { vendaPorPeso: { pesos: [] } }))).toBe(false);
  });
  it('com peso da unidade e pesos, aparece; o produto por unidade sem peso da unidade aparece como hoje', () => {
    expect([apareceNaLoja(informado(288)), estaAVenda(informado(288))]).toEqual([true, true]);
    const porUnidade = informado(288, { vendaPorPeso: undefined, pesoUnitario: 0 });
    expect(apareceNaLoja(porUnidade)).toBe(true);
  });
});

describe('textos com o item por peso', () => {
  it('o e-mail de pedido novo escreve "2 × 1 kg de Costela"', () => {
    const p = pedido([{ ...montarItem(informado(288), undefined, 'unidades', 2, 1000) }, itemDe(alho, 1)], { total: 586 });
    const { texto } = mensagemDoPedidoNovo(p, 'Buffet');
    expect(texto).toContain('Itens:\n2 × 1 kg de Costela\n1 x Torta Mousse de Alho Poró');
  });
  it('relatório: o item por peso soma em gramas, não em unidades', () => {
    const p = pedido([{ ...itemDe(informado(288), 2, 1000), valor: 576 }, { ...itemDe(informado(288), 1, 500), valor: 144 }]);
    const [linha] = relatorio([p], '2026-12-01', '2026-12-31').porProduto;
    expect(linha).toEqual({ produtoId: 'costela', nome: 'Costela', unidades: 0, pessoas: 0, gramas: 2500, valor: 720 });
  });
});
