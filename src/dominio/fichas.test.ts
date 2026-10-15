import { describe, expect, it } from 'vitest';
import { RECEITAS } from '@/dados/semente';
import { calcularReceita } from './custos';
import type { Preparo } from './estoque';
import { calcularFicha, custoDoPreparo, ehReceitaNova, faltasDaReceita, necessidadesDaReceita, validarReceita, type Cadastro } from './fichas';
import { insumoPeloNome, insumosDasReceitas, type Insumo } from './insumos';
import type { Receita } from './produtos';

const insumo = (id: string, nome: string, unidade: Insumo['unidade'], precoPorEmbalagem: number, quantidadeNaEmbalagem: number, saldo = 0): Insumo => ({
  id,
  nome,
  categoria: 'Teste',
  unidade,
  precoPorEmbalagem,
  quantidadeNaEmbalagem,
  alertaQuando: 'atingir',
  precoDefinido: true,
  saldo,
});
const farinha = insumo('farinha', 'Farinha', 'g', 20, 1000, 400); // R$ 0,02/g
const leite = insumo('leite', 'Leite', 'L', 6, 1, 2); // R$ 6/L
const ovo = insumo('ovo', 'Ovo', 'und', 18, 12, 6); // R$ 1,50/und
const massa: Preparo = { id: 'massa', nome: 'Massa pronta', unidade: 'g', custoUnitario: 0.03, saldo: 100 }; // custo registrado

const bolo: Receita = {
  id: 'bolo',
  titulo: 'Bolo',
  categoria: 'Sobremesas',
  blocos: [],
  descricao: 'Bolo simples',
  componentes: [
    { tipo: 'insumo', id: 'farinha', quantidade: 0.5, unidade: 'kg' }, // 500 g → R$ 10,00
    { tipo: 'insumo', id: 'leite', quantidade: 250, unidade: 'ml' }, // 0,25 L → R$ 1,50
    { tipo: 'insumo', id: 'ovo', quantidade: 3, unidade: 'und' }, // R$ 4,50
    { tipo: 'preparo', id: 'massa', quantidade: 200, unidade: 'g' }, // R$ 6,00
  ],
  rendimento: { quantidade: 10, unidade: 'und' },
};
const cadastro: Cadastro = { insumos: [farinha, leite, ovo], preparos: [massa], receitas: [bolo] };

