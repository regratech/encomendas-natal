import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS, EMBALAGEM_DA_PLANILHA } from './index';

describe('semente da planilha', () => {
  it('tem os 14 produtos nas 5 categorias', () => {
    expect(PRODUTOS_DA_PLANILHA).toHaveLength(14);
    expect(new Set(PRODUTOS_DA_PLANILHA.map((p) => p.categoria)).size).toBe(5);
  });
  it('mantém os números da planilha', () => {
    const beef = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Beef Wellington')!;
    expect(beef).toMatchObject({ categoria: 'Pratos Principais', porPax: 1, pesoUnitario: 100, pesoReceita: 1900, custo: 261.11, percentualVenda: 70 });
    expect(PRODUTOS_DA_PLANILHA.every((p) => p.embalagemId === EMBALAGEM_DA_PLANILHA.id)).toBe(true);
  });
  it('liga cada produto à sua receita', () => {
    expect(RECEITAS).toHaveLength(14);
    for (const p of PRODUTOS_DA_PLANILHA) expect(RECEITAS.some((r) => r.id === p.receitaId)).toBe(true);
  });
});
