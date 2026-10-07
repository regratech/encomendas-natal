import { normalizarNome } from './custos';

/**
 * De onde veio um item da lista de compras: um produto da produção ("produto:bolo", ver `origemDoProduto`). A produção
 * não tem mais data (07/10/2026): as origens antigas "data::produto" viram a do produto e as antigas só da data (ou
 * "sem-data") viram `ORIGEM_GERAL`, que vale para todos os produtos (ver `migrarLista` e `migrarFaltas`).
 */
export type OrigemDaCompra = string;
export const ORIGEM_GERAL = 'geral';

const PREFIXO = 'produto:';
const SEPARADOR_ANTIGO = '::';
/** Folga das contas com quantidades quebradas (116,666… g). */
const FOLGA = 1e-3;

/** A origem de um produto na produção. */
export const origemDoProduto = (produtoId: string): OrigemDaCompra => `${PREFIXO}${produtoId}`;

/** O produto de uma origem; `ORIGEM_GERAL` (marca antiga, de todos os produtos) não tem produto. */
export const produtoDaOrigem = (origem: OrigemDaCompra): string | null => (origem.startsWith(PREFIXO) ? origem.slice(PREFIXO.length) : null);

/** Uma origem guardada, antiga ou nova, no formato de hoje: "data::produto" vira a do produto; só a data vira a geral. */
export function migrarOrigem(origem: OrigemDaCompra): OrigemDaCompra {
  if (origem.startsWith(PREFIXO)) return origem;
  const i = origem.indexOf(SEPARADOR_ANTIGO);
  return i < 0 ? ORIGEM_GERAL : origemDoProduto(origem.slice(i + SEPARADOR_ANTIGO.length));
}

/** O que um produto pediu de um ingrediente, numa unidade, e quanto disso já foi comprado. */
export interface ParteDaCompra {
  origem: OrigemDaCompra;
  unidade: string;
  quantidade: number;
  /** Quanto já foi comprado ("Marcar como comprado"); o que passar disso continua pendente. */
  comprada?: number;
}

/** Um ingrediente na lista de compras: único pelo nome normalizado, com a parte de cada produto de origem. */
export interface ItemDaLista {
  chave: string;
  nome: string;
  partes: ParteDaCompra[];
}

/** Para cada origem, as linhas de ingrediente marcadas como "Falta" (`chaveDoIngrediente`). */
export type FaltasDaProducao = Record<OrigemDaCompra, string[]>;

export type EstadoDoIngrediente = 'Disponível' | 'Falta' | 'Na lista de compras' | 'Comprado';

/** A linha de ingrediente da produção: nome e unidade normalizados (a mesma soma de `ingredientesParaComprar`). */
export const chaveDoIngrediente = (nome: string, unidade: string) => `${normalizarNome(nome)}|${normalizarNome(unidade)}`;
const chaveDoItem = (chaveDaLinha: string) => chaveDaLinha.split('|')[0];
const mesmaParte = (p: ParteDaCompra, origem: OrigemDaCompra, unidade: string) => p.origem === origem && normalizarNome(p.unidade) === normalizarNome(unidade);

/** O que ainda falta comprar de uma parte. */
export const pendenteDaParte = (p: ParteDaCompra) => Math.max(0, p.quantidade - (p.comprada ?? 0));
const temPendente = (p: ParteDaCompra) => pendenteDaParte(p) > FOLGA;
const temComprada = (p: ParteDaCompra) => (p.comprada ?? 0) > 0;

/** Ainda há o que comprar do item (fica na lista pendente). */
export const itemPendente = (i: ItemDaLista) => i.partes.some(temPendente);
/** Algo do item já foi comprado (fica em "Comprados"). */
export const itemComprado = (i: ItemDaLista) => i.partes.some(temComprada);

/** A necessidade de hoje passa do que a parte já pede (nova necessidade: só a diferença entra como pendente). */
export const pedeMais = (parte: ParteDaCompra, necessidade: number) => necessidade > parte.quantidade + FOLGA;