describe('ficha técnica da receita nova', () => {
  it('custo de cada componente, total e custo por unidade do rendimento', () => {
    const ficha = calcularFicha(bolo, cadastro);
    expect(ficha.componentes.map((c) => [c.nome, c.custo])).toEqual([
      ['Farinha', expect.closeTo(10, 9)],
      ['Leite', expect.closeTo(1.5, 9)],
      ['Ovo', expect.closeTo(4.5, 9)],
      ['Massa pronta', expect.closeTo(6, 9)],
    ]);
    expect(ficha.componentes[0].custoUnitario).toBeCloseTo(20, 9); // R$ por kg, a unidade usada na receita
    expect(ficha.total).toBeCloseTo(22, 9);
    expect(ficha.custoPorRendimento).toBeCloseTo(2.2, 9);
    expect(ficha.erros).toEqual([]);
    expect(ehReceitaNova(bolo)).toBe(true);
    expect(ehReceitaNova(RECEITAS[0])).toBe(false);
  });
  it('o custo acompanha o preço do insumo', () => {
    const maisCaro: Cadastro = { ...cadastro, insumos: [{ ...farinha, precoPorEmbalagem: 30 }, leite, ovo] };
    expect(calcularFicha(bolo, maisCaro).total).toBeCloseTo(27, 9);
    expect(calcularFicha(bolo, maisCaro).custoPorRendimento).toBeCloseTo(2.7, 9);
  });
  it('unidade de outra grandeza é erro: o componente fica sem custo e o total não é somado', () => {
    const errada: Receita = { ...bolo, componentes: [...bolo.componentes!, { tipo: 'insumo', id: 'farinha', quantidade: 100, unidade: 'ml' }] };
    const ficha = calcularFicha(errada, cadastro);
    expect(ficha.total).toBeNull();
    expect(ficha.custoPorRendimento).toBeNull();
    expect(ficha.componentes[4]).toMatchObject({ custo: null, erro: 'Farinha: a unidade ml não combina com a do cadastro (g).' });
    expect(ficha.erros).toEqual(['Farinha: a unidade ml não combina com a do cadastro (g).']);
    expect(validarReceita(errada, cadastro)).toEqual(ficha.erros);
  });
  it('insumo ou preparo que não existe mais é erro', () => {
    const ficha = calcularFicha({ ...bolo, componentes: [{ tipo: 'insumo', id: 'sumiu', quantidade: 1, unidade: 'g' }, { tipo: 'preparo', id: 'sumiu', quantidade: 1, unidade: 'g' }] }, cadastro);
    expect(ficha.erros).toEqual(['Insumo não encontrado no cadastro.', 'Preparo pronto não encontrado no cadastro.']);
    expect(ficha.total).toBeNull();
  });
  it('validação: nome, pelo menos um componente, quantidades e rendimento', () => {
    expect(validarReceita(bolo, cadastro)).toEqual([]);
    expect(validarReceita({ ...bolo, titulo: ' ' }, cadastro)).toContain('Informe o nome da receita.');
    expect(validarReceita({ ...bolo, componentes: [] }, cadastro)).toContain('Escolha pelo menos um insumo ou preparo pronto.');
    expect(validarReceita({ ...bolo, componentes: [{ tipo: 'insumo', id: 'farinha', quantidade: 0, unidade: 'g' }] }, cadastro)).toContain('A quantidade de cada componente precisa ser maior que zero.');
    expect(validarReceita({ ...bolo, rendimento: undefined }, cadastro)).toContain('Informe o rendimento.');
    expect(validarReceita({ ...bolo, rendimento: { quantidade: 0, unidade: 'und' } }, cadastro)).toContain('O rendimento precisa ser maior que zero.');
  });
});

describe('custo do preparo pronto', () => {
  it('sem receita, vale o custo registrado', () => {
    expect(custoDoPreparo(massa, cadastro)).toEqual({ custoUnitario: 0.03, calculado: false, origem: 'registrado' });
  });
  it('com receita nova, é o custo por rendimento, na unidade do preparo', () => {
    const recheio: Receita = { id: 'recheio', titulo: 'Recheio', categoria: '', blocos: [], componentes: [{ tipo: 'insumo', id: 'leite', quantidade: 1, unidade: 'L' }], rendimento: { quantidade: 2, unidade: 'kg' } };
    const pronto: Preparo = { id: 'recheio-pronto', nome: 'Recheio pronto', unidade: 'g', receitaId: 'recheio', custoUnitario: 9, saldo: 0 };
    const c: Cadastro = { ...cadastro, preparos: [massa, pronto], receitas: [bolo, recheio] };
    const custo = custoDoPreparo(pronto, c);
    expect(custo.calculado).toBe(true);
    expect(custo.custoUnitario).toBeCloseTo(0.003, 12); // R$ 6 ÷ 2000 g
    // rendimento em outra grandeza: não dá para calcular, fica o registrado
    expect(custoDoPreparo({ ...pronto, unidade: 'und' }, c)).toEqual({ custoUnitario: 9, calculado: false, origem: 'registrado' });
  });
  it('com receita da planilha, é o custo por kg do preparo indicado', () => {
    const receita = RECEITAS.find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const insumos = insumosDasReceitas(RECEITAS);
    const base: Preparo = { id: 'base-doce', nome: 'Base doce assada', unidade: 'g', receitaId: receita.id, blocoDaReceita: 1, custoUnitario: 0, saldo: 0 };
    const custo = custoDoPreparo(base, { insumos, preparos: [base], receitas: RECEITAS });
    expect(custo.calculado).toBe(true);
    expect(custo.custoUnitario * 1000).toBeCloseTo(calcularReceita(receita, {})[1].custoPorKg, 9); // R$ 18,58/kg na planilha
    expect(custo.custoUnitario * 1000).toBeCloseTo(18.5825, 3);
  });
  it('uma receita que usa o preparo que ela mesma produz é erro, não uma conta sem fim', () => {
    const emCiclo: Receita = { ...bolo, id: 'ciclo', componentes: [{ tipo: 'preparo', id: 'p-ciclo', quantidade: 100, unidade: 'g' }] };
    const pCiclo: Preparo = { id: 'p-ciclo', nome: 'Em ciclo', unidade: 'g', receitaId: 'ciclo', custoUnitario: 1, saldo: 0 };
    const c: Cadastro = { insumos: [], preparos: [pCiclo], receitas: [emCiclo] };
    expect(validarReceita(emCiclo, c)).toContain('A receita não pode usar o preparo pronto que ela mesma produz.');
    expect(custoDoPreparo(pCiclo, c)).toEqual({ custoUnitario: 1, calculado: false, origem: 'registrado' });
  });
});

