import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import type { Movimentacao, Preparo } from './estoque';
import { custoDoPreparo, type Cadastro } from './fichas';
import { insumosDasReceitas, type Insumo } from './insumos';
import type { Pedido } from './pedidos';
import {
  consolidar,
  custoMedio,
  demandaDosPreparos,
  necessidadesDoProduto,
  necessidadesParaProduzir,
  ondeOPreparoEUsado,
  planejarProducao,
  precisaProduzir,
  rendimentoDoPreparo,
  resumoDoPreparo,
} from './preparos';
import type { Receita } from './produtos';

/** Insumos de teste (sem FC: fator 1), com preço e saldo. */
const insumo = (id: string, unidade: Insumo['unidade'], preco: number, saldo: number): Insumo => ({
  id,
  nome: id[0].toUpperCase() + id.slice(1),
  categoria: 'Zeta',
  unidade,
  precoPorEmbalagem: preco,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: true,
  saldo,
});
const massa: Receita = {
  id: 'massa',
  titulo: 'Massa Base',
  categoria: 'Bases',
  blocos: [],
  componentes: [
    { tipo: 'insumo', id: 'farinha', quantidade: 500, unidade: 'g' },
    { tipo: 'insumo', id: 'manteiga', quantidade: 0.25, unidade: 'kg' },
    { tipo: 'insumo', id: 'ovo', quantidade: 2, unidade: 'und' },
  ],
  rendimento: { quantidade: 1, unidade: 'kg' },
};
const massaPronta: Preparo = { id: 'massa-pronta', nome: 'Massa Pronta', unidade: 'g', receitaId: 'massa', custoUnitario: 0, saldo: 0 };
function cadastro(saldos: { farinha?: number; manteiga?: number; ovo?: number } = {}): Cadastro {
  return {
    // farinha R$ 20/kg em kg; manteiga R$ 40/kg; ovo R$ 1/und
    insumos: [insumo('farinha', 'kg', 20, saldos.farinha ?? 10), insumo('manteiga', 'kg', 40, saldos.manteiga ?? 10), insumo('ovo', 'und', 1, saldos.ovo ?? 30)],
    preparos: [massaPronta],
    receitas: [massa],
  };
}

describe('preparo: receita, rendimento e o que produzir pede', () => {
  it('o rendimento vem da receita, na unidade do preparo (1 kg = 1000 g)', () => {
    expect(rendimentoDoPreparo(massaPronta, [massa])).toEqual({ quantidade: 1000, unidade: 'g' });
    expect(rendimentoDoPreparo({ ...massaPronta, unidade: 'L' }, [massa])).toBeNull(); // outra medida: sem rendimento
    expect(rendimentoDoPreparo({ ...massaPronta, receitaId: undefined }, [massa])).toBeNull();
  });
  it('produzir 2 vezes a receita pede o dobro de cada insumo; consolidar põe tudo na unidade do cadastro (g → kg)', () => {
    const c = cadastro();
    const linhas = consolidar(necessidadesParaProduzir(massaPronta, c, 2), c);
    expect(linhas.map((l) => [l.nome, l.quantidade, l.unidade])).toEqual([
      ['Farinha', 1, 'kg'],
      ['Manteiga', 0.5, 'kg'],
      ['Ovo', 4, 'und'],
    ]);
  });
});

