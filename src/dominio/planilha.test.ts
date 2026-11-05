import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA, PAX_BASE_DA_PLANILHA, PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { calcularReceita, custoDoProduto, origemDoCusto } from './custos';
import { linhaDaPlanilha, rendimentoEmPessoas, simulacao } from './precificacao';
import { CATEGORIAS_DE_FABRICA } from './categorias';
import type { Categoria } from './produtos';

// Conferência automática da conta (pedido da dona em 07/10/2026: "tudo igual à planilha, inclusive os custos").
// Os números abaixo foram copiados uma vez de "R3 - ENCOMENDAS DE NATAL.xlsx"; o teste não lê o arquivo.

// Valores da aba 'ENCOMENDAS DE NATAL' da planilha (PAX 10), copiados uma vez do arquivo.
// E Qtde total, G Total, J Rendimento, K Custo, L Mark up, N Lucro por item, O Custo sem embalagem, Q Valor total unitário, R Valor por pessoa, S Valor sugerido
const LINHAS: Record<string, { E: number; G: number; J: number; K: number; L: number; N: number; O: number; Q: number; R: number; S: number }> = {
  'Torta Mousse de Alho Poró': { E: 10, G: 700, J: 35, K: 30.88, L: 5, N: 123.52, O: 154.4, Q: 164.4, R: 16.44, S: 164.4 },
  'Torta de Frango - 20cm': { E: 10, G: 400, J: 30, K: 30.17, L: 5, N: 120.68, O: 150.85, Q: 160.85, R: 16.085, S: 160.85 },
  'Torta de Camarão - 20cm': { E: 10, G: 300, J: 40, K: 52.13, L: 5, N: 208.52, O: 260.65, Q: 270.65, R: 27.065, S: 270.65 },
  'Torta Brandade de Bacalhau - 25cm': { E: 10, G: 650, J: 30.7692307692, K: 74.96, L: 5, N: 299.84, O: 374.8, Q: 384.8, R: 38.48, S: 384.8 },
  'Galette de Abóboras - 25 cm': { E: 10, G: 300, J: 41.6666666667, K: 24.73, L: 5, N: 98.92, O: 123.65, Q: 133.65, R: 13.365, S: 133.65 },
  'Couscous marroquino com frutas secas': { E: 10, G: 400, J: 25, K: 36.48, L: 5, N: 145.92, O: 182.4, Q: 192.4, R: 18.24, S: 192.4 },
  'Guirlanda de ricota com figo, mel e amêndoas torradas': { E: 10, G: 200, J: 67.95, K: 41.78, L: 5, N: 167.12, O: 208.9, Q: 218.9, R: 20.89, S: 218.9 },
  'Beef Wellington': { E: 10, G: 1000, J: 19, K: 261.11, L: 3.33333333333, N: 609.256666667, O: 870.366666667, Q: 880.366666667, R: 87.0366666667, S: 880.366666667 },
  'Brie folhado com Mel e Castanhas': { E: 10, G: 700, J: 23.8571428571, K: 160.4, L: 5, N: 641.6, O: 802, Q: 812, R: 80.2, S: 812 },
  'Torta de Limão com Merengue Tostado - 20cm': { E: 10, G: 700, J: 15, K: 18.3, L: 5, N: 73.2, O: 91.5, Q: 101.5, R: 9.15, S: 101.5 },
  'Torta de maçã quadriculada - 20cm': { E: 10, G: 700, J: 15, K: 22.38, L: 5, N: 89.52, O: 111.9, Q: 121.9, R: 11.19, S: 121.9 },
  'Torta de Frutas Vermelhas Quadriculada - 25cm': { E: 10, G: 400, J: 32.5, K: 81.39, L: 5, N: 325.56, O: 406.95, Q: 416.95, R: 40.695, S: 416.95 },
  'Macaron de Champagne e Morangos': { E: 10, G: 300, J: 38.8333333333, K: 84.72, L: 5, N: 338.88, O: 423.6, Q: 433.6, R: 42.36, S: 433.6 },
  'Cheesecake de Frutas Vermelhas': { E: 10, G: 300, J: 98.0666666667, K: 149.03, L: 5, N: 596.12, O: 745.15, Q: 755.15, R: 74.515, S: 755.15 },
};

// Linhas 'Estimativa' de cada categoria: somas de G, K, O, R e S.
const TOTAIS: Record<Categoria, { G: number; K: number; O: number; R: number; S: number }> = {
  'Tortas': { G: 2350, K: 212.87, O: 1064.35, R: 111.435, S: 1114.35 },
  'Saladas': { G: 600, K: 78.26, O: 391.3, R: 39.13, S: 411.3 },
  'Pratos Principais': { G: 1000, K: 261.11, O: 870.366666667, R: 87.0366666667, S: 880.366666667 },
  'Acompanhamentos': { G: 700, K: 160.4, O: 802, R: 80.2, S: 812 },
  'Sobremesas': { G: 2400, K: 355.82, O: 1779.1, R: 177.91, S: 1829.1 },
};

