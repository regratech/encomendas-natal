import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { adicionarNaLista, marcarComoComprado, type ItemDaLista } from './compras';
import type { Preparo } from './estoque';
import {
  calcularPlanoDeEvento,
  comprasDoPlano,
  consumoSugerido,
  listaComOEvento,
  paraCima,
  planoParaGuardar,
  unidadesParaConvidados,
  validarPlanoDeEvento,
} from './evento';
import type { Cadastro } from './fichas';
import { insumosDasReceitas, type Insumo } from './insumos';
import type { Produto, Receita } from './produtos';

const torta = PRODUTOS_DA_PLANILHA.find((p) => p.receitaId === 'torta-de-limao-e-merengue')!; // 1050 g; 70 g por pessoa
const receitaDaTorta = RECEITAS.find((r) => r.id === 'torta-de-limao-e-merengue')!;

describe('consumo por pessoa: de onde vem (sem inventar)', () => {
  it('produto da planilha: o Peso Unitário da planilha de produtos (gramas por pessoa)', () => {
    expect(consumoSugerido(torta, RECEITAS)).toEqual({ consumo: { tipo: 'quantidade', quantidade: 70, unidade: 'g' }, origem: 'Planilha de Produtos (Peso Unitário por Pessoa)' });
  });
  it('o que a dona informou no produto vale primeiro; depois "Serve Pessoas"', () => {
    expect(consumoSugerido({ ...torta, consumoPorPessoa: { tipo: 'pessoas-por-unidade', pessoas: 12 } }, RECEITAS)?.origem).toBe('Cadastro do Produto');
    expect(consumoSugerido({ ...torta, servePessoas: 8 }, RECEITAS)?.consumo).toEqual({ tipo: 'pessoas-por-unidade', pessoas: 8 });
  });
  it('produto novo sem dados: nenhum consumo (a pessoa precisa preencher); com o peso de 1 unidade, os gramas da ficha da receita', () => {
    const novo: Produto = { ...torta, id: 'novo', criadoNoAdm: true, pesoUnitario: 0, pesoReceita: 0, receitaId: undefined };
    expect(consumoSugerido(novo, RECEITAS)).toBeNull();
    const comFicha = { ...novo, receitaId: receitaDaTorta.id, pesoUnitario: 900 };
    // o resumo da planilha da receita: 60 g por pessoa
    expect(consumoSugerido(comFicha, RECEITAS)).toEqual({ consumo: { tipo: 'quantidade', quantidade: 60, unidade: 'g' }, origem: 'Ficha da Receita (Gramas por Pessoa)' });
  });
});

describe('unidades para os convidados (para cima só no fim)', () => {
  it('em gramas: convidados × gramas ÷ peso de 1 unidade', () => {
    expect(unidadesParaConvidados(30, { tipo: 'quantidade', quantidade: 70, unidade: 'g' }, torta)).toEqual({ exato: 2, unidades: 2 });
    const r = unidadesParaConvidados(31, { tipo: 'quantidade', quantidade: 70, unidade: 'g' }, torta);
    expect('exato' in r && r.exato).toBeCloseTo(2170 / 1050, 12);
    expect('unidades' in r && r.unidades).toBe(3);
  });
  it('pessoas por unidade e und por pessoa; ml sem produto medido em ml é recusado', () => {
    expect(unidadesParaConvidados(25, { tipo: 'pessoas-por-unidade', pessoas: 8 }, torta)).toEqual({ exato: 3.125, unidades: 4 });
    expect(unidadesParaConvidados(25, { tipo: 'quantidade', quantidade: 2, unidade: 'und' }, torta)).toEqual({ exato: 50, unidades: 50 });
    expect(unidadesParaConvidados(25, { tipo: 'quantidade', quantidade: 100, unidade: 'ml' }, torta)).toHaveProperty('erro');
    expect(unidadesParaConvidados(10, { tipo: 'quantidade', quantidade: 70, unidade: 'g' }, { ...torta, criadoNoAdm: true, pesoUnitario: 0 })).toHaveProperty('erro');
  });
  it('arredondar a compra nunca tira: g, ml e und em inteiros; kg e L no grama', () => {
    expect(paraCima(116.2, 'g')).toBe(117);
    expect(paraCima(2.3, 'und')).toBe(3);
    expect(paraCima(0.1161, 'kg')).toBe(0.117);
    expect(paraCima(2, 'g')).toBe(2);
    expect(paraCima(0, 'kg')).toBe(0);
  });
});

