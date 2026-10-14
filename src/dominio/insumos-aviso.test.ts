import { describe, expect, it } from 'vitest';
import { atualizarInsumo, avisoNaUnidade, estoqueMinimoPeloAviso, type Insumo } from './insumos';

const base = (extra: Partial<Insumo> & { id: string; nome: string }): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: false,
  saldo: 0,
  ...extra,
});
describe('a unidade do aviso do estoque (5.8)', () => {
  it('a quantidade digitada numa unidade da mesma medida vira a do insumo (500 g num insumo em kg = 0,5 kg)', () => {
    expect(estoqueMinimoPeloAviso(500, 'g', 'kg')).toBe(0.5);
    expect(estoqueMinimoPeloAviso(2, 'L', 'ml')).toBe(2000);
    expect(estoqueMinimoPeloAviso(3, 'und', 'und')).toBe(3);
    expect(() => estoqueMinimoPeloAviso(1, 'L', 'kg')).toThrow('Não dá para converter L em kg');
  });
  it('mostra o aviso na unidade escolhida; sem ela (ou de outra medida), na do insumo', () => {
    const farinha = base({
      id: 'f',
      nome: 'Farinha',
      unidade: 'kg',
      estoqueMinimo: 0.5,
      unidadeDoAviso: 'g',
    });
    expect(avisoNaUnidade(farinha)).toEqual({ quantidade: 500, unidade: 'g' });
    expect(avisoNaUnidade({ ...farinha, unidadeDoAviso: undefined })).toEqual({
      quantidade: 0.5,
      unidade: 'kg',
    });
    expect(avisoNaUnidade({ ...farinha, unidadeDoAviso: 'L' })).toEqual({
      quantidade: 0.5,
      unidade: 'kg',
    });
    expect(avisoNaUnidade({ ...farinha, estoqueMinimo: undefined })).toBeNull();
  });
  it('salvar o cadastro guarda a unidade do aviso só quando é da mesma medida', () => {
    const atual = base({ id: 'f', nome: 'Farinha', unidade: 'kg' });
    expect(
      atualizarInsumo(atual, {
        ...atual,
        estoqueMinimo: 0.5,
        unidadeDoAviso: 'g',
      }),
    ).toMatchObject({ estoqueMinimo: 0.5, unidadeDoAviso: 'g' });
    expect(
      atualizarInsumo(atual, {
        ...atual,
        estoqueMinimo: 0.5,
        unidadeDoAviso: 'L',
      }),
    ).not.toHaveProperty('unidadeDoAviso');
    expect(atualizarInsumo(atual, { ...atual, unidadeDoAviso: 'g' })).not.toHaveProperty('unidadeDoAviso');
  });
});
