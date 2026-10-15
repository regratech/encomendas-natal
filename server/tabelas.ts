/**
 * Fase B2: as chaves de lista do armazenamento do servidor viram tabelas, uma linha por registro (ver a migração
 * `supabase/migrations/20261015123303_tabelas-por-entidade.sql`). Aqui fica a parte sem rede: que chave vai para que
 * tabela, como uma lista vira linhas (e volta igual) e o que mudou entre o que está no banco e o valor novo.
 */
import { CHAVES_DA_COZINHA } from '@/dados/repositorios-cozinha';
import { CHAVE_DA_EQUIPE, CHAVE_DOS_ENTREGADORES } from '@/dados/repositorios-entregas';
import { CHAVE_DAS_NOTIFICACOES, CHAVE_DOS_CONJUNTOS_PROPRIOS, CHAVE_DOS_PLANOS_DE_EVENTO, CHAVE_DOS_PRODUTOS } from '@/dados/repositorios';

export interface DefinicaoDaColecao {
  tabela: string;
  /** O campo que identifica o registro (único na lista). */
  campoDoId: string;
}

/** As chaves que guardam uma lista de registros e a tabela de cada uma. As outras chaves vão para `configuracoes`. */
export const COLECOES: Readonly<Record<string, DefinicaoDaColecao>> = {
  'encomendas:pedidos': { tabela: 'pedidos', campoDoId: 'id' },
  [CHAVE_DOS_PRODUTOS]: { tabela: 'produtos', campoDoId: 'id' },
  'encomendas:embalagens': { tabela: 'embalagens', campoDoId: 'id' },
  'encomendas:fornecedores': { tabela: 'fornecedores', campoDoId: 'id' },
  'encomendas:contas': { tabela: 'contas', campoDoId: 'id' },
  'encomendas:receitas': { tabela: 'receitas', campoDoId: 'id' },
  'encomendas:insumos': { tabela: 'insumos', campoDoId: 'id' },
  'encomendas:preparos': { tabela: 'preparos', campoDoId: 'id' },
  'encomendas:movimentacoes': { tabela: 'movimentacoes', campoDoId: 'id' },
  'encomendas:veiculos': { tabela: 'veiculos', campoDoId: 'id' },
  // os itens da lista de compras não têm id: a `chave` de cada um é única
  'encomendas:lista-de-compras': { tabela: 'itens_da_lista_de_compras', campoDoId: 'chave' },
  [CHAVES_DA_COZINHA.tarefas]: { tabela: 'tarefas_de_producao', campoDoId: 'id' },
  [CHAVE_DA_EQUIPE]: { tabela: 'equipe', campoDoId: 'id' },
  [CHAVES_DA_COZINHA.equipe]: { tabela: 'equipe_da_cozinha', campoDoId: 'id' },
  [CHAVE_DOS_ENTREGADORES]: { tabela: 'entregadores', campoDoId: 'id' },
  [CHAVE_DAS_NOTIFICACOES]: { tabela: 'notificacoes', campoDoId: 'id' },
  [CHAVE_DOS_CONJUNTOS_PROPRIOS]: { tabela: 'conjuntos_de_cores', campoDoId: 'id' },
  // rodada 5 (migração `20261015170000_planos-de-evento-e-responsaveis-das-etapas.sql`): precisa estar aplicada antes
  // de o servidor gravar estas chaves, senão a `gravar_chave` recusa a tabela
  [CHAVE_DOS_PLANOS_DE_EVENTO]: { tabela: 'planos_de_evento', campoDoId: 'id' },
  // o id de cada registro é "pedido|produto|bloco" (um responsável por etapa)
  [CHAVES_DA_COZINHA.responsaveis]: { tabela: 'responsaveis_das_etapas', campoDoId: 'id' },
};

/** O contador dos números dos pedidos (tabela `contadores`). */
export const CONTADOR_DOS_PEDIDOS = 'pedidos';

export interface Linha {
  id: string;
  ordem: number;
  /** O registro em texto JSON, exatamente como vai para a coluna `dados`. */
  texto: string;
}

/** O que está guardado no banco para uma chave. */
export type Estado = { tipo: 'colecao'; tabela: string; linhas: Map<string, { ordem: number; texto: string }> } | { tipo: 'valor'; texto: string };

/**
 * As linhas de uma lista, na ordem: cada registro (objeto) com o seu id (texto, único). `null` quando o valor não é uma
 * lista assim (então a chave vai inteira para `configuracoes`, sem perder nada).
 */
