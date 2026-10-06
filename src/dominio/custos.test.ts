import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { arredondar } from './dinheiro';
import { calcularReceita, custoDoProduto, normalizarNome, precoPeloCusto } from './custos';

const receita = (id: string) => RECEITAS.find((r) => r.id === id)!;
const produto = (nome: string) => PRODUTOS_DA_PLANILHA.find((p) => p.nome === nome)!;
const nomeDaLigacao = (id: string, linha: string) => {
  const r = receita(id);
  for (const b of r.blocos) {
    const j = b.ingredientes.findIndex((i) => normalizarNome(i[0]) === normalizarNome(linha));
    if (j >= 0) return b.ligacoes[j] === null ? null : r.blocos[b.ligacoes[j]!].nome;
  }
  throw new Error('linha não encontrada');
};

describe('ligações entre preparos', () => {
  it('liga pelo nome e, sem nome igual, pelo preço', () => {
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Base doce assada 25cm')).toBe('Base doce assada 25cm');
    expect(nomeDaLigacao('cheesecake-assada-frutas-vermel', 'base doce  - assar')).toBe('Sablé - Massa doce');
    expect(nomeDaLigacao('beef-wellington', 'mignon selado com mostarda dijon')).toBe('Mignon selado com mostarda dijon');
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Farinha de trigo')).toBeNull();
  });
});

describe('exceções de ligação', () => {
  it('Base liquida do Tuille de Gergelim fica sem ligação (decisão da dona, 06/10/2026)', () => {
    const r = receita('torta-mousse-de-alho-poro');
    const b = r.blocos.find((x) => x.nome === 'Tuille de Gergelim')!;
    const j = b.ingredientes.findIndex((i) => normalizarNome(i[0]) === 'base liquida');
    expect(j).toBeGreaterThanOrEqual(0);
    expect(b.ligacoes[j]).toBeNull();
    expect(b.ingredientes[j][5]).toBe(33.89);
  });
});

describe('conta da receita', () => {
  it('sem preços editados, a Torta de Limão dá o total da planilha', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), {});
    expect(arredondar(principal.total)).toBe(31.38);
    expect(principal.peso).toBe(1800);
  });
  it('mudar a manteiga muda a base e a torta', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), { 'manteiga sem sal': 60 });
    expect(arredondar(principal.total)).toBe(32.38); // base: 100 g × R$ 10/kg a mais = + R$ 1,00
  });
  it('custo do produto = custo por kg da receita × peso da receita', () => {
    expect(arredondar(custoDoProduto(produto('Torta de Limão com Merengue Tostado - 20cm'), receita('torta-de-limao-e-merengue'), {}))).toBe(18.31);
  });
  it('sem receita, usa o custo da planilha', () => {
    expect(custoDoProduto({ ...produto('Beef Wellington'), receitaId: undefined }, undefined, {})).toBe(261.11);
  });
  it('preço pelo custo', () => {
    expect(precoPeloCusto(5, 100)).toBe(50);
  });
});

describe('Torta de Camarão com o recheio (decisão da dona, 06/10/2026)', () => {
  it('a linha do recheio tem 1000 g e custa; o produto passa de R$ 50', () => {
    const r = receita('torta-de-camarao-25cm');
    const [principal] = calcularReceita(r, {});
    const recheio = principal.linhas.find((l) => normalizarNome(l.nome) === 'recheio de camarao')!;
    expect(recheio.qtdLiquida).toBe(1000);
    expect(recheio.qtdBruta).toBe(1000);
    expect(recheio.custo).toBeGreaterThan(0);
    const custo = custoDoProduto(produto('Torta de Camarão - 20cm'), r, {});
    expect(custo).toBeGreaterThan(50);
    expect(arredondar(custo)).toBe(76.93); // (10,997 + 1000 g × R$ 78,75/kg) ÷ 1400 g × 1200 g
  });
});
