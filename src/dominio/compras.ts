import { normalizarNome } from './custos';

/**
 * De onde veio um item da lista de compras: um produto na produção de uma data ("2026-12-24::bolo", ver
 * `origemDoProduto`). Os dados antigos guardam só a data ("2026-12-24") ou `SEM_DATA` (a produção do dia inteiro) e
 * continuam valendo.
 */
export type OrigemDaCompra = string;
export const SEM_DATA = 'sem-data';

const SEPARADOR = '::';

/** A origem de um produto na produção de uma data (`SEM_DATA` para os pedidos sem data). */
export const origemDoProduto = (origemDaData: OrigemDaCompra, produtoId: string): OrigemDaCompra => `${origemDaData}${SEPARADOR}${produtoId}`;

/** A data (ou `SEM_DATA`) e o produto de uma origem; nas origens antigas, só do dia, `produtoId` é null. */
export function lerOrigem(origem: OrigemDaCompra): { data: OrigemDaCompra; produtoId: string | null } {
  const i = origem.indexOf(SEPARADOR);
  return i < 0 ? { data: origem, produtoId: null } : { data: origem.slice(0, i), produtoId: origem.slice(i + SEPARADOR.length) };
}

/** O que uma produção pediu de um ingrediente, numa unidade. */
export interface ParteDaCompra {
  origem: OrigemDaCompra;
  unidade: string;
  quantidade: number;
}

/** Um ingrediente na lista de compras: único pelo nome normalizado, com a parte de cada produção de origem. */
export interface ItemDaLista {
  chave: string;
  nome: string;
  partes: ParteDaCompra[];
}

/** Para cada produção (origem), as linhas de ingrediente marcadas como "Falta" (`chaveDoIngrediente`). */
export type FaltasDaProducao = Record<OrigemDaCompra, string[]>;

export type EstadoDoIngrediente = 'Disponível' | 'Falta' | 'Na lista de compras';

/** A linha de ingrediente da produção: nome e unidade normalizados (a mesma soma de `ingredientesParaComprar`). */
export const chaveDoIngrediente = (nome: string, unidade: string) => `${normalizarNome(nome)}|${normalizarNome(unidade)}`;
const chaveDoItem = (chaveDaLinha: string) => chaveDaLinha.split('|')[0];

/**
 * Põe o ingrediente na lista com a sua origem. Já na lista: outra produção soma (nova parte); a mesma produção, na
 * mesma unidade, não muda nada (nunca duplica).
 */
export function adicionarNaLista(
  lista: readonly ItemDaLista[],
  ingrediente: { nome: string; unidade: string; quantidade: number },
  origem: OrigemDaCompra,
): ItemDaLista[] {
  const chave = normalizarNome(ingrediente.nome);
  const parte: ParteDaCompra = { origem, unidade: ingrediente.unidade, quantidade: ingrediente.quantidade };
  const atual = lista.find((i) => i.chave === chave);
  if (!atual) return [...lista, { chave, nome: ingrediente.nome, partes: [parte] }];
  const unidade = normalizarNome(ingrediente.unidade);
  if (atual.partes.some((p) => p.origem === origem && normalizarNome(p.unidade) === unidade)) return [...lista];
  return lista.map((i) => (i === atual ? { ...i, partes: [...i.partes, parte] } : i));
}

/** Tira a parte de uma produção (só a da unidade, se dada); o item sem parte nenhuma sai da lista. */
export function tirarOrigem(lista: readonly ItemDaLista[], chave: string, origem: OrigemDaCompra, unidade?: string): ItemDaLista[] {
  return lista
    .map((i) =>
      i.chave !== chave
        ? i
        : { ...i, partes: i.partes.filter((p) => p.origem !== origem || (unidade !== undefined && normalizarNome(p.unidade) !== normalizarNome(unidade))) },
    )
    .filter((i) => i.partes.length > 0);
}

/** Quantidade somada por unidade (na ordem em que as unidades apareceram). */
export function quantidadesDoItem(item: ItemDaLista): { unidade: string; quantidade: number }[] {
  const soma = new Map<string, { unidade: string; quantidade: number }>();
  for (const p of item.partes) {
    const k = normalizarNome(p.unidade);
    const atual = soma.get(k);
    if (atual) atual.quantidade += p.quantidade;
    else soma.set(k, { unidade: p.unidade, quantidade: p.quantidade });
  }
  return [...soma.values()];
}

/** Desmarca a falta de uma linha numa produção. */
export function tirarFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  return limpar({ ...faltas, [origem]: (faltas[origem] ?? []).filter((c) => c !== chaveDaLinha) });
}

/** Marca a falta de uma linha numa produção (sem repetir). */
export function porFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  const atuais = faltas[origem] ?? [];
  return atuais.includes(chaveDaLinha) ? { ...faltas } : { ...faltas, [origem]: [...atuais, chaveDaLinha] };
}

/** Ao remover um item da lista: as linhas dele voltam a "Disponível" em todas as produções. */
export function tirarFaltasDoItem(faltas: FaltasDaProducao, chaveDoItemDaLista: string): FaltasDaProducao {
  return limpar(Object.fromEntries(Object.entries(faltas).map(([origem, chaves]) => [origem, chaves.filter((c) => chaveDoItem(c) !== chaveDoItemDaLista)])));
}

const limpar = (faltas: FaltasDaProducao): FaltasDaProducao => Object.fromEntries(Object.entries(faltas).filter(([, chaves]) => chaves.length > 0));

/** Disponível (padrão) · Falta (marcada, mas fora da lista) · Na lista de compras (marcada e com esta produção na lista). */
export function estadoDoIngrediente(chaveDaLinha: string, origem: OrigemDaCompra, faltas: FaltasDaProducao, lista: readonly ItemDaLista[]): EstadoDoIngrediente {
  if (!(faltas[origem] ?? []).includes(chaveDaLinha)) return 'Disponível';
  const [nome, unidade] = chaveDaLinha.split('|');
  const item = lista.find((i) => i.chave === nome);
  const naLista = item?.partes.some((p) => p.origem === origem && normalizarNome(p.unidade) === unidade);
  return naLista ? 'Na lista de compras' : 'Falta';
}

/**
 * O estado de uma linha de ingrediente dentro de um produto da produção, e de qual origem ele vem: a do produto ou,
 * nos dados antigos, a do dia inteiro (que vale para todos os produtos da data). Disponível não tem origem.
 */
export function estadoNoProduto(
  chaveDaLinha: string,
  origemDaData: OrigemDaCompra,
  produtoId: string,
  faltas: FaltasDaProducao,
  lista: readonly ItemDaLista[],
): { estado: EstadoDoIngrediente; origem: OrigemDaCompra | null } {
  for (const origem of [origemDoProduto(origemDaData, produtoId), origemDaData]) {
    const estado = estadoDoIngrediente(chaveDaLinha, origem, faltas, lista);
    if (estado !== 'Disponível') return { estado, origem };
  }
  return { estado: 'Disponível', origem: null };
}