export function linhasDaLista(texto: string, campoDoId: string): Linha[] | null {
  let valor: unknown;
  try {
    valor = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!Array.isArray(valor)) return null;
  const vistos = new Set<string>();
  const linhas: Linha[] = [];
  for (const [ordem, registro] of valor.entries()) {
    if (registro === null || typeof registro !== 'object' || Array.isArray(registro)) return null;
    const id = (registro as Record<string, unknown>)[campoDoId];
    if (typeof id !== 'string' || id === '' || vistos.has(id)) return null;
    vistos.add(id);
    linhas.push({ id, ordem, texto: JSON.stringify(registro) });
  }
  return linhas;
}

/** A lista montada de volta, pela ordem (o mesmo texto que `JSON.stringify` da lista). */
export function textoDaLista(linhas: Iterable<{ ordem: number; texto: string; id?: string }>): string {
  const ordenadas = [...linhas].sort((a, b) => a.ordem - b.ordem || ((a.id ?? '') < (b.id ?? '') ? -1 : (a.id ?? '') > (b.id ?? '') ? 1 : 0));
  return `[${ordenadas.map((l) => l.texto).join(',')}]`;
}

/** Como uma chave fica no banco com este valor (`null`: a chave não existe). */
export function estadoDoValor(chave: string, texto: string | null): Estado | undefined {
  if (texto === null) return undefined;
  const colecao = COLECOES[chave];
  const linhas = colecao ? linhasDaLista(texto, colecao.campoDoId) : null;
  if (colecao && linhas) return { tipo: 'colecao', tabela: colecao.tabela, linhas: new Map(linhas.map((l) => [l.id, { ordem: l.ordem, texto: l.texto }])) };
  return { tipo: 'valor', texto };
}

/** O texto que a chave tem com este estado. */
export function textoDoEstado(estado: Estado): string {
  return estado.tipo === 'valor' ? estado.texto : textoDaLista([...estado.linhas].map(([id, l]) => ({ id, ...l })));
}

/** O que a função `gravar_chave` do banco recebe (uma chave, numa transação só). */
export type Mudanca =
  | { operacao: 'valor'; chave: string; valor: string }
  | { operacao: 'apagar'; chave: string }
  | {
      operacao: 'colecao';
      chave: string;
      tabela: string;
      total: number;
      completa: boolean;
      apagar: string[];
      gravar: { id: string; ordem: number; dados: string }[];
      ordens: { id: string; ordem: number }[];
    };

/**
 * O que mandar ao banco para a chave sair de `anterior` (o que o banco tem) e chegar a `desejado`. `null`: nada a fazer.
 * Numa coleção vão só as linhas novas ou mudadas, os ids que saíram e as posições que mudaram; com `completa`, vão todas
 * as linhas e o banco tira o que sobrar (para quando o que o servidor sabe do banco pode estar errado).
 */
export function mudancaDaChave(chave: string, anterior: Estado | undefined, desejado: Estado | undefined, completa = false): Mudanca | null {
  if (!desejado) return anterior || completa ? { operacao: 'apagar', chave } : null;
  if (desejado.tipo === 'valor') {
    if (!completa && anterior?.tipo === 'valor' && anterior.texto === desejado.texto) return null;
    return { operacao: 'valor', chave, valor: desejado.texto };
  }
  const antes = anterior?.tipo === 'colecao' && anterior.tabela === desejado.tabela && !completa ? anterior.linhas : new Map<string, { ordem: number; texto: string }>();
  const mudanca: Extract<Mudanca, { operacao: 'colecao' }> = {
    operacao: 'colecao',
    chave,
    tabela: desejado.tabela,
    total: desejado.linhas.size,
    completa,
    apagar: [...antes.keys()].filter((id) => !desejado.linhas.has(id)),
    gravar: [],
    ordens: [],
  };
  for (const [id, linha] of desejado.linhas) {
    const velha = antes.get(id);
    if (!velha || velha.texto !== linha.texto) mudanca.gravar.push({ id, ordem: linha.ordem, dados: linha.texto });
    else if (velha.ordem !== linha.ordem) mudanca.ordens.push({ id, ordem: linha.ordem });
  }
  const igual = anterior?.tipo === 'colecao' && anterior.tabela === desejado.tabela && !mudanca.apagar.length && !mudanca.gravar.length && !mudanca.ordens.length;
  return igual && !completa ? null : mudanca;
}
