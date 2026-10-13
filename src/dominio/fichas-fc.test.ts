import { describe, expect, it } from 'vitest';
import { RECEITAS } from '@/dados/semente';
import type { Preparo } from './estoque';
import { calcularFicha, faltasDaReceita, necessidadesDaReceita, type Cadastro } from './fichas';
import { insumosDasReceitas, type Insumo } from './insumos';
import type { Receita } from './produtos';

// Decisão da dona em 13/10/2026: nas receitas novas a quantidade escrita é a LÍQUIDA (limpa, pronta para usar); o custo
// de cada insumo é pelo Custo Líquido (Preço De Compra × FC) e do estoque (e para as compras) sai a quantidade × FC.
const insumo = (id: string, nome: string, precoPorKg: number, saldo: number, fc?: number): Insumo => ({
  id,
  nome,
  categoria: 'Teste',
  unidade: 'kg',
  ...(fc !== undefined ? { fc } : {}),
  precoPorEmbalagem: precoPorKg,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: true,
  saldo,
});
const cebola = insumo('cebola', 'Cebola', 6.33, 1, 1.24);
const sal = insumo('sal', 'Sal', 3, 5); // sem FC no cadastro
const massa: Preparo = { id: 'massa', nome: 'Massa pronta', unidade: 'g', custoUnitario: 0.03, saldo: 100 };
const refogado: Receita = {
  id: 'refogado',
  titulo: 'Refogado',
  categoria: '',
  blocos: [],
  componentes: [
    { tipo: 'insumo', id: 'cebola', quantidade: 1, unidade: 'kg' },
    { tipo: 'insumo', id: 'sal', quantidade: 10, unidade: 'g' },
    { tipo: 'preparo', id: 'massa', quantidade: 200, unidade: 'g' },
  ],
  rendimento: { quantidade: 1, unidade: 'kg' },
};
const cadastro: Cadastro = { insumos: [cebola, sal], preparos: [massa], receitas: [refogado] };

describe('Fator De Correção nas receitas novas', () => {
  it('1 kg de um insumo a R$ 6,33 por kg com FC 1,24 custa 6,33 × 1,24 na receita (R$ 7,85)', () => {
    const [daCebola, doSal, daMassa] = calcularFicha(refogado, cadastro).componentes;
    expect(daCebola.custo).toBeCloseTo(6.33 * 1.24, 9);
    expect(daCebola.custo!.toFixed(2)).toBe('7.85');
    expect(daCebola.custoUnitario).toBeCloseTo(7.8492, 9);
    expect(daCebola.semFC).toBeUndefined();
    // insumo sem FC no cadastro: fator 1, com a marca "Sem FC"
    expect(doSal.custo).toBeCloseTo(0.03, 9);
    expect(doSal.semFC).toBe(true);
    // preparo pronto não tem FC: nada muda
    expect(daMassa.custo).toBeCloseTo(6, 9);
    expect(daMassa.semFC).toBeUndefined();
    expect(calcularFicha(refogado, cadastro).total).toBeCloseTo(7.8492 + 0.03 + 6, 9);
  });

  it('o que sai do estoque (e vai para as compras) é a quantidade da receita × FC: 1 kg líquido pede 1,24 kg', () => {
    const pede = necessidadesDaReceita(refogado, cadastro);
    expect(pede.map((n) => [n.nome, n.unidade])).toEqual([['Cebola', 'kg'], ['Sal', 'g'], ['Massa pronta', 'g']]);
    expect(pede[0].quantidade).toBeCloseTo(1.24, 9);
    expect(pede[1].quantidade).toBe(10); // sem FC: fator 1
    expect(pede[2].quantidade).toBe(200); // preparo pronto: sem FC
    expect(necessidadesDaReceita(refogado, cadastro, 2)[0].quantidade).toBeCloseTo(2.48, 9);
    const daCebola = faltasDaReceita(refogado, cadastro).find((f) => f.id === 'cebola')!;
    expect(daCebola.quantidade).toBeCloseTo(1.24, 9);
    expect(daCebola.saldo).toBe(1);
    expect(daCebola.falta).toBeCloseTo(0.24, 9);
  });

  it('as receitas da planilha (que já trazem o FC em cada linha) não mudam com o FC do cadastro', () => {
    const insumos = insumosDasReceitas(RECEITAS);
    const comFC = insumos.map((i) => ({ ...i, fc: 2 }));
    for (const r of RECEITAS)
      expect(necessidadesDaReceita(r, { insumos: comFC, preparos: [], receitas: RECEITAS })).toEqual(necessidadesDaReceita(r, { insumos, preparos: [], receitas: RECEITAS }));
  });
});