describe('o que a receita pede e o que falta no estoque', () => {
  it('receita nova: compara com o saldo, na unidade do cadastro', () => {
    const faltas = faltasDaReceita(bolo, cadastro);
    expect(faltas.map((f) => [f.nome, f.unidade, f.quantidade, f.saldo, f.falta])).toEqual([
      ['Farinha', 'g', 500, 400, 100],
      ['Leite', 'L', 0.25, 2, 0],
      ['Ovo', 'und', 3, 6, 0],
      ['Massa pronta', 'g', 200, 100, 100],
    ]);
    // duas receitas: tudo dobra
    expect(faltasDaReceita(bolo, cadastro, 2).map((f) => f.falta)).toEqual([600, 0, 0, 300]);
  });
  it('receita da planilha: soma as linhas pelos preparos ligados e liga cada uma ao insumo de mesmo nome', () => {
    const receita = RECEITAS.find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const insumos = insumosDasReceitas(RECEITAS);
    const c: Cadastro = { insumos, preparos: [], receitas: RECEITAS };
    const necessidades = necessidadesDaReceita(receita, c);
    expect(necessidades.every((n) => n.tipo === 'insumo' && n.id !== null)).toBe(true);
    // a Base doce da planilha rende 400 g e a torta usa 400 g: a farinha entra inteira (200 g)
    expect(necessidades.find((n) => n.nome === 'Farinha de trigo')).toMatchObject({ quantidade: 200, unidade: 'g', id: insumoPeloNome(insumos, 'Farinha de trigo')!.id });
    const comEstoque = insumos.map((i) => (i.nome === 'Farinha de trigo' ? { ...i, saldo: 0.05 } : i)); // 50 g, guardados em kg
    const falta = faltasDaReceita(receita, { ...c, insumos: comEstoque }).find((f) => f.nome === 'Farinha de trigo')!;
    expect(falta).toMatchObject({ unidade: 'kg', saldo: 0.05 });
    expect(falta.quantidade).toBeCloseTo(0.2, 9);
    expect(falta.falta).toBeCloseTo(0.15, 9);
  });
  it('unidade que não combina com a do cadastro: a linha fica na unidade da receita, com o aviso', () => {
    const errada: Receita = { ...bolo, componentes: [{ tipo: 'insumo', id: 'farinha', quantidade: 100, unidade: 'ml' }] };
    expect(faltasDaReceita(errada, cadastro)).toEqual([
      { tipo: 'insumo', id: 'farinha', nome: 'Farinha', quantidade: 100, unidade: 'ml', saldo: null, falta: 100, erro: 'Farinha: a unidade ml não combina com a do cadastro (g).' },
    ]);
  });
});