describe('Produzir: planejado ≠ produzido, falta recusa, custo real', () => {
  it('o custo de 1 unidade é o custo dos insumos baixados ÷ o que de fato saiu (o rendimento menor encarece)', () => {
    const c = cadastro();
    // receita 1 vez: R$ 10 de farinha + R$ 10 de manteiga + R$ 2 de ovos = R$ 22, planejado 1000 g
    const comoPlanejado = planejarProducao({ preparoId: 'massa-pronta', vezes: 1, quantidadeProduzida: 1, unidade: 'kg', chaveDaOperacao: 'a' }, c);
    expect(comoPlanejado).toMatchObject({ planejado: 1000, produzido: 1000, custoTotal: 22 });
    expect(comoPlanejado.custoUnitario).toBeCloseTo(0.022, 12);
    const rendeuMenos = planejarProducao({ preparoId: 'massa-pronta', vezes: 1, quantidadeProduzida: 800, chaveDaOperacao: 'b' }, c);
    expect(rendeuMenos.custoTotal).toBe(22); // baixa o mesmo: a receita foi feita inteira
    expect(rendeuMenos.custoUnitario).toBeCloseTo(0.0275, 12); // R$ 22 ÷ 800 g
  });
  it('com falta no estoque, recusa e diz o que falta (nunca baixa mais que o saldo)', () => {
    const c = cadastro({ farinha: 0.3 });
    expect(() => planejarProducao({ preparoId: 'massa-pronta', vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'a' }, c)).toThrow(
      'Falta no estoque para produzir: Farinha (precisa 0,5 kg, tem 0,3 kg).',
    );
  });
  it('recusa quantidade produzida inválida, unidade de outra medida, vezes inválidas e preparo desativado', () => {
    const c = cadastro();
    const base = { preparoId: 'massa-pronta', chaveDaOperacao: 'x' };
    expect(() => planejarProducao({ ...base, quantidadeProduzida: 0 }, c)).toThrow('quantidade que de fato foi produzida');
    expect(() => planejarProducao({ ...base, quantidadeProduzida: 1, unidade: 'L' }, c)).toThrow('não combina');
    expect(() => planejarProducao({ ...base, quantidadeProduzida: 1, vezes: 0 }, c)).toThrow('quantas vezes');
    expect(() => planejarProducao({ ...base, quantidadeProduzida: 1 }, { ...c, preparos: [{ ...massaPronta, ativo: false }] })).toThrow('desativado');
  });
  it('preparo sem receita: nada é baixado (o custo é o registrado)', () => {
    const independente: Preparo = { id: 'creme', nome: 'Creme da Casa', unidade: 'kg', custoUnitario: 12, saldo: 0 };
    const plano = planejarProducao({ preparoId: 'creme', quantidadeProduzida: 2, chaveDaOperacao: 'c' }, { ...cadastro(), preparos: [independente] });
    expect(plano).toMatchObject({ baixas: [], produzido: 2, custoUnitario: null });
  });
  it('o custo médio do que fica guardado pondera o saldo de antes e a produção nova', () => {
    expect(custoMedio(0, 99, 1000, 0.02)).toBe(0.02);
    expect(custoMedio(1000, 0.02, 1000, 0.03)).toBeCloseTo(0.025, 12);
    expect(custoMedio(-5, 1, 10, 2)).toBe(2); // saldo negativo nunca entra na conta
  });
  it('quem consome o preparo paga o custo real guardado (os insumos dele não contam de novo)', () => {
    const c = cadastro();
    expect(custoDoPreparo(massaPronta, c)).toMatchObject({ origem: 'receita', custoUnitario: expect.closeTo(0.022, 12) });
    expect(custoDoPreparo({ ...massaPronta, custoReal: 0.0275 }, c)).toEqual({ custoUnitario: 0.0275, calculado: true, origem: 'producao' });
  });
});

