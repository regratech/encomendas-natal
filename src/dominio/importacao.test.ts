import { describe, expect, it } from 'vitest';
import { aplicarImportacao, CAMPOS_DA_IMPORTACAO, CAMPOS_OBRIGATORIOS, lerCsv, lerNumeroDaPlanilha, MOTIVO_NAO_MARCADO, previaDaImportacao, ROTULOS_DA_IMPORTACAO, type Celula, type MapeamentoDeColunas } from './importacao';
import type { Insumo } from './insumos';

const farinha: Insumo = { id: 'farinha-de-trigo', nome: 'Farinha de trigo', categoria: '', unidade: 'kg', precoPorEmbalagem: 4.9, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: false, saldo: 3, ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' };
const sal: Insumo = { id: 'sal', nome: 'Sal', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 3, quantidadeNaEmbalagem: 1, estoqueMinimo: 1, alertaQuando: 'abaixo', precoDefinido: true, saldo: 0 };

// Uma planilha qualquer: as colunas não estão na ordem dos campos e há uma coluna que não interessa.
const PLANILHA: Celula[][] = [
  ['Cód.', 'Item', 'Grupo', 'Un.', 'Obs', 'Custo', 'Fator'],
  ['MP001', 'Açúcar refinado', 'Secos', 'KG', 'x', 'R$ 4,90', '1'],
  ['MP002', 'Farinha de Trigo', 'Secos', 'kg', '', 5.2, 1.02],
  ['MP003', 'Leite integral', 'Laticínios', 'litro', '', '5,99', null],
  ['MP004', '', 'Secos', 'kg', '', '3', ''], // sem nome
  ['MP005', 'Fermento', 'Secos', 'pote', '', '8', ''], // unidade desconhecida
  ['MP006', 'Canela', 'Secos', 'g', '', 'doze', ''], // número inválido
  ['MP007', 'açúcar  REFINADO', 'Secos', 'kg', '', '6', ''], // repetido no arquivo
  ['', '', '', '', '', '', ''], // linha em branco: pulada
  ['MP009', 'Ovos', '', 'und', '', '', '1,13'], // sem categoria e sem preço: entra "Sem Preço"
];
const MAPA: MapeamentoDeColunas = { colunas: { codigo: 0, nome: 1, categoria: 2, unidade: 3, precoPorEmbalagem: 5, fc: 6 }, primeiraLinha: 1 };

describe('as colunas da importação', () => {
  it('são as da tabela da dona: Código, Descrição, Categoria, Unidade, Preço De Compra e FC; só Descrição e Unidade são necessárias', () => {
    expect(CAMPOS_DA_IMPORTACAO.map((c) => ROTULOS_DA_IMPORTACAO[c])).toEqual(['Código', 'Descrição', 'Categoria', 'Unidade', 'Preço De Compra', 'FC']);
    expect(CAMPOS_OBRIGATORIOS.map((c) => ROTULOS_DA_IMPORTACAO[c])).toEqual(['Descrição', 'Unidade']);
  });
});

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
    expect([previa.criar, previa.atualizar, previa.rejeitar]).toEqual([3, 1, 4]);
  });
  it('linha nova vira "criar": código, unidade, preço por unidade (embalagem de 1) e FC já lidos', () => {
    expect(linha(2)).toMatchObject({ acao: 'criar', erros: [], dados: { codigo: 'MP001', nome: 'Açúcar refinado', categoria: 'Secos', unidade: 'kg', quantidadeNaEmbalagem: 1, precoPorEmbalagem: 4.9, fc: 1, alertaQuando: 'atingir' } });
    expect(linha(4)).toMatchObject({ acao: 'criar', dados: { nome: 'Leite integral', unidade: 'L', precoPorEmbalagem: 5.99 } });
    expect(linha(4).dados).not.toHaveProperty('fc'); // FC vazio: "Sem FC"
  });
  it('linha sem preço e sem categoria entra "Sem Preço", em Sem Categoria', () => {
    expect(linha(10)).toMatchObject({ acao: 'criar', erros: [], dados: { nome: 'Ovos', categoria: '', unidade: 'und', semPreco: true, precoPorEmbalagem: 0, fc: 1.13 } });
  });
  it('linha de um insumo que já existe vira "atualizar", com o que muda', () => {
    expect(linha(3)).toMatchObject({ acao: 'atualizar', existente: { id: 'farinha-de-trigo', nome: 'Farinha de trigo' }, mudancas: ['codigo', 'categoria', 'precoPorEmbalagem', 'fc'] });
    expect(linha(3).dados).toMatchObject({ id: 'farinha-de-trigo', nome: 'Farinha de trigo', categoria: 'Secos', precoPorEmbalagem: 5.2, fc: 1.02, codigo: 'MP002' });
  });
  it('aponta os erros de cada linha rejeitada', () => {
    expect(linha(5)).toMatchObject({ acao: 'rejeitar', erros: ['Informe o nome.'] });
    expect(linha(6).erros).toEqual(['Unidade desconhecida: "pote" (use g, kg, ml, L ou und).']);
    expect(linha(7).erros).toEqual(['Preço De Compra: "doze" não é um número.']);
    expect(linha(8)).toMatchObject({ acao: 'rejeitar', nome: 'açúcar REFINADO', erros: ['Nome repetido no arquivo (já está na linha 2).'] });
  });
  it('valida os números depois de lidos (preço negativo, FC zero)', () => {
    const p = previaDaImportacao([['Canela', 'g', '-12', '0']], { colunas: { nome: 0, unidade: 1, precoPorEmbalagem: 2, fc: 3 } }, []);
    expect(p.linhas[0].erros).toEqual(['O preço de compra não pode ser negativo.', 'O fator de correção precisa ser maior que zero.']);
  });
  it('valor fixo para o campo que a planilha não traz', () => {
    const p = previaDaImportacao([['Canela em pó', '39,90']], { colunas: { nome: 0, precoPorEmbalagem: 1 }, fixos: { categoria: 'Secos', unidade: 'kg' } }, []);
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
    expect(relatorio.criados).toEqual([{ linha: 2, nome: 'Açúcar refinado' }, { linha: 4, nome: 'Leite integral' }, { linha: 10, nome: 'Ovos' }]);
    expect(relatorio.atualizados).toEqual([]);
    expect(relatorio.rejeitados.map((r) => r.linha)).toEqual([3, 5, 6, 7, 8]);
    expect(relatorio.rejeitados[0]).toEqual({ linha: 3, nome: 'Farinha de Trigo', motivos: [MOTIVO_NAO_MARCADO] });
    expect(insumos.find((i) => i.id === 'farinha-de-trigo')).toEqual(farinha); // intacta
    expect(insumos.map((i) => i.id)).toEqual(['farinha-de-trigo', 'sal', 'acucar-refinado', 'leite-integral', 'ovos']);
    // com preço: é da dona e vale nas contas; sem preço: "Sem Preço" e não vale
    expect(insumos[2]).toMatchObject({ codigo: 'MP001', fc: 1, saldo: 0, precoDefinido: true });
    expect(insumos[4]).toMatchObject({ codigo: 'MP009', fc: 1.13, semPreco: true, precoDefinido: false });
  });
  it('marcada, a linha atualiza o insumo: o preço passa a valer, entram o código e o FC, e o saldo não muda', () => {
    const { insumos, relatorio } = aplicarImportacao(previa, [farinha, sal], [3]);
    expect(relatorio.atualizados).toEqual([{ linha: 3, nome: 'Farinha de trigo' }]);
    expect(relatorio.rejeitados.map((r) => r.linha)).toEqual([5, 6, 7, 8]);
    expect(insumos[0]).toMatchObject({ id: 'farinha-de-trigo', nome: 'Farinha de trigo', codigo: 'MP002', fc: 1.02, categoria: 'Secos', precoPorEmbalagem: 5.2, precoDefinido: true, saldo: 3, ultimaMovimentacaoEm: farinha.ultimaMovimentacaoEm });
  });
  it('linha marcada que não traz o preço (só a categoria e o FC) não põe o preço da planilha para valer nas receitas', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', '1,05']], { colunas: { nome: 0, categoria: 1, fc: 2 } }, [farinha]);
    expect(p.linhas[0]).toMatchObject({ acao: 'atualizar', mudancas: ['categoria', 'fc'] });
    const { insumos, relatorio } = aplicarImportacao(p, [farinha], [1]);
    expect(relatorio.atualizados).toHaveLength(1);
    expect(insumos[0]).toMatchObject({ categoria: 'Secos', fc: 1.05, precoPorEmbalagem: 4.9, precoDefinido: false });
  });
  it('linha marcada que traz o mesmo preço da planilha define o preço (a dona o informou)', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', '4,90']], { colunas: { nome: 0, categoria: 1, precoPorEmbalagem: 2 } }, [farinha]);
    expect(aplicarImportacao(p, [farinha], [1]).insumos[0]).toMatchObject({ precoPorEmbalagem: 4.9, precoDefinido: true });
  });
  it('o preço importado para um item "Sem Preço" ou com "Preço De Base" passa a ser da dona', () => {
    const base = { categoria: 'MASSAS', unidade: 'kg' as const, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' as const, precoDefinido: false, saldo: 0 };
    const penne: Insumo = { ...base, id: 'penne', nome: 'Penne', precoPorEmbalagem: 0, semPreco: true };
    const espaguete: Insumo = { ...base, id: 'espaguete', nome: 'Espaguete', precoPorEmbalagem: 6.98, precoDeBase: { fonte: 'Mercado', data: '2026-10-10' } };
    const p = previaDaImportacao([['Penne', 'kg', '6'], ['Espaguete', 'kg', '7,10']], { colunas: { nome: 0, unidade: 1, precoPorEmbalagem: 2 } }, [penne, espaguete]);
    const { insumos } = aplicarImportacao(p, [penne, espaguete], [1, 2]);
    expect(insumos[0]).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
    expect(insumos[0]).not.toHaveProperty('semPreco');
    expect(insumos[1]).toMatchObject({ precoPorEmbalagem: 7.1, precoDefinido: true });
    expect(insumos[1]).not.toHaveProperty('precoDeBase');
  });
  it('atualização que mudaria a medida de um insumo com movimentações é rejeitada, com o motivo', () => {
    const p = previaDaImportacao([['Farinha de trigo', 'Secos', 'L', '5']], { colunas: { nome: 0, categoria: 1, unidade: 2, precoPorEmbalagem: 3 } }, [farinha]);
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
    const linhas = lerCsv('Código;Descrição;Categoria;Unidade;Preço De Compra;FC\nMPMS001;Espaguete;Massas;kg;"6,98";"1,02"\n');
    const p = previaDaImportacao(linhas, { colunas: { codigo: 0, nome: 1, categoria: 2, unidade: 3, precoPorEmbalagem: 4, fc: 5 }, primeiraLinha: 1 }, []);
    expect(p.linhas).toHaveLength(1);
    expect(p.linhas[0]).toMatchObject({ linha: 2, acao: 'criar', dados: { codigo: 'MPMS001', precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, fc: 1.02 } });
  });
});
