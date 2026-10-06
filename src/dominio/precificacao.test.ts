import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { arredondar, formatarReais } from './dinheiro';
import { custoParaPessoas, precoSemEmbalagem, rendimentoEmPessoas, simulacao, valorPorPessoa, valorUnitario } from './precificacao';

const p = (nome: string) => PRODUTOS_DA_PLANILHA.find((x) => x.nome === nome)!;
const e = EMBALAGEM_DA_PLANILHA;

// "Valor total unitário" (coluna Q) da planilha, PAX 10
const Q: Record<string, number> = {
  'Torta Mousse de Alho Poró': 164.4, 'Torta de Frango - 20cm': 160.85, 'Torta de Camarão - 20cm': 270.65,
  'Torta Brandade de Bacalhau - 25cm': 384.8, 'Galette de Abóboras - 25 cm': 133.65,
  'Couscous marroquino com frutas secas': 192.4, 'Guirlanda de ricota com figo, mel e amêndoas torradas': 218.9,
  'Beef Wellington': 880.37, 'Brie folhado com Mel e Castanhas': 812,
  'Torta de Limão com Merengue Tostado - 20cm': 101.5, 'Torta de maçã quadriculada - 20cm': 121.9,
  'Torta de Frutas Vermelhas Quadriculada - 25cm': 416.95, 'Macaron de Champagne e Morangos': 433.6,
  'Cheesecake de Frutas Vermelhas': 755.15,
};

describe('precificação igual à planilha', () => {
  it.each(Object.entries(Q))('%s → valor unitário %s', (nome, esperado) => {
    expect(arredondar(valorUnitario(p(nome), e))).toBe(esperado);
  });
  it('rendimento = peso da receita ÷ peso unitário', () => {
    expect(rendimentoEmPessoas(p('Torta Mousse de Alho Poró'))).toBe(35);
  });
  it('preço sem embalagem = custo ÷ (1 − % de venda)', () => {
    expect(arredondar(precoSemEmbalagem(p('Beef Wellington')))).toBe(870.37);
  });
  it('valor por pessoa: Tortas com embalagem, demais sem (como a planilha)', () => {
    expect(arredondar(valorPorPessoa(p('Torta Mousse de Alho Poró'), e))).toBe(16.44);
    expect(arredondar(valorPorPessoa(p('Couscous marroquino com frutas secas'), e))).toBe(18.24);
  });
  it('custo por pessoas ainda é o da planilha e vem marcado como provisório', () => {
    expect(custoParaPessoas(p('Beef Wellington'), 50)).toEqual({ valor: 261.11, provisorio: true });
  });
  it('simulação para 50 pessoas', () => {
    const s = simulacao(p('Torta Mousse de Alho Poró'), e, 50);
    expect(s).toMatchObject({ quantidade: 50, pesoTotal: 3500, precoDeVenda: 822 });
  });
  it('formata em reais', () => {
    expect(formatarReais(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });
});
