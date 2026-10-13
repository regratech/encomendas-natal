import { describe, expect, it } from 'vitest';
import {
  ajusteParaSaldo,
  aplicarMovimentacao,
  MENSAGEM_SALDO_INSUFICIENTE,
  MENSAGEM_SEM_RESPONSAVEL,
  movimentacoesDoAlvo,
  saldoPelasMovimentacoes,
  validarPreparo,
  type Movimentacao,
  type NovaMovimentacao,
  type SaldoDoAlvo,
} from './estoque';
import { ErroDeUnidade } from './insumos';

/** Um estoque de um insumo só, em memória: lança e guarda o histórico e o saldo. */
function estoque(inicial: SaldoDoAlvo = { saldo: 0, unidade: 'g' }) {
  let atual = inicial;
  const historico: Movimentacao[] = [];
  let n = 0;
  return {
    historico,
    saldo: () => atual.saldo,
    lancar(nova: Partial<NovaMovimentacao> & Pick<NovaMovimentacao, 'tipo' | 'quantidade'>) {
      const completa: NovaMovimentacao = { alvo: 'insumo', alvoId: 'farinha', chaveDaOperacao: `op-${n + 1}`, ...nova };
      const { movimentacao, saldo, repetida } = aplicarMovimentacao(atual, historico, completa, { id: `m${n + 1}`, data: `2026-10-13T10:00:0${n}.000Z`, custoUnitario: 0.02 });
      if (!repetida) {
        n++;
        historico.push(movimentacao);
        atual = { ...atual, saldo };
      }
      return movimentacao;
    },
  };
}

