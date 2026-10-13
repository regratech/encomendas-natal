import { describe, expect, it } from 'vitest';
import { aplicarImportacao, lerCsv, lerNumeroDaPlanilha, MOTIVO_NAO_MARCADO, previaDaImportacao, type Celula, type MapeamentoDeColunas } from './importacao';
import type { Insumo } from './insumos';

const farinha: Insumo = { id: 'farinha-de-trigo', nome: 'Farinha de trigo', categoria: '', unidade: 'kg', precoPorEmbalagem: 4.9, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: false, saldo: 3, ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' };
const sal: Insumo = { id: 'sal', nome: 'Sal', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 3, quantidadeNaEmbalagem: 1, estoqueMinimo: 1, alertaQuando: 'abaixo', precoDefinido: true, saldo: 0 };

// Uma planilha qualquer: as colunas não estão na ordem dos campos e há colunas que não interessam.
const PLANILHA: Celula[][] = [
  ['Código', 'Item', 'Grupo', 'Un.', 'Qtd Emb.', 'Custo', 'Mínimo'],
  ['001', 'Açúcar refinado', 'Secos', 'KG', '5', 'R$ 24,50', '2'],
  ['002', 'Farinha de Trigo', 'Secos', 'kg', 1, 5.2, ''],
  ['003', 'Leite integral', 'Laticínios', 'litro', '1', '5,99', null],
  ['004', '', 'Secos', 'kg', '1', '3', ''], // sem nome
  ['005', 'Fermento', 'Secos', 'pote', '1', '8', ''], // unidade desconhecida
  ['006', 'Canela', 'Secos', 'g', '0', 'doze', ''], // número inválido
  ['007', 'açúcar  REFINADO', 'Secos', 'kg', '1', '6', ''], // repetido no arquivo
  ['', '', '', '', '', '', ''], // linha em branco: pulada
  ['009', 'Ovos', '', 'und', '12', '18', ''], // sem categoria
];
const MAPA: MapeamentoDeColunas = { colunas: { nome: 1, categoria: 2, unidade: 3, quantidadeNaEmbalagem: 4, precoPorEmbalagem: 5, estoqueMinimo: 6 }, primeiraLinha: 1 };

describe('números da planilha', () => {
  it('lê vírgula decimal, "R$", milhar e o número já lido', () => {
    expect(['12,5', '12.5', 'R$ 1.234,56', 'r$24,50', '1,234.56', '1.234', '  7 ', '0,5', '-3'].map(lerNumeroDaPlanilha)).toEqual([12.5, 12.5, 1234.56, 24.5, 1234.56, 1234, 7, 0.5, -3]);
    expect(lerNumeroDaPlanilha(5.2)).toBe(5.2);
  });
  it('o que não é número volta `null`', () => {
    expect(['', 'doze', '12 kg', 'R$', '.', null, undefined, true, Number.NaN].map((c) => lerNumeroDaPlanilha(c as Celula))).toEqual([null, null, null, null, null, null, null, null, null]);
  });
});

describe('prévia da importação', () => {
  const previa = previaDaImportacao(PLANILHA, MAPA, [farinha, sal]);
  const linha = (n: number) => previa.linhas.find((l) => l.linha === n)!;

  it('não presume o formato: lê pelas colunas mapeadas, pula o cabeçalho e as linhas em branco', () => {
    expect(previa.linhas.map((l) => l.linha)).toEqual([2, 3, 4, 5, 6, 7, 8, 10]);
    expect([previa.criar, previa.atualizar, previa.rejeitar]).toEqual([2, 1, 5]);
  });
  it('linha nova vira "criar", com os números e a unidade já lidos', () => {
    expect(linha(2)).toMatchObject({ acao: 'criar', erros: [], dados: { nome: 'Açúcar refinado', categoria: 'Secos', unidade: 'kg', quantidadeNaEmbalagem: 5, precoPorEmbalagem: 24.5, estoqueMinimo: 2, alertaQuando: 'atingir' } });
    expect(linha(4)).toMatchObject({ acao: 'criar', dados: { nome: 'Leite integral', unidade: 'L', precoPorEmbalagem: 5.99 } });
    expect(linha(4).dados).not.toHaveProperty('estoqueMinimo');
  });
  it('linha de um insumo que já existe vira "atualizar", com o que muda', () => {
    expect(linha(3)).toMatchObject({ acao: 'atualizar', existente: { id: 'farinha-de-trigo', nome: 'Farinha de trigo' }, mudancas: ['categoria', 'precoPorEmbalagem'] });
    expect(linha(3).dados).toMatchObject({ id: 'farinha-de-trigo', nome: 'Farinha de trigo', categoria: 'Secos', precoPorEmbalagem: 5.2 });
  });
  it('aponta os erros de cada linha rejeitada', () => {
    expect(linha(5)).toMatchObject({ acao: 'rejeitar', erros: ['Informe o nome.'] });
    expect(linha(6).erros).toEqual(['Unidade desconhecida: "pote" (use g, kg, ml, L ou und).']);
    expect(linha(7).erros).toEqual(['Preço Por Embalagem: "doze" não é um número.']);
    expect(linha(8)).toMatchObject({ acao: 'rejeitar', nome: 'açúcar REFINADO', erros: ['Nome repetido no arquivo (já está na linha 2).'] });
    expect(linha(10).erros).toEqual(['Informe a categoria.']);
  });
  it('valida os números depois de lidos (quantidade na embalagem zero, preço negativo)', () => {
    const p = previaDaImportacao([['Canela', 'Secos', 'g', '0', '-12']], { colunas: { nome: 0, categoria: 1, unidade: 2, quantidadeNaEmbalagem: 3, precoPorEmbalagem: 4 } }, []);
    expect(p.linhas[0].erros).toEqual(['O preço por embalagem não pode ser negativo.', 'A quantidade na embalagem precisa ser maior que zero.']);
  });
  it('valor fixo para o campo que a planilha não traz', () => {
    const p = previaDaImportacao([['Canela em pó', '39,90']], { colunas: { nome: 0, precoPorEmbalagem: 1 }, fixos: { categoria: 'Secos', unidade: 'kg', quantidadeNaEmbalagem: 1 } }, []);
    expect(p.linhas[0]).toMatchObject({ acao: 'criar', dados: { nome: 'Canela em pó', categoria: 'Secos', unidade: 'kg', quantidadeNaEmbalagem: 1, precoPorEmbalagem: 39.9 } });
    // sem o campo obrigatório e sem valor fixo: rejeita
    expect(previaDaImportacao([['Canela em pó', '39,90']], { colunas: { nome: 0, precoPorEmbalagem: 1 } }, []).linhas[0].acao).toBe('rejeitar');
  });
  it('a prévia não muda o cadastro', () => {
    const antes = JSON.stringify([farinha, sal]);
    previaDaImportacao(PLANILHA, MAPA, [farinha, sal]);
    expect(JSON.stringify([farinha, sal])).toBe(antes);
  });
});

describe('confirmar a importação', () => {
  const previa = previaDaImportacao(PLANILHA, MAPA, [farinha, sal]);
  it('cria os novos; o que já existe só atualiza se a linha foi marcada', () => {
    const { insumos, relatorio } = aplicarImportacao(previa, [farinha, sal]);
    expect(relatorio.criados).toEqual([{ linha: 2, nome: 'Açúcar refinado' }, { linha: 4, nome: 'Leite integral' }]);
    expect(relatorio.atualizados).toEqual([]);
    expect(relatorio.rejeitados.map((r) => r.linha)).toEqual([3, 5, 6, 7, 8, 10]);
    expect(relatorio.rejeitados[0]).toEqual({ linha: 3, nome: 'Farinha de Trigo', motivos: [MOTIVO_NAO_MARCADO] });
    expect(insumos.find((i) => i.id === 'farinha-de-trigo')).toEqual(farinha); // intacta
    expect(insumos.map((i) => i.id)).toEqual(['farinha-de-trigo', 'sal', 'acucar-refinado', 'leite-integral']);
    expect(insumos[2]).toMatchObject({ saldo: 0, precoDefinido: true });
  });
  it('marcada, a linha atualiza o insumo: o preço passa a valer e o saldo não muda', () => {
    const { insumos, relatorio } = aplicarImportacao(previa, [farinha, sal], [3]);
    expect(relatorio.atualizados).toEqual([{ linha: 3, nome: 'Farinha de trigo' }]);
    expect(relatorio.rejeitados.map((r) => r.linha)).toEqual([5, 6, 7, 8, 10]);
    expect(insumos[0]).toMatchObject({ id: 'farinha-de-trigo', nome: 'Farinha de trigo', categoria: 'Secos', precoPorEmbalagem: 5.2, precoDefinido: true, saldo: 3, ultimaMovimentacaoEm: farinha.ultimaMovimentacaoEm });
  });
  it('linha marcada que não traz o preço (só o mínimo) não põe o preço da planilha para valer nas receitas', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', '2']], { colunas: { nome: 0, categoria: 1, estoqueMinimo: 2 } }, [farinha]);
    expect(p.linhas[0]).toMatchObject({ acao: 'atualizar', mudancas: ['categoria', 'estoqueMinimo'] });
    const { insumos, relatorio } = aplicarImportacao(p, [farinha], [1]);
    expect(relatorio.atualizados).toHaveLength(1);
    expect(insumos[0]).toMatchObject({ categoria: 'Secos', estoqueMinimo: 2, precoPorEmbalagem: 4.9, precoDefinido: false });
  });
  it('linha marcada que traz o mesmo preço da planilha define o preço (a dona o informou)', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', '4,90']], { colunas: { nome: 0, categoria: 1, precoPorEmbalagem: 2 } }, [farinha]);
    expect(aplicarImportacao(p, [farinha], [1]).insumos[0]).toMatchObject({ precoPorEmbalagem: 4.9, precoDefinido: true });
  });
  it('atualização que mudaria a medida de um insumo com movimentações é rejeitada, com o motivo', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', 'L', '1', '5']], { colunas: { nome: 0, categoria: 1, unidade: 2, quantidadeNaEmbalagem: 3, precoPorEmbalagem: 4 } }, [farinha]);
    const { insumos, relatorio } = aplicarImportacao(p, [farinha], [1]);
    expect(relatorio.atualizados).toEqual([]);
    expect(relatorio.rejeitados[0].motivos[0]).toContain('já tem movimentações');
    expect(insumos).toEqual([farinha]);
  });
});