describe('o plano: ingredientes pelas fichas, juntos, contra o estoque', () => {
  const insumos = insumosDasReceitas(RECEITAS);
  const comSaldo = (nome: string, saldo: number): Insumo[] => insumos.map((i) => (i.nome === nome ? { ...i, saldo } : i));
  const base: Cadastro = { insumos, preparos: [], receitas: RECEITAS };

  it('2 tortas para 30 convidados: os insumos de todos os preparos, na unidade do cadastro; o que falta é o que comprar (para cima)', () => {
    const c = calcularPlanoDeEvento({ convidados: 30, itens: [{ produtoId: torta.id }] }, PRODUTOS_DA_PLANILHA, base);
    expect(c.produtos).toEqual([expect.objectContaining({ produtoId: torta.id, unidades: 2, exato: 2, consumo: { tipo: 'quantidade', quantidade: 70, unidade: 'g' } })]);
    const leite = c.insumos.find((l) => l.nome === 'Leite condensado')!;
    // 2 × 1050 g de torta = 2100 g; o creme é 1000 de 1800 g; o leite, 750 de 1000 g do creme
    const esperado = (750 * 2100) / 1800 / 1000; // em kg, a unidade do cadastro
    expect(leite.unidade).toBe('kg');
    expect(leite.quantidade).toBeCloseTo(esperado, 9);
    expect(leite.comprar).toBe(paraCima(esperado, 'kg'));
    expect(leite.comprar).toBeGreaterThanOrEqual(leite.quantidade);
  });
  it('o açúcar da base e do merengue aparece uma vez, somado; o saldo em estoque desconta', () => {
    const c = calcularPlanoDeEvento({ convidados: 30, itens: [{ produtoId: torta.id }] }, PRODUTOS_DA_PLANILHA, { ...base, insumos: comSaldo('Açúcar refinado', 0.2) });
    const acucar = c.insumos.filter((l) => l.nome === 'Açúcar refinado');
    expect(acucar).toHaveLength(1);
    const total = ((100 * (400 * 2100)) / 1800 / 400 + (380 * (400 * 2100)) / 1800 / 400) / 1000;
    expect(acucar[0].quantidade).toBeCloseTo(total, 9);
    expect(acucar[0].saldo).toBe(0.2);
    expect(acucar[0].comprar).toBe(paraCima(total - 0.2, 'kg'));
  });
  it('preparo pronto com saldo: entra como preparo e os insumos dele não contam; só a parte que falta é desmontada', () => {
    const creme: Preparo = { id: 'creme', nome: 'Creme de Limão Pronto', unidade: 'g', receitaId: 'torta-de-limao-e-merengue', blocoDaReceita: 2, custoUnitario: 0, saldo: 0 };
    const precisa = (1000 * 2100) / 1800; // 1166,67 g de creme
    // tem todo o creme: nada do creme vai para as compras
    const tudo = calcularPlanoDeEvento({ convidados: 30, itens: [{ produtoId: torta.id }] }, PRODUTOS_DA_PLANILHA, { ...base, preparos: [{ ...creme, saldo: 2000 }] });
    expect(tudo.preparos).toEqual([expect.objectContaining({ id: 'creme', falta: 0 })]);
    expect(tudo.insumos.find((l) => l.nome === 'Leite condensado')).toBeUndefined();
    // tem metade: só a outra metade do creme vira leite condensado e limão
    const metade = calcularPlanoDeEvento({ convidados: 30, itens: [{ produtoId: torta.id }] }, PRODUTOS_DA_PLANILHA, { ...base, preparos: [{ ...creme, saldo: precisa / 2 }] });
    expect(metade.preparos[0].falta).toBeCloseTo(precisa / 2, 9);
    expect(metade.insumos.find((l) => l.nome === 'Leite condensado')!.quantidade).toBeCloseTo((750 * (precisa / 2)) / 1000 / 1000, 9);
  });
  it('unidades e compras editadas à mão valem; produto sem consumo avisa e não entra na conta', () => {
    const semDados: Produto = { ...torta, id: 'sem-dados', criadoNoAdm: true, pesoUnitario: 0, pesoReceita: 0 };
    const c = calcularPlanoDeEvento(
      { convidados: 30, itens: [{ produtoId: torta.id, unidades: 5 }, { produtoId: 'sem-dados' }], compras: {} },
      [...PRODUTOS_DA_PLANILHA, semDados],
      base,
    );
    expect(c.produtos[0]).toMatchObject({ unidades: 5, editado: true, exato: 2 });
    expect(c.produtos[1]).toMatchObject({ unidades: 0, consumo: null });
    expect(c.produtos[1].aviso).toMatch(/Sem consumo por pessoa/);
    const leite = c.insumos.find((l) => l.nome === 'Leite condensado')!;
    const editado = calcularPlanoDeEvento({ convidados: 30, itens: [{ produtoId: torta.id, unidades: 5 }], compras: { [leite.chave]: 3 } }, PRODUTOS_DA_PLANILHA, base);
    expect(editado.insumos.find((l) => l.nome === 'Leite condensado')).toMatchObject({ comprar: 3, editado: true });
    expect(comprasDoPlano(editado).find((l) => l.nome === 'Leite condensado')).toEqual({ nome: 'Leite condensado', unidade: 'kg', quantidade: 3 });
  });
  it('receita nova com preparo dentro de preparo: a falta desce até os insumos, sem contar duas vezes', () => {
    const farinha: Insumo = { id: 'farinha', nome: 'Farinha', categoria: 'Z', unidade: 'g', precoPorEmbalagem: 1, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', saldo: 0, fc: 1.25 };
    const massa: Receita = { id: 'massa', titulo: 'Massa', categoria: '', blocos: [], componentes: [{ tipo: 'insumo', id: 'farinha', quantidade: 800, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } };
    const bolo: Receita = { id: 'bolo', titulo: 'Bolo', categoria: '', blocos: [], componentes: [{ tipo: 'preparo', id: 'massa-pronta', quantidade: 500, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } };
    const preparo: Preparo = { id: 'massa-pronta', nome: 'Massa Pronta', unidade: 'g', receitaId: 'massa', custoUnitario: 0, saldo: 200 };
    const produto: Produto = { ...torta, id: 'bolo-p', criadoNoAdm: true, receitaId: 'bolo', pesoUnitario: 1000, pesoReceita: 0, servePessoas: 10 };
    const c = calcularPlanoDeEvento({ convidados: 20, itens: [{ produtoId: 'bolo-p' }] }, [produto], { insumos: [farinha], preparos: [preparo], receitas: [massa, bolo] });
    // 20 ÷ 10 = 2 bolos de 1 kg = 2 receitas de bolo = 1000 g de massa; tem 200 g: produzir 800 g = 0,8 receita de massa
    expect(c.produtos[0]).toMatchObject({ unidades: 2 });
    expect(c.preparos[0]).toMatchObject({ quantidade: 1000, saldo: 200, falta: 800 });
    // 0,8 × 800 g líquida × FC 1,25 = 800 g bruta
    expect(c.insumos).toEqual([expect.objectContaining({ id: 'farinha', quantidade: 800, unidade: 'g', comprar: 800 })]);
  });
});

describe('guardar o plano e gerar a lista de compras', () => {
  it('valida o plano', () => {
    expect(validarPlanoDeEvento({ nome: '', convidados: 0, itens: [] })).toEqual([
      'Informe o nome do evento.',
      'Informe o número de convidados (inteiro, maior que zero).',
      'Escolha pelo menos um produto.',
    ]);
    expect(validarPlanoDeEvento({ nome: 'Natal', convidados: 30, itens: [{ produtoId: 'a' }, { produtoId: 'a' }] })).toContain('O mesmo produto está duas vezes no plano.');
    expect(validarPlanoDeEvento({ nome: 'Natal', convidados: 30, itens: [{ produtoId: 'a', consumo: { tipo: 'quantidade', quantidade: 0, unidade: 'g' } }] })).toContain(
      'O consumo por pessoa precisa ser maior que zero.',
    );
    const guardado = planoParaGuardar({ nome: '  Ceia   da Família ', convidados: 30, itens: [{ produtoId: 'a' }] }, undefined, { id: 'p1', agora: '2026-10-16T10:00:00.000Z' });
    expect(guardado).toEqual({ id: 'p1', nome: 'Ceia da Família', convidados: 30, itens: [{ produtoId: 'a' }], criadoEm: '2026-10-16T10:00:00.000Z', atualizadoEm: '2026-10-16T10:00:00.000Z' });
  });
  it('gerar de novo não duplica; a quantidade nova troca a antiga; o que saiu do plano deixa de pedir; o comprado fica', () => {
    const origem = 'evento:p1';
    let lista: ItemDaLista[] = listaComOEvento([], [{ nome: 'Leite condensado', unidade: 'kg', quantidade: 2 }, { nome: 'Açúcar', unidade: 'kg', quantidade: 1 }], origem);
    lista = listaComOEvento(lista, [{ nome: 'Leite condensado', unidade: 'kg', quantidade: 2 }, { nome: 'Açúcar', unidade: 'kg', quantidade: 1 }], origem);
    expect(lista.map((i) => [i.nome, i.partes.map((p) => [p.origem, p.quantidade])])).toEqual([
      ['Leite condensado', [[origem, 2]]],
      ['Açúcar', [[origem, 1]]],
    ]);
    // outra origem no mesmo item fica como está
    lista = adicionarNaLista(lista, { nome: 'Açúcar', unidade: 'kg', quantidade: 5 }, 'manual');
    lista = marcarComoComprado(lista, 'leite condensado');
    lista = listaComOEvento(lista, [{ nome: 'Leite condensado', unidade: 'kg', quantidade: 1 }], origem);
    expect(lista.find((i) => i.chave === 'leite condensado')!.partes).toEqual([expect.objectContaining({ origem, quantidade: 2, comprada: 2 })]); // nunca menor que o comprado
    expect(lista.find((i) => i.chave === 'acucar')!.partes.map((p) => p.origem)).toEqual(['manual']);
  });
});
