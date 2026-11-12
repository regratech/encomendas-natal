/**
 * Novidades do Regra 3 (desenho `2026-11-09-central-de-avisos`, item 1): o histórico do que é criado ou mudado no Regra 3,
 * só no Regra 3 (os outros buffets não geram nem veem). Fica numa chave própria nos dados do Regra 3
 * (`CHAVE_DAS_NOVIDADES_DO_REGRA3`), com as últimas `MAXIMO_DE_NOVIDADES` entradas:
 *  - receita nova / alterada e produto novo / alterado (entram pelos repositórios, na mesma gravação);
 *  - produto que entrou ou saiu do Natal e receita oferecida (entram por Nossos modelos).
 *
 * Decisão da dona: um aviso por item por dia (o dia de São Paulo). As mudanças do mesmo item no mesmo dia viram uma entrada
 * só, com a hora da última. Escolhas nossas: o Natal e a receita oferecida são entradas à parte da mudança do conteúdo
 * (produto criado e alterado no mesmo dia continua "novo"); a entrada já compartilhada não muda mais (a mudança seguinte,
 * no mesmo dia, abre outra).
 *
 * A marca de "Compartilhado" das novidades do sistema (`novidades-do-sistema.ts`) fica no mesmo registro (`sistema`).
 */
import { emFrase } from '@/lib/titulo';
import { NOME_DOS_MODELOS } from './nome-dos-modelos';

export const CHAVE_DAS_NOVIDADES_DO_REGRA3 = 'encomendas:novidades-do-regra3';
export const MAXIMO_DE_NOVIDADES = 500;

export type TipoDaNovidade = 'receita-nova' | 'receita-alterada' | 'produto-novo' | 'produto-alterado' | 'natal-entrou' | 'natal-saiu' | 'receita-oferecida' | 'evento-novo';

/** Quando e com quantos buffets foi compartilhado (o aviso guarda a lista). */
export interface Compartilhamento {
  em: string;
  buffets: number;
  avisoId: string;
  /**
   * Proposta 10a (10/11/2026): todas as lojas que já receberam (somando os envios; `buffets` é quantas são). As marcas
   * antigas não têm: valem as do aviso `avisoId`.
   */
  para?: string[];
}

export interface NovidadeDoRegra3 {
  id: string;
  tipo: TipoDaNovidade;
  /** 'evento': um evento de Modelos festa salva (11/11/2026; só o aviso, sem copiar nem atualizar). */
  item: 'produto' | 'receita' | 'evento';
  /** O id do produto, da receita ou do evento no Regra 3. */
  itemId: string;
  /** O nome na última mudança. */
  nome: string;
  /** O dia em São Paulo (AAAA-MM-DD). */
  dia: string;
  /** A hora da última mudança (ISO). */
  em: string;
  /**
   * Proposta 10b (10/11/2026): o que mudou ("preço", "fotos"…), só nas entradas alteradas, juntando as mudanças do dia
   * (`camposQueMudaram`). As entradas antigas não têm.
   */
  mudou?: string[];
  compartilhado?: Compartilhamento;
}

export interface RegistroDoRegra3 {
  entradas: NovidadeDoRegra3[];
  /** As novidades do sistema já compartilhadas, pelo id delas. */
  sistema: Record<string, Compartilhamento>;
  /** As novidades (do sistema ou do registro, pelo id) que a administradora excluiu (11/11/2026): não aparecem mais para ela. */
  excluidas?: string[];
}

/** Quantos dias a lista de Novidades da Administração geral mostra (decisão da dona de 11/11/2026). */
export const DIAS_DAS_NOVIDADES_RECENTES = 30;

/**
 * As novidades da lista da Administração geral (decisão da dona de 11/11/2026), dos últimos
 * `DIAS_DAS_NOVIDADES_RECENTES` dias (pelo dia de São Paulo):
 *  - as do sistema (os ajustes e as novidades que publicamos), pela data delas;
 *  - as entradas do registro que a administradora já compartilhou (à mão), pela data do compartilhamento.
 * As entradas automáticas ainda não compartilhadas (produto ou receita novos ou alterados, Natal, receita oferecida,
 * evento) continuam no registro, para os avisos de "Atualizar", mas não aparecem.
 */
export function novidadesRecentes<S extends { data: string }>(
  dados: { sistema: readonly S[]; entradas: readonly NovidadeDoRegra3[] },
  agora: string,
): { sistema: S[]; entradas: NovidadeDoRegra3[] } {
  const hoje = new Date(`${diaEmSaoPaulo(agora)}T12:00:00Z`);
  const desde = new Date(hoje.getTime() - DIAS_DAS_NOVIDADES_RECENTES * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    sistema: dados.sistema.filter((n) => n.data >= desde),
    entradas: dados.entradas.filter((e) => e.compartilhado && diaEmSaoPaulo(e.compartilhado.em) >= desde),
  };
}

/** A marca de excluída numa novidade (uma vez só). */
export function comNovidadeExcluida(registro: RegistroDoRegra3, id: string): RegistroDoRegra3 {
  const excluidas = registro.excluidas ?? [];
  return excluidas.includes(id) ? registro : { ...registro, excluidas: [...excluidas, id] };
}

