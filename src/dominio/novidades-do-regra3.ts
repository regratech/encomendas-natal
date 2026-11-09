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

export const CHAVE_DAS_NOVIDADES_DO_REGRA3 = 'encomendas:novidades-do-regra3';
export const MAXIMO_DE_NOVIDADES = 500;

export type TipoDaNovidade = 'receita-nova' | 'receita-alterada' | 'produto-novo' | 'produto-alterado' | 'natal-entrou' | 'natal-saiu' | 'receita-oferecida';

/** Quando e com quantos buffets foi compartilhado (o aviso guarda a lista). */
export interface Compartilhamento {
  em: string;
  buffets: number;
  avisoId: string;
}

export interface NovidadeDoRegra3 {
  id: string;
  tipo: TipoDaNovidade;
  item: 'produto' | 'receita';
  /** O id do produto ou da receita no Regra 3. */
  itemId: string;
  /** O nome na última mudança. */
  nome: string;
  /** O dia em São Paulo (AAAA-MM-DD). */
  dia: string;
  /** A hora da última mudança (ISO). */
  em: string;
  compartilhado?: Compartilhamento;
}

export interface RegistroDoRegra3 {
  entradas: NovidadeDoRegra3[];
  /** As novidades do sistema já compartilhadas, pelo id delas. */
  sistema: Record<string, Compartilhamento>;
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
  return 'conteudo';
}
const ehNova = (tipo: TipoDaNovidade) => tipo === 'receita-nova' || tipo === 'produto-novo';

/** A mudança no registro: junta com a entrada do mesmo item, do mesmo grupo e do mesmo dia (não compartilhada), ou abre uma. */
export function comNovidade(registro: RegistroDoRegra3, mudanca: Pick<NovidadeDoRegra3, 'tipo' | 'item' | 'itemId' | 'nome'>, em: string): RegistroDoRegra3 {
  const dia = diaEmSaoPaulo(em);
  const grupo = grupoDo(mudanca.tipo);
  const existente = registro.entradas.find((e) => !e.compartilhado && e.dia === dia && e.item === mudanca.item && e.itemId === mudanca.itemId && grupoDo(e.tipo) === grupo);
  const tipo = existente && ehNova(existente.tipo) && grupo === 'conteudo' ? existente.tipo : mudanca.tipo;
  const entrada: NovidadeDoRegra3 = existente
    ? { ...existente, tipo, nome: mudanca.nome, em }
    : { id: globalThis.crypto.randomUUID(), tipo, item: mudanca.item, itemId: mudanca.itemId, nome: mudanca.nome, dia, em };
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
  }
}

/** O texto do aviso "modelo atualizado" (o mesmo de "Avisar os buffets"). */
export const TEXTO_DO_AVISO_DE_MODELO = 'Você pode atualizar a sua cópia com a versão do Regra 3 ou continuar com a sua.';
/** TEXTOS PARA A DONA APROVAR: o texto que já vem escrito ao compartilhar (editável). */
export const TEXTO_DO_ITEM_NOVO = 'Já está em "Nossos modelos". Se quiser, copie para o seu buffet.';
export const TEXTO_DO_NATAL = 'Veja os itens do Natal em "Nossos modelos", na aba "Eventos".';

/** O texto que já vem escrito na janela de compartilhar. */
export function textoSugerido(e: NovidadeDoRegra3): string {
  if (e.tipo === 'receita-alterada' || e.tipo === 'produto-alterado') return TEXTO_DO_AVISO_DE_MODELO;
  if (e.tipo === 'natal-entrou' || e.tipo === 'natal-saiu') return TEXTO_DO_NATAL;
  return TEXTO_DO_ITEM_NOVO;
}
