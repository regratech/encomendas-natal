import { ehReceitaNova } from './fichas';
import type { ItemDoPedido } from './pedidos';
import { vendidoPorPeso, type Produto, type Receita } from './produtos';

/** A unidade de produção do produto vendido por peso: 500 g (decisão de 26/11/2026; todos os pesos são múltiplos dela). */
export const GRAMAS_DA_UNIDADE_POR_PESO = 500;

/** O que a conta da unidade de produção lê do produto. */
export type DadosDaUnidadeDeProducao = Partial<Pick<Produto, 'pesoReceita' | 'pesoUnitario' | 'vendaPorPeso'>>;

/** As gramas da unidade vendida por unidade: o peso de 1 unidade na receita nova; o Peso da Receita na da planilha. */
function gramasDaUnidadeVendida(produto: DadosDaUnidadeDeProducao, receita: Pick<Receita, 'componentes'> | undefined): number {
  return (receita && ehReceitaNova(receita) ? produto.pesoUnitario : produto.pesoReceita) ?? 0;
}

/**
 * Quantas gramas da receita 1 unidade de produção do produto pede: 500 no produto vendido por peso; `pesoUnitario` no
 * produto de receita nova; `pesoReceita` no da planilha (a conta de sempre). 0 = sem conta.
 */
export function gramasPorUnidadeDeProducao(produto: DadosDaUnidadeDeProducao, receita: Pick<Receita, 'componentes'> | undefined): number {
  return vendidoPorPeso(produto) ? GRAMAS_DA_UNIDADE_POR_PESO : gramasDaUnidadeVendida(produto, receita);
}

/**
 * Quantas unidades de produção o item vale. Item por peso: `quantidade × pesoEscolhido ÷ 500` (2 × 1 kg = 4, sempre
 * inteiro). Item sem peso (todos os pedidos de antes): a quantidade, como sempre; se o produto passou a ser vendido por
 * peso, o item guarda a escala antiga (`quantidade × peso da unidade vendida ÷ 500`), para pedir as mesmas gramas da
 * receita. O pedido antigo por pessoa vale 0.
 */
export function unidadesEquivalentes(
  item: Pick<ItemDoPedido, 'modo' | 'quantidade' | 'pesoEscolhido'>,
  produto?: DadosDaUnidadeDeProducao,
  receita?: Pick<Receita, 'componentes'>,
): number {
  if (item.modo !== 'unidades') return 0;
  if (item.pesoEscolhido) {
    // o produto que deixou de ser por peso conta o item pela escala dele (sem escala, pela de 500 g)
    const porUnidade = produto && !vendidoPorPeso(produto) ? gramasDaUnidadeVendida(produto, receita) : GRAMAS_DA_UNIDADE_POR_PESO;
    return (item.quantidade * item.pesoEscolhido) / (porUnidade > 0 ? porUnidade : GRAMAS_DA_UNIDADE_POR_PESO);
  }
  if (produto && vendidoPorPeso(produto)) {
    const antigas = gramasDaUnidadeVendida(produto, receita);
    if (antigas > 0) return (item.quantidade * antigas) / GRAMAS_DA_UNIDADE_POR_PESO;
  }
  return item.quantidade;
}