/** A parte de uma origem para a linha de ingrediente (`chaveDoIngrediente`), se houver. */
export function parteDaLinha(chaveDaLinha: string, origem: OrigemDaCompra, lista: readonly ItemDaLista[]): ParteDaCompra | undefined {
  const [nome, unidade] = chaveDaLinha.split('|');
  return lista.find((i) => i.chave === nome)?.partes.find((p) => p.origem === origem && normalizarNome(p.unidade) === unidade);
}

/**
 * Põe o ingrediente na lista com a sua origem. Já na lista: outra origem soma (nova parte); a mesma origem, na mesma
 * unidade, nunca duplica: só cresce se a quantidade pedida for maior (a diferença fica pendente, mesmo com a parte
 * anterior já comprada).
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
  const existente = atual.partes.find((p) => mesmaParte(p, origem, ingrediente.unidade));
  if (!existente) return lista.map((i) => (i === atual ? { ...i, partes: [...i.partes, parte] } : i));
  if (!pedeMais(existente, ingrediente.quantidade)) return [...lista];
  return lista.map((i) =>
    i === atual ? { ...i, partes: i.partes.map((p) => (p === existente ? { ...p, quantidade: ingrediente.quantidade } : p)) } : i,
  );
}

/** Tira o que está pendente das partes que casam: a parte já comprada fica, só com o comprado; o item sem parte sai. */
function tirarPendentes(lista: readonly ItemDaLista[], chave: string, casa: (p: ParteDaCompra) => boolean): ItemDaLista[] {
  return lista
    .map((i) =>
      i.chave !== chave
        ? i
        : { ...i, partes: i.partes.flatMap((p) => (!casa(p) ? [p] : temComprada(p) ? [{ ...p, quantidade: p.comprada as number }] : [])) },
    )
    .filter((i) => i.partes.length > 0);
}

/** Tira o pendente de uma origem (só o da unidade, se dada); o que já foi comprado fica. */
export function tirarOrigem(lista: readonly ItemDaLista[], chave: string, origem: OrigemDaCompra, unidade?: string): ItemDaLista[] {
  return tirarPendentes(lista, chave, (p) => p.origem === origem && (unidade === undefined || normalizarNome(p.unidade) === normalizarNome(unidade)));
}

/** Remover da lista: tira o que falta comprar do item, em todas as origens; o que já foi comprado fica. */
export const tirarItem = (lista: readonly ItemDaLista[], chave: string): ItemDaLista[] => tirarPendentes(lista, chave, () => true);

/** "Marcar como comprado": tudo o que o item pede fica comprado (sai da lista pendente). */
export function marcarComoComprado(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista.map((i) => (i.chave !== chave ? i : { ...i, partes: i.partes.map((p) => ({ ...p, comprada: p.quantidade })) }));
}

/** "Desfazer" a compra: o item volta inteiro para a lista pendente. */
export function desfazerCompra(lista: readonly ItemDaLista[], chave: string): ItemDaLista[] {
  return lista.map((i) => (i.chave !== chave ? i : { ...i, partes: i.partes.map(({ origem, unidade, quantidade }) => ({ origem, unidade, quantidade })) }));
}

/**
 * Quantidade somada por unidade (na ordem em que as unidades apareceram): o que ainda falta comprar (padrão), o que
 * já foi comprado ou o total pedido.
 */
export function quantidadesDoItem(item: ItemDaLista, qual: 'pendente' | 'comprada' | 'total' = 'pendente'): { unidade: string; quantidade: number }[] {
  const valor = (p: ParteDaCompra) => (qual === 'pendente' ? pendenteDaParte(p) : qual === 'comprada' ? (p.comprada ?? 0) : p.quantidade);
  const soma = new Map<string, { unidade: string; quantidade: number }>();
  for (const p of item.partes) {
    const v = valor(p);
    if (!(v > FOLGA)) continue;
    const k = normalizarNome(p.unidade);
    const atual = soma.get(k);
    if (atual) atual.quantidade += v;
    else soma.set(k, { unidade: p.unidade, quantidade: v });
  }
  return [...soma.values()];
}

/** As origens das partes pendentes do item (ou, com 'comprada', das já compradas), sem repetir. */
export function origensDoItem(item: ItemDaLista, qual: 'pendente' | 'comprada' = 'pendente'): OrigemDaCompra[] {
  return [...new Set(item.partes.filter(qual === 'pendente' ? temPendente : temComprada).map((p) => p.origem))];
}

