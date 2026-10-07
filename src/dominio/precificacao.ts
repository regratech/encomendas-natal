import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import type { Embalagem, Produto } from './produtos';
import { arredondar } from './dinheiro';

export function rendimentoEmPessoas(p: Produto) {
  return p.pesoUnitario ? p.pesoReceita / p.pesoUnitario : 0;
}

export function precoSemEmbalagem(p: Produto) {
  return p.custo / (1 - p.percentualVenda / 100);
}

export function valorUnitario(p: Produto, e?: Embalagem) {
  return precoSemEmbalagem(p) + (e?.custo ?? 0);
}

export function valorPorPessoa(p: Produto, e?: Embalagem) {
  // REGRA PENDENTE: preço por pessoa definitivo. Hoje repete a planilha (coluna R, PAX base 10):
  // nas Tortas inclui a embalagem (Q ÷ PAX); nas outras categorias não inclui (O ÷ PAX).
  const base = p.categoria === 'Tortas' ? valorUnitario(p, e) : precoSemEmbalagem(p);
  return base / PAX_BASE_DA_PLANILHA;
}

export function custoParaPessoas(p: Produto, _pessoas: number) {
  // REGRA PENDENTE: custo calculado pela quantidade de pessoas do evento. Hoje é o custo fixo da planilha.
  return { valor: p.custo, provisorio: true as const };
}

export function simulacao(p: Produto, e: Embalagem | undefined, pessoas: number) {
  const quantidade = pessoas * p.porPax;
  return {
    quantidade,
    pesoTotal: quantidade * p.pesoUnitario,
    custo: custoParaPessoas(p, pessoas),
    precoDeVenda: arredondar(valorPorPessoa(p, e) * pessoas),
  };
}

/** Os valores calculados de uma linha da planilha (as colunas que não se digitam), na ordem da planilha. */
export function linhaDaPlanilha(p: Produto, e?: Embalagem) {
  const custoSemEmbalagem = precoSemEmbalagem(p);
  const valorTotalUnitario = valorUnitario(p, e);
  return {
    rendimento: rendimentoEmPessoas(p),
    custo: p.custo,
    markup: p.custo ? custoSemEmbalagem / p.custo : null,
    lucro: custoSemEmbalagem - p.custo,
    custoSemEmbalagem,
    valorEmbalagem: e?.custo ?? 0,
    valorTotalUnitario,
    valorPorPessoa: valorPorPessoa(p, e),
    valorSugerido: valorTotalUnitario * p.porPax,
  };
}
