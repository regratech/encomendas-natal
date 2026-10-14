import { describe, expect, it } from 'vitest';
import { calcularFicha, necessidadesDaReceita, validarReceita, type Cadastro } from './fichas';
import type { Insumo } from './insumos';
import type { Receita } from './produtos';

// Pedido da dona de 14/10/2026: "3 tomates" numa receita nova. O tomate é comprado por kg; a linha em "und" pede uma
// vez o peso de 1 unidade e o custo sai na hora (pelo Custo Líquido: preço × FC). Insumo comprado por unidade multiplica direto.
const insumo = (id: string, nome: string, dados: Partial<Insumo>): Insumo => ({
  id,
  nome,
  categoria: 'Teste',
  unidade: 'kg',
  precoPorEmbalagem: 8,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: true,
  saldo: 10,
  ...dados,
});
const tomate = insumo('tomate', 'Tomate', { fc: 1.25 }); // R$ 8 o kg, FC 1,25
const ovo = insumo('ovo', 'Ovo', { unidade: 'und', precoPorEmbalagem: 18, quantidadeNaEmbalagem: 30 }); // R$ 0,60 a unidade
const leite = insumo('leite', 'Leite', { unidade: 'L', precoPorEmbalagem: 5 });
const cadastro: Cadastro = { insumos: [tomate, ovo, leite], preparos: [], receitas: [] };
const receita = (componentes: Receita['componentes']): Receita => ({ id: 'molho', titulo: 'Molho', categoria: '', blocos: [], componentes, rendimento: { quantidade: 2, unidade: 'und' } });

describe('receita nova: custo da linha em unidades', () => {
  it('3 tomates de 150 g com o tomate por kg: 450 g × R$ 8/kg × FC 1,25 = R$ 4,50; o total e o custo por rendimento acompanham', () => {
    const ficha = calcularFicha(receita([{ tipo: 'insumo', id: 'tomate', quantidade: 3, unidade: 'und', pesoDaUnidade: 150 }]), cadastro);
    expect(ficha.erros).toEqual([]);
    expect(ficha.componentes[0].custo).toBeCloseTo(4.5, 9);
    expect(ficha.componentes[0].custoUnitario).toBeCloseTo(1.5, 9); // R$ por tomate
    expect(ficha.total).toBeCloseTo(4.5, 9);
    expect(ficha.custoPorRendimento).toBeCloseTo(2.25, 9);
  });

  it('em "und" sem o peso de 1 unidade, a linha pede o peso (nunca um palpite) e o total fica sem valor', () => {
    const ficha = calcularFicha(receita([{ tipo: 'insumo', id: 'tomate', quantidade: 3, unidade: 'und' }]), cadastro);
    expect(ficha.componentes[0]).toMatchObject({ custo: null, erro: 'Tomate: informe o peso de 1 unidade (g).' });
    expect(ficha.total).toBeNull();
    const doLeite = calcularFicha(receita([{ tipo: 'insumo', id: 'leite', quantidade: 2, unidade: 'und' }]), cadastro).componentes[0];
    expect(doLeite.erro).toBe('Leite: informe o volume de 1 unidade (ml).');
    expect(validarReceita(receita([{ tipo: 'insumo', id: 'tomate', quantidade: 3, unidade: 'und' }]), cadastro)).toContain('Tomate: informe o peso de 1 unidade (g).');
  });

  it('insumo comprado por unidade multiplica direto; em g ou kg o custo sai na hora, sem o peso', () => {
    const ficha = calcularFicha(
      receita([
        { tipo: 'insumo', id: 'ovo', quantidade: 3, unidade: 'und' },
        { tipo: 'insumo', id: 'tomate', quantidade: 200, unidade: 'g' },
      ]),
      cadastro,
    );
    expect(ficha.componentes[0].custo).toBeCloseTo(1.8, 9);
    expect(ficha.componentes[1].custo).toBeCloseTo(2, 9); // 0,2 kg × 8 × 1,25
  });

  it('do estoque e para as compras sai o peso: 3 × 150 g × FC 1,25 = 562,5 g de tomate', () => {
    const [n] = necessidadesDaReceita(receita([{ tipo: 'insumo', id: 'tomate', quantidade: 3, unidade: 'und', pesoDaUnidade: 150 }]), cadastro);
    expect(n).toMatchObject({ id: 'tomate', unidade: 'g' });
    expect(n.quantidade).toBeCloseTo(562.5, 9);
  });

  it('o peso de 1 unidade, quando vem, precisa ser maior que zero', () => {
    expect(validarReceita(receita([{ tipo: 'insumo', id: 'tomate', quantidade: 3, unidade: 'und', pesoDaUnidade: 0 }]), cadastro)).toContain(
      'O peso de 1 unidade precisa ser maior que zero.',
    );
  });
});