/** Desmarca a falta de uma linha numa origem. */
export function tirarFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  return limpar({ ...faltas, [origem]: (faltas[origem] ?? []).filter((c) => c !== chaveDaLinha) });
}

/** Marca a falta de uma linha numa origem (sem repetir). */
export function porFalta(faltas: FaltasDaProducao, origem: OrigemDaCompra, chaveDaLinha: string): FaltasDaProducao {
  const atuais = faltas[origem] ?? [];
  return atuais.includes(chaveDaLinha) ? { ...faltas } : { ...faltas, [origem]: [...atuais, chaveDaLinha] };
}

/** Ao remover um item da lista: as linhas dele deixam de estar marcadas em todas as origens. */
export function tirarFaltasDoItem(faltas: FaltasDaProducao, chaveDoItemDaLista: string): FaltasDaProducao {
  return limpar(Object.fromEntries(Object.entries(faltas).map(([origem, chaves]) => [origem, chaves.filter((c) => chaveDoItem(c) !== chaveDoItemDaLista)])));
}

const limpar = (faltas: FaltasDaProducao): FaltasDaProducao => Object.fromEntries(Object.entries(faltas).filter(([, chaves]) => chaves.length > 0));

/**
 * A lista guardada com as origens de hoje. Partes antigas que viram a mesma origem (o mesmo produto em datas
 * diferentes, ou várias datas sem produto) somam numa parte só, com o que já foi comprado; nada se perde.
 */
export function migrarLista(lista: readonly ItemDaLista[]): ItemDaLista[] {
  return lista.map((i) => {
    const partes: ParteDaCompra[] = [];
    for (const p of i.partes) {
      const origem = migrarOrigem(p.origem);
      const igual = partes.find((q) => mesmaParte(q, origem, p.unidade));
      if (!igual) partes.push({ ...p, origem });
      else {
        igual.quantidade += p.quantidade;
        if (p.comprada !== undefined || igual.comprada !== undefined) igual.comprada = (igual.comprada ?? 0) + (p.comprada ?? 0);
      }
    }
    return { ...i, partes };
  });
}

/** As faltas guardadas com as origens de hoje: as marcas antigas juntam-se na origem nova, sem repetir. */
export function migrarFaltas(faltas: FaltasDaProducao): FaltasDaProducao {
  let novas: FaltasDaProducao = {};
  for (const [origem, chaves] of Object.entries(faltas)) for (const c of chaves) novas = porFalta(novas, migrarOrigem(origem), c);
  return novas;
}

/**
 * Disponível (padrão) · Falta (marcada, mas fora da lista) · Na lista de compras (marcada, com algo desta origem a
 * comprar) · Comprado (o que esta origem pediu já foi comprado; não volta sozinho para a lista).
 */
export function estadoDoIngrediente(chaveDaLinha: string, origem: OrigemDaCompra, faltas: FaltasDaProducao, lista: readonly ItemDaLista[]): EstadoDoIngrediente {
  const parte = parteDaLinha(chaveDaLinha, origem, lista);
  if (parte && temComprada(parte) && !temPendente(parte)) return 'Comprado';
  if (!(faltas[origem] ?? []).includes(chaveDaLinha)) return 'Disponível';
  return parte ? 'Na lista de compras' : 'Falta';
}

/**
 * O estado de uma linha de ingrediente dentro de um produto da produção, de qual origem ele vem (a do produto ou, nos
 * dados antigos, a geral, que vale para todos os produtos) e se a linha está marcada como falta nessa origem.
 * Disponível não tem origem.
 */
export function estadoNoProduto(
  chaveDaLinha: string,
  produtoId: string,
  faltas: FaltasDaProducao,
  lista: readonly ItemDaLista[],
): { estado: EstadoDoIngrediente; origem: OrigemDaCompra | null; marcada: boolean } {
  for (const origem of [origemDoProduto(produtoId), ORIGEM_GERAL]) {
    const estado = estadoDoIngrediente(chaveDaLinha, origem, faltas, lista);
    if (estado !== 'Disponível') return { estado, origem, marcada: (faltas[origem] ?? []).includes(chaveDaLinha) };
  }
  return { estado: 'Disponível', origem: null, marcada: false };
}