/** De onde vem o que é compartilhado: uma entrada do registro ou uma novidade do sistema. */
export type OrigemDaNovidade = { tipo: 'registro'; id: string } | { tipo: 'sistema'; id: string };

const FUSO = 'America/Sao_Paulo';
/** O dia (AAAA-MM-DD) em São Paulo. */
export const diaEmSaoPaulo = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** As mudanças que se juntam numa entrada só: o conteúdo, o Natal, a oferta. */
function grupoDo(tipo: TipoDaNovidade) {
  if (tipo === 'natal-entrou' || tipo === 'natal-saiu') return 'natal';
  if (tipo === 'receita-oferecida') return 'oferecida';
  if (tipo === 'evento-novo') return 'evento';
  return 'conteudo';
}
/** A entrada é de mudança do conteúdo (novo ou alterado), e não do Natal nem da oferta? */
export const ehDeConteudo = (tipo: TipoDaNovidade) => grupoDo(tipo) === 'conteudo';
const ehNova = (tipo: TipoDaNovidade) => tipo === 'receita-nova' || tipo === 'produto-novo';
const ehAlterada = (tipo: TipoDaNovidade) => tipo === 'receita-alterada' || tipo === 'produto-alterado';

/**
 * O que mudou num produto ou numa receita (proposta 10b): os nomes curtos das partes, sem repetir, na ordem de
 * `PARTES_DO_PRODUTO` / `PARTES_DA_RECEITA`. A vitrine do produto (à venda, esgotado, fora da vitrine) e as marcas da
 * cópia não contam; um campo que não está na lista vira "outros detalhes".
 */
const PARTES_DO_PRODUTO: [string, readonly string[]][] = [
  ['nome', ['nome']],
  ['categoria', ['categoria']],
  ['descrição', ['descricao']],
  ['preço', ['custo', 'percentualVenda', 'modoDePreco', 'precoInformado', 'unidadeDeVenda']],
  ['peso', ['pesoOuQuantidade', 'pesoUnitario', 'pesoReceita', 'unidade']],
  ['fotos', ['fotos', 'foto']],
  ['vídeos', ['videos', 'video', 'videoExterno']],
  ['embalagem', ['embalagemId']],
  ['receita', ['receitaId']],
];
const PARTES_DA_RECEITA: [string, readonly string[]][] = [
  ['nome', ['titulo']],
  ['categoria', ['categoria']],
  ['descrição', ['descricao']],
  ['itens da receita', ['blocos', 'componentes']],
  ['passo a passo', ['passos']],
  ['rendimento', ['rendimento']],
];
const OUTROS_DETALHES = 'outros detalhes';
const FORA_DA_COMPARACAO = new Set(['id', 'disponibilidade', 'ativo', 'origemNoRegra3', 'criadoNoAdm', 'copiadaSozinha']);
/** A ordem de todas as partes (para juntar as listas do dia sem bagunçar). */
const ORDEM_DAS_PARTES = [...new Set([...PARTES_DO_PRODUTO, ...PARTES_DA_RECEITA].map(([nome]) => nome)), OUTROS_DETALHES];
const emOrdem = (partes: Iterable<string>) => {
  const lista = new Set(partes);
  return ORDEM_DAS_PARTES.filter((p) => lista.has(p));
};
/** O valor como texto com as chaves em ordem (o mesmo valor com os campos noutra ordem dá o mesmo texto). */
const textoEstavel = (v: unknown): string =>
  JSON.stringify(v ?? null, (_chave, valor: unknown) =>
    valor && typeof valor === 'object' && !Array.isArray(valor) ? Object.fromEntries(Object.entries(valor).sort(([a], [b]) => a.localeCompare(b))) : valor,
  );

export function camposQueMudaram(item: 'produto' | 'receita', antes: object, depois: object): string[] {
  const a = antes as Record<string, unknown>;
  const d = depois as Record<string, unknown>;
  const partes = item === 'produto' ? PARTES_DO_PRODUTO : PARTES_DA_RECEITA;
  const parteDo = new Map(partes.flatMap(([nome, campos]) => campos.map((c) => [c, nome] as const)));
  const mudou = new Set<string>();
  for (const campo of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (FORA_DA_COMPARACAO.has(campo) || textoEstavel(a[campo]) === textoEstavel(d[campo])) continue;
    mudou.add(parteDo.get(campo) ?? OUTROS_DETALHES);
  }
  return emOrdem(mudou);
}

/**
 * A mudança no registro: junta com a entrada do mesmo item, do mesmo grupo e do mesmo dia (não compartilhada), ou abre
 * uma. O que mudou (`mudou`) se junta ao que a entrada já tinha.
 */