describe('movimentações do estoque', () => {
  it('compra entra, consumo sai, e cada movimentação guarda o saldo depois e o retrato do custo', () => {
    const e = estoque();
    const compra = e.lancar({ tipo: 'compra', quantidade: 5, unidade: 'kg', origem: 'compra:farinha de trigo' });
    expect(compra).toMatchObject({ tipo: 'compra', quantidade: 5, unidade: 'kg', saldoDepois: 5000, unidadeDoSaldo: 'g', custoUnitario: 0.02, origem: 'compra:farinha de trigo', responsavel: '' });
    const consumo = e.lancar({ tipo: 'consumo', quantidade: 1200, origem: 'receita:torta' });
    expect(consumo).toMatchObject({ quantidade: -1200, unidade: 'g', saldoDepois: 3800 });
    expect(e.saldo()).toBe(3800);
  });
  it('o saldo é sempre a soma das movimentações (histórico íntegro)', () => {
    const e = estoque();
    e.lancar({ tipo: 'compra', quantidade: 2, unidade: 'kg' });
    e.lancar({ tipo: 'perda', quantidade: 150, responsavel: 'Ana' });
    e.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 30, responsavel: 'Ana' });
    e.lancar({ tipo: 'consumo', quantidade: 0.5, unidade: 'kg' });
    expect(e.saldo()).toBe(1380);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'g')).toBeCloseTo(1380, 9);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'kg')).toBeCloseTo(1.38, 9);
    expect(e.historico.map((m) => m.saldoDepois)).toEqual([2000, 1850, 1880, 1380]);
    expect(movimentacoesDoAlvo(e.historico, 'insumo', 'outro')).toEqual([]);
    expect(saldoPelasMovimentacoes(e.historico, 'preparo', 'farinha', 'g')).toBe(0); // estoques separados
  });
  it('a mesma chave de operação nunca lança duas vezes', () => {
    const e = estoque();
    const primeira = e.lancar({ tipo: 'compra', quantidade: 1000, chaveDaOperacao: 'compra:farinha:1' });
    const repetida = e.lancar({ tipo: 'compra', quantidade: 1000, chaveDaOperacao: 'compra:farinha:1' });
    expect(repetida).toBe(primeira);
    expect(e.saldo()).toBe(1000);
    expect(e.historico).toHaveLength(1);
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, chaveDaOperacao: '  ' })).toThrow('chave da operação');
  });
  it('saída maior que o saldo é recusada: não existe saldo negativo', () => {
    const e = estoque({ saldo: 100, unidade: 'g' });
    expect(() => e.lancar({ tipo: 'consumo', quantidade: 101 })).toThrow(MENSAGEM_SALDO_INSUFICIENTE);
    expect(() => e.lancar({ tipo: 'perda', quantidade: 1, unidade: 'kg', responsavel: 'Ana' })).toThrow(MENSAGEM_SALDO_INSUFICIENTE);
    expect(() => e.lancar({ tipo: 'ajuste', sentido: 'saida', quantidade: 500, responsavel: 'Ana' })).toThrow(MENSAGEM_SALDO_INSUFICIENTE);
    expect(e.saldo()).toBe(100);
    expect(e.lancar({ tipo: 'consumo', quantidade: 0.1, unidade: 'kg' }).saldoDepois).toBe(0); // sair o saldo inteiro pode
    expect(e.historico).toHaveLength(1);
  });
  it('ajuste e perda exigem o nome do responsável; o ajuste também diz o sentido', () => {
    const e = estoque({ saldo: 100, unidade: 'g' });
    expect(() => e.lancar({ tipo: 'perda', quantidade: 10 })).toThrow(MENSAGEM_SEM_RESPONSAVEL);
    expect(() => e.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 10, responsavel: '   ' })).toThrow(MENSAGEM_SEM_RESPONSAVEL);
    expect(() => e.lancar({ tipo: 'ajuste', quantidade: 10, responsavel: 'Ana' })).toThrow('entrada ou uma saída');
    expect(e.lancar({ tipo: 'perda', quantidade: 10, responsavel: ' Ana ', observacao: ' caiu ' })).toMatchObject({ responsavel: 'Ana', quantidade: -10, observacao: 'caiu' });
    expect(e.historico).toHaveLength(1);
  });
  it('recusa quantidade que não é positiva e unidade de outra grandeza', () => {
    const e = estoque();
    for (const quantidade of [0, -5, Number.NaN]) expect(() => e.lancar({ tipo: 'compra', quantidade })).toThrow('maior que zero');
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, unidade: 'L' })).toThrow(ErroDeUnidade);
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, custoUnitario: -1 })).toThrow('custo não pode ser negativo');
    expect(e.historico).toEqual([]);
  });
  it('o custo informado na movimentação vale como retrato; origem vazia é "manual"', () => {
    const e = estoque();
    expect(e.lancar({ tipo: 'compra', quantidade: 1000, custoUnitario: 0.025 })).toMatchObject({ custoUnitario: 0.025, origem: 'manual' });
  });
  it('ajuste para o saldo contado', () => {
    expect(ajusteParaSaldo(100, 130)).toEqual({ sentido: 'entrada', quantidade: 30 });
    expect(ajusteParaSaldo(100, 40)).toEqual({ sentido: 'saida', quantidade: 60 });
    expect(ajusteParaSaldo(100, 100)).toBeNull();
  });
});

describe('preparo pronto', () => {
  it('exige nome e unidade, recusa custo negativo e nome repetido', () => {
    expect(validarPreparo({ nome: 'Massa doce', unidade: 'g' })).toEqual([]);
    expect(validarPreparo({ nome: '', unidade: 'g' })).toContain('Informe o nome.');
    expect(validarPreparo({ nome: 'Massa', unidade: 'pote' as never })).toContain('Informe a unidade (g, kg, ml, L ou und).');
    expect(validarPreparo({ nome: 'Massa', unidade: 'g', custoUnitario: -1 })).toContain('O custo não pode ser negativo.');
    expect(validarPreparo({ nome: 'massa DOCE', unidade: 'g' }, [{ id: 'massa-doce', nome: 'Massa doce' }])).toContain('Já existe um preparo pronto com esse nome.');
    expect(validarPreparo({ id: 'massa-doce', nome: 'Massa doce', unidade: 'g' }, [{ id: 'massa-doce', nome: 'Massa doce' }])).toEqual([]);
  });
});