describe('receita da planilha: preparos prontos no lugar dos insumos deles', () => {
  const torta = RECEITAS.find((r) => r.id === 'torta-de-limao-e-merengue')!;
  const produto = PRODUTOS_DA_PLANILHA.find((p) => p.receitaId === torta.id)!; // 1050 g por unidade
  const creme: Preparo = { id: 'creme-de-limao', nome: 'Creme de Limão Pronto', unidade: 'g', receitaId: torta.id, blocoDaReceita: 2, custoUnitario: 0, saldo: 0 };
  const insumos = insumosDasReceitas(RECEITAS);

  it('sem Preparo Pronto, o produto desce até os insumos de todos os preparos', () => {
    const { linhas } = necessidadesDoProduto(produto, 1, { insumos, preparos: [], receitas: RECEITAS });
    expect(linhas.some((l) => l.tipo === 'preparo')).toBe(false);
    expect(linhas.find((l) => l.nome === 'Leite condensado')?.quantidade).toBeCloseTo((750 * 1050) / 1800, 9);
  });
  it('com o Creme de Limão pronto, o produto pede o creme (em g) e não os insumos dele: nada conta duas vezes', () => {
    const { linhas } = necessidadesDoProduto(produto, 1, { insumos, preparos: [creme], receitas: RECEITAS });
    const doCreme = linhas.find((l) => l.tipo === 'preparo');
    expect(doCreme).toMatchObject({ id: 'creme-de-limao', unidade: 'g' });
    expect(doCreme!.quantidade).toBeCloseTo((1000 * 1050) / 1800, 9);
    expect(linhas.find((l) => l.nome === 'Leite condensado')).toBeUndefined();
    // os da base continuam (ela não tem preparo pronto)
    expect(linhas.find((l) => l.nome === 'Farinha de trigo')?.quantidade).toBeCloseTo((200 * 1050) / 1800, 9);
  });
  it('produzir o creme pede só as linhas dele; o rendimento é o peso do preparo da planilha', () => {
    const c = { insumos, preparos: [creme], receitas: RECEITAS };
    expect(rendimentoDoPreparo(creme, RECEITAS)).toEqual({ quantidade: 1000, unidade: 'g' });
    expect(necessidadesParaProduzir(creme, c, 0.5).map((l) => [l.nome, l.quantidade, l.unidade])).toEqual([
      ['Leite condensado', 375, 'g'],
      ['Limão tahiti sumo', 312.5, 'g'],
    ]);
    expect(ondeOPreparoEUsado(creme, RECEITAS, PRODUTOS_DA_PLANILHA)).toEqual([`Receita: ${torta.titulo}`, `Produto: ${produto.nome}`]);
  });
  it('demanda dos pedidos: só os em produção, menos as unidades que a cozinha já começou na etapa que usa o creme', () => {
    const c = { insumos, preparos: [creme], receitas: RECEITAS };
    const pedido = (id: string, extra: Partial<Pedido> = {}) =>
      ({
        id,
        numero: 1,
        itens: [{ produtoId: produto.id, nome: produto.nome, modo: 'unidades', quantidade: 3, precoAplicado: 1, valor: 3 }],
        situacaoDoPagamento: 'Confirmado',
        situacaoDaEntrega: 'A preparar',
        ...extra,
      }) as unknown as Pedido;
    const porUnidade = (1000 * 1050) / 1800;
    expect(demandaDosPreparos([pedido('a')], PRODUTOS_DA_PLANILHA, c, [])['creme-de-limao']).toBeCloseTo(3 * porUnidade, 6);
    // a montagem (bloco 0) de 1 unidade já começou: o creme dela já saiu do estoque
    const tarefas = [{ pedidoId: 'a', produtoId: produto.id, bloco: 0, unidades: 1, estado: 'Em Andamento' as const }];
    expect(demandaDosPreparos([pedido('a')], PRODUTOS_DA_PLANILHA, c, tarefas)['creme-de-limao']).toBeCloseTo(2 * porUnidade, 6);
    // pagamento não confirmado e pedido cancelado não contam
    expect(demandaDosPreparos([pedido('b', { situacaoDoPagamento: 'Aguardando pagamento' } as Partial<Pedido>)], PRODUTOS_DA_PLANILHA, c, [])).toEqual({});
  });
});

describe('precisa produzir', () => {
  it('abaixo da demanda ou do mínimo; a sugestão cobre os pedidos e mantém o mínimo', () => {
    expect(precisaProduzir({ saldo: 500, unidade: 'g' }, 0)).toEqual({ aProduzir: 0, motivos: [] });
    expect(precisaProduzir({ saldo: 500, unidade: 'g' }, 800)).toEqual({ aProduzir: 300, motivos: ['Pedidos Precisam de 800 g.'] });
    expect(precisaProduzir({ saldo: 200, unidade: 'g', estoqueMinimo: 500 }, 0)).toEqual({ aProduzir: 300, motivos: ['Abaixo do Mínimo (500 g).'] });
    expect(precisaProduzir({ saldo: 1000, unidade: 'g', estoqueMinimo: 500 }, 800).aProduzir).toBe(300);
  });
  it('o resumo soma produzido, consumido e perdido, convertendo a unidade', () => {
    const m = (tipo: Movimentacao['tipo'], quantidade: number, unidade: Movimentacao['unidade']) => ({ alvo: 'preparo', alvoId: 'massa-pronta', tipo, quantidade, unidade }) as Movimentacao;
    expect(resumoDoPreparo(massaPronta, [m('producao', 2, 'kg'), m('consumo', -500, 'g'), m('perda', -100, 'g'), m('ajuste', 50, 'g')])).toEqual({ produzido: 2000, consumido: 500, perdido: 100 });
  });
});