export function comNovidade(
  registro: RegistroDoRegra3,
  mudanca: Pick<NovidadeDoRegra3, 'tipo' | 'item' | 'itemId' | 'nome'> & { mudou?: readonly string[] },
  em: string,
): RegistroDoRegra3 {
  const dia = diaEmSaoPaulo(em);
  const grupo = grupoDo(mudanca.tipo);
  const existente = registro.entradas.find((e) => !e.compartilhado && e.dia === dia && e.item === mudanca.item && e.itemId === mudanca.itemId && grupoDo(e.tipo) === grupo);
  const tipo = existente && ehNova(existente.tipo) && grupo === 'conteudo' ? existente.tipo : mudanca.tipo;
  const base: NovidadeDoRegra3 = existente
    ? { ...existente, tipo, nome: mudanca.nome, em }
    : { id: globalThis.crypto.randomUUID(), tipo, item: mudanca.item, itemId: mudanca.itemId, nome: mudanca.nome, dia, em };
  const mudou = emOrdem([...(existente?.mudou ?? []), ...(mudanca.mudou ?? [])]);
  const entrada: NovidadeDoRegra3 = mudou.length && ehAlterada(tipo) ? { ...base, mudou } : base;
  return { ...registro, entradas: [entrada, ...registro.entradas.filter((e) => e.id !== entrada.id)].slice(0, MAXIMO_DE_NOVIDADES) };
}

/** A marca de "Compartilhado em … com … buffets" na entrada ou na novidade do sistema. */
export function comCompartilhamento(registro: RegistroDoRegra3, origem: OrigemDaNovidade, compartilhamento: Compartilhamento): RegistroDoRegra3 {
  if (origem.tipo === 'sistema') return { ...registro, sistema: { ...registro.sistema, [origem.id]: compartilhamento } };
  return { ...registro, entradas: registro.entradas.map((e) => (e.id === origem.id ? { ...e, compartilhado: compartilhamento } : e)) };
}

/** O registro guardado (texto da chave); nada guardado ou estragado vale como vazio. */
export function registroGuardado(texto: string | null): RegistroDoRegra3 {
  if (texto === null) return { entradas: [], sistema: {} };
  try {
    const valor = JSON.parse(texto) as Partial<RegistroDoRegra3> | null;
    const sistema = valor?.sistema && typeof valor.sistema === 'object' && !Array.isArray(valor.sistema) ? valor.sistema : {};
    return {
      entradas: Array.isArray(valor?.entradas) ? valor.entradas.filter((e) => !!e && typeof e === 'object' && typeof e.id === 'string') : [],
      sistema,
      ...(Array.isArray(valor?.excluidas) && { excluidas: valor.excluidas.filter((id): id is string => typeof id === 'string') }),
    };
  } catch {
    return { entradas: [], sistema: {} };
  }
}

/** O título de cada entrada (os sugeridos no desenho). */
export function tituloDaNovidade(e: NovidadeDoRegra3): string {
  const nome = emFrase(e.nome);
  switch (e.tipo) {
    case 'receita-nova':
      return `Receita nova: ${nome}`;
    case 'produto-novo':
      return `Produto novo: ${nome}`;
    case 'receita-alterada':
      return `Receita alterada: ${nome}`;
    case 'produto-alterado':
      return `Produto alterado: ${nome}`;
    case 'natal-entrou':
      return `Natal: ${nome} entrou`;
    case 'natal-saiu':
      return `Natal: ${nome} saiu`;
    case 'receita-oferecida':
      return `Receita oferecida: ${nome}`;
    case 'evento-novo':
      return `Evento novo: ${nome}`;
  }
}

/**
 * O texto do aviso "modelo atualizado" (o mesmo de "Avisar os buffets"). Vai às outras lojas, que conhecem o catálogo
 * de fora como "Festa salva" (proposta 13a, 10/11/2026).
 */
export const TEXTO_DO_AVISO_DE_MODELO = 'Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.';
/** TEXTOS PARA A DONA APROVAR: o texto que já vem escrito ao compartilhar (editável). */
export const TEXTO_DO_ITEM_NOVO = `Disponível em "${NOME_DOS_MODELOS}". Se desejar, copie para a sua loja.`;
export const TEXTO_DO_NATAL = `Veja os itens do Natal em "${NOME_DOS_MODELOS}", na aba "Eventos".`;
/** O texto do evento novo (11/11/2026; para a dona aprovar). */
export const textoDoEventoNovo = (nome: string) =>
  `Veja o evento "${emFrase(nome)}" em "${NOME_DOS_MODELOS}", na aba "Eventos". Você pode adicionar todos os itens à sua loja ou escolher os que quiser.`;

/** O texto que já vem escrito na janela de compartilhar. */
export function textoSugerido(e: NovidadeDoRegra3): string {
  if (ehAlterada(e.tipo)) return e.mudou?.length ? `Mudou: ${new Intl.ListFormat('pt-BR', { type: 'conjunction' }).format(e.mudou)}. ${TEXTO_DO_AVISO_DE_MODELO}` : TEXTO_DO_AVISO_DE_MODELO;
  if (e.tipo === 'natal-entrou' || e.tipo === 'natal-saiu') return TEXTO_DO_NATAL;
  if (e.tipo === 'evento-novo') return textoDoEventoNovo(e.nome);
  return TEXTO_DO_ITEM_NOVO;
}
