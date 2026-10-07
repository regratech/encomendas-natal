import { normalizarNome, pesoDoPreparo, porUnidade, type TabelaDePrecos } from './custos';
import type { Pedido } from './pedidos';
import type { Produto, Receita } from './produtos';

/** Um produto na lista de produção do dia. */
export interface ProdutoDoDia {
  produtoId: string;
  nome: string;
  unidades: number;
  pessoas: number;
  /** Em quantos pedidos aparece. */
  pedidos: number;
}

/**
 * Soma, por produto, o que foi pedido para a data (fora da lixeira). `data` null = pedidos sem data.
 * Com `soConfirmados`, só os pedidos com pagamento confirmado. Em ordem de nome.
 */
export function produtosDoDia(pedidos: readonly Pedido[], data: string | null, opcoes: { soConfirmados?: boolean } = {}): ProdutoDoDia[] {
  const porProduto = new Map<string, ProdutoDoDia>();
  for (const p of pedidos) {
    if (p.excluidoEm || (p.entrega?.data ?? null) !== data) continue;
    if (opcoes.soConfirmados && p.situacaoDoPagamento !== 'Confirmado') continue;
    const contados = new Set<string>();
    for (const i of p.itens) {
      const linha = porProduto.get(i.produtoId) ?? { produtoId: i.produtoId, nome: i.nome, unidades: 0, pessoas: 0, pedidos: 0 };
      if (i.modo === 'pessoas') linha.pessoas += i.quantidade;
      else linha.unidades += i.quantidade;
      if (!contados.has(i.produtoId)) linha.pedidos += 1;
      contados.add(i.produtoId);
      porProduto.set(i.produtoId, linha);
    }
  }
  return [...porProduto.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Quantas unidades (receitas do produto) produzir: só as pedidas por unidade.
 * REGRA PENDENTE: como converter pedidos antigos por pessoa em produção; até lá ficam fora da lista de compras.
 */
export function unidadesParaProducao(l: Pick<ProdutoDoDia, 'unidades'>): number {
  return l.unidades;
}

export interface IngredienteParaComprar {
  nome: string;
  /** Quantidade bruta (g, ml ou unidades, conforme a unidade). */
  quantidade: number;
  unidade: string;
  /** Custo estimado pela tabela de preços atual. */
  custo: number;
}

export interface ListaDeCompras {
  linhas: IngredienteParaComprar[];
  total: number;
  /** Nomes dos produtos pedidos que não têm receita (não entram na lista). */
  semReceita: string[];
}

/**
 * Os ingredientes a comprar para produzir `unidadesPorProduto` (id do produto → unidades): cada receita escalada por
 * unidades × peso da receita do produto ÷ peso do preparo principal, descendo pelos preparos ligados (a quantidade bruta
 * da linha ligada vira uma parte daquele preparo). Soma pelo nome (sem acento/maiúscula) e unidade; em ordem de nome.
 */
export function ingredientesParaComprar(
  unidadesPorProduto: Record<string, number>,
  produtos: readonly Produto[],
  receitas: readonly Receita[],
  precos: TabelaDePrecos,
): ListaDeCompras {
  const soma = new Map<string, IngredienteParaComprar>();
  const semReceita: string[] = [];

  const descer = (r: Receita, i: number, fator: number, caminho: Set<number>) => {
    const b = r.blocos[i];
    b.ingredientes.forEach((l, j) => {
      const qtdBruta = l[4] ?? 0;
      const alvo = b.ligacoes?.[j] ?? null;
      // mesma regra de ligação do cálculo da receita: outro preparo existente, sem formar ciclo
      if (alvo !== null && alvo !== i && r.blocos[alvo] && !caminho.has(alvo)) {
        const peso = pesoDoPreparo(r.blocos[alvo]);
        if (peso > 0) descer(r, alvo, (fator * qtdBruta) / peso, new Set(caminho).add(alvo));
        return;
      }
      const quantidade = qtdBruta * fator;
      const preco = precos[normalizarNome(l[0])] ?? l[5];
      // como na planilha: custo digitado fica (escalado); por unidade é quantidade × preço; o resto é g × preço/kg ÷ 1000
      const custo = b.custoDigitado?.[j] ? l[6] * fator : porUnidade(l[2]) ? quantidade * preco : (quantidade * preco) / 1000;
      const chave = `${normalizarNome(l[0])}|${normalizarNome(l[2])}`;
      const atual = soma.get(chave);
      if (atual) {
        atual.quantidade += quantidade;
        atual.custo += custo;
      } else soma.set(chave, { nome: l[0], quantidade, unidade: l[2], custo });
    });
  };

  for (const [produtoId, unidades] of Object.entries(unidadesPorProduto)) {
    if (!(unidades > 0)) continue;
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto) continue;
    const receita = receitas.find((r) => r.id === produto.receitaId);
    const peso = receita?.blocos.length ? pesoDoPreparo(receita.blocos[0]) : 0;
    if (!receita || !(peso > 0) || !(produto.pesoReceita > 0)) {
      semReceita.push(produto.nome);
      continue;
    }
    descer(receita, 0, (unidades * produto.pesoReceita) / peso, new Set([0]));
  }

  const linhas = [...soma.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { linhas, total: linhas.reduce((s, l) => s + l.custo, 0), semReceita };
}

/** Um produto do dia com os ingredientes necessários para as unidades pedidas dele. */
export interface ProdutoComIngredientes extends ProdutoDoDia {
  ingredientes: ListaDeCompras;
}

/** Para cada produto do dia, os ingredientes só dele (`ingredientesParaComprar` com as unidades daquele produto). */
export function ingredientesPorProduto(
  doDia: readonly ProdutoDoDia[],
  produtos: readonly Produto[],
  receitas: readonly Receita[],
  precos: TabelaDePrecos,
): ProdutoComIngredientes[] {
  return doDia.map((l) => ({ ...l, ingredientes: ingredientesParaComprar({ [l.produtoId]: unidadesParaProducao(l) }, produtos, receitas, precos) }));
}