describe('ler CSV', () => {
  it('separador ponto e vírgula, com vírgula decimal', () => {
    expect(lerCsv('Item;Custo\r\nAçúcar;24,50\r\nSal;3\r\n')).toEqual([['Item', 'Custo'], ['Açúcar', '24,50'], ['Sal', '3']]);
  });
  it('separador vírgula, com aspas protegendo a vírgula, a quebra de linha e a própria aspa', () => {
    expect(lerCsv('Item,Custo,Obs\n"Creme de leite, fresco","R$ 1.234,56","diz ""fresco""\nna caixa"\nSal,3,')).toEqual([
      ['Item', 'Custo', 'Obs'],
      ['Creme de leite, fresco', 'R$ 1.234,56', 'diz "fresco"\nna caixa'],
      ['Sal', '3', ''],
    ]);
  });
  it('tira a marca do começo do arquivo, pula linhas vazias e aceita o separador informado', () => {
    expect(lerCsv('﻿a;b\n\n;\nc;d')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(lerCsv('a\tb\nc\td')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(lerCsv('a|b;c', '|')).toEqual([['a', 'b;c']]);
    expect(lerCsv('')).toEqual([]);
  });
  it('do CSV à prévia', () => {
    const linhas = lerCsv('Nome;Categoria;Unidade;Quantidade;Preço\nAçúcar;Secos;kg;5;"24,50"\n');
    const p = previaDaImportacao(linhas, { colunas: { nome: 0, categoria: 1, unidade: 2, quantidadeNaEmbalagem: 3, precoPorEmbalagem: 4 }, primeiraLinha: 1 }, []);
    expect(p.linhas).toHaveLength(1);
    expect(p.linhas[0]).toMatchObject({ linha: 2, acao: 'criar', dados: { precoPorEmbalagem: 24.5, quantidadeNaEmbalagem: 5 } });
  });
});