// 'Custo total receita' de cada preparo, aba por aba, na ordem da aba.
const PREPAROS: Record<string, number[]> = {
  'torta-de-limao-e-merengue': [31.381, 7.433, 19.75, 4.198], // aba 'Torta de limão e merengue'
  'torta-de-fv-25cm': [87.283, 11.151, 76.132], // aba 'Torta de FV 25cm'
  'torta-de-maca-20cm': [25.5845, 9.6765, 15.908], // aba 'Torta de Maçã 20cm'
  'couscous-marroquino-fruta-seca': [76.122, 26.505, 13.6498, 9.951], // aba 'Couscous marroquino fruta seca'
  'macaron-de-champagne-e-morango': [83.6247857143, 12.881, 69.5, 5.906], // aba 'Macaron de champagne e morango'
  'cheesecake-assada-frutas-vermel': [146.032390244, 66.6563902439, 63.385, 14.903, 13.176], // aba 'Cheesecake Assada frutas vermel'
  'brie-folhado-com-nozes': [155.3, 115], // aba 'Brie folhado com nozes'
  'torta-mousse-de-alho-poro': [78.7534465443, 9.974, 51.799, 6.084, 11.889, 27.0413, 20.3325, 13.754], // aba 'Torta mousse de alho poró'
  'torta-de-frango-25cm': [38.34801, 8.787, 27.35101, 16.83315, 2.21], // aba 'Torta de frango 25cm'
  'torta-de-camarao-25cm': [10.997, 8.787, 78.75, 2.21], // aba 'Torta de Camarão 25cm'
  'torta-salgada-brandade-25cm': [65.7740146154, 13.045, 59.70429, 2.21], // aba 'Torta Salgada Brandade 25cm'
  'beef-wellington': [271.1988, 34.4195, 2.21, 117.3, 138.0795, 3.304], // aba 'Beef Wellington'
  'galete-de-aboboras': [23.70704, 9.974, 11.52304, 2.21], // aba 'Galete de abóboras'
  'guirlanda-de-ricota': [50.1296800748, 40.429], // aba 'Guirlanda de ricota'
};
// Peso total 7050 g; peso por pessoa 705 g

const CENTAVO = 0.01;
const perto = (atual: number, esperado: number, rotulo: string) =>
  expect(Math.abs(atual - esperado), `${rotulo}: ${atual} ≠ ${esperado}`).toBeLessThanOrEqual(CENTAVO + 1e-9);

const receitaDe = (id?: string) => RECEITAS.find((r) => r.id === id);

/** A linha do produto como o sistema calcula: tabela de preços vazia e a embalagem da planilha. */
function linhaDoSistema(nome: string) {
  const p = PRODUTOS_DA_PLANILHA.find((x) => x.nome === nome)!;
  const comCusto = { ...p, custo: custoDoProduto(p, receitaDe(p.receitaId), {}) };
  const l = linhaDaPlanilha(comCusto, EMBALAGEM_DA_PLANILHA);
  const s = simulacao(comCusto, EMBALAGEM_DA_PLANILHA, PAX_BASE_DA_PLANILHA);
  return {
    p,
    E: s.quantidade,
    G: s.pesoTotal,
    J: rendimentoEmPessoas(comCusto),
    K: l.custo,
    L: l.markup ?? 0,
    N: l.lucro,
    O: l.custoSemEmbalagem,
    Q: l.valorTotalUnitario,
    R: l.valorPorPessoa,
    S: l.valorSugerido,
  };
}

describe('conferência da conta com a planilha (07/10/2026)', () => {
  it('são os 14 produtos da planilha', () => {
    expect(PRODUTOS_DA_PLANILHA.map((p) => p.nome).sort()).toEqual(Object.keys(LINHAS).sort());
  });

  it.each(Object.entries(LINHAS))('%s: as colunas E, G, J, K, L, N, O, Q, R e S batem com a planilha', (nome, esperado) => {
    const sistema = linhaDoSistema(nome);
    expect(origemDoCusto(sistema.p, receitaDe(sistema.p.receitaId), {})).toBe('planilha');
    for (const coluna of ['E', 'G', 'J', 'K', 'L', 'N', 'O', 'Q', 'R', 'S'] as const) perto(sistema[coluna], esperado[coluna], `${nome} ${coluna}`);
  });

  it.each(CATEGORIAS_DE_FABRICA.map((c) => [c] as [Categoria]))('%s: a linha "Estimativa" (G, K, O, R, S) bate com a planilha', (categoria) => {
    const linhas = PRODUTOS_DA_PLANILHA.filter((p) => p.categoria === categoria).map((p) => linhaDoSistema(p.nome));
    for (const coluna of ['G', 'K', 'O', 'R', 'S'] as const) {
      const soma = linhas.reduce((s, l) => s + l[coluna], 0);
      perto(soma, TOTAIS[categoria][coluna], `${categoria} ${coluna}`);
    }
  });

  it('peso total 7050 g e 705 g por pessoa', () => {
    const peso = PRODUTOS_DA_PLANILHA.reduce((s, p) => s + linhaDoSistema(p.nome).G, 0);
    perto(peso, 7050, 'Peso total');
    perto(peso / PAX_BASE_DA_PLANILHA, 705, 'Peso por pessoa');
  });

  it('são as 14 receitas da planilha', () => {
    expect(RECEITAS.map((r) => r.id).sort()).toEqual(Object.keys(PREPAROS).sort());
  });

  it.each(Object.entries(PREPAROS))('%s: o total de cada preparo é o "Custo total receita" da planilha', (id, totais) => {
    const calculados = calcularReceita(receitaDe(id)!, {});
    expect(calculados).toHaveLength(totais.length);
    calculados.forEach((c, i) => perto(c.total, totais[i], `${id} / ${c.nome}`));
  });
});
