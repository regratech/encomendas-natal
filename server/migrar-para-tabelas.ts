/**
 * Fase B2: cópia da tabela `documentos` (uma linha por chave, a lista inteira no valor) para as tabelas de cada coleção
 * (uma linha por registro) e para `configuracoes`. A tabela `documentos` só é LIDA: nada nela muda.
 *
 * - `ensaio`: lê e mostra o que iria para cada tabela (quantas linhas e o resumo do conteúdo), sem gravar nada;
 * - `copiar`: grava cada chave completa (pode repetir: o resultado é sempre o mesmo), tira das tabelas as chaves que não
 *   estão em `documentos`, acerta o contador dos pedidos e confere tudo no fim;
 * - `verificar`: monta de novo cada chave a partir das tabelas e compara com o valor de `documentos` (precisa ser igual).
 */
import { createHash } from 'node:crypto';
import type { Documento } from './armazenamento-supabase';
import { ehChaveDeArquivo } from './armazenamento-supabase';
import { lerTudoDasTabelas, type PersistenciaEmTabelas } from './armazenamento-em-tabelas';
import { COLECOES, CONTADOR_DOS_PEDIDOS, estadoDoValor, mudancaDaChave, textoDoEstado, type Estado } from './tabelas';

const CHAVE_DO_ULTIMO_NUMERO = 'encomendas:ultimo-numero';
const CHAVE_DOS_PEDIDOS = 'encomendas:pedidos';
const CHAVE_DAS_MOVIMENTACOES = 'encomendas:movimentacoes';

export const resumo = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex').slice(0, 16);

export interface ItemDoPlano {
  chave: string;
  /** A tabela da coleção, ou `configuracoes`. */
  destino: string;
  linhas: number;
  bytes: number;
  resumo: string;
  estado: Estado;
}

export interface Plano {
  itens: ItemDoPlano[];
  /** O que impediria a cópia (números repetidos, chaves de lista que não viraram linhas). */
  problemas: string[];
  avisos: string[];
  /** O último número de pedido já usado (o contador começa dele). */
  ultimoNumero: number;
}

/** Os valores repetidos de um campo nos registros de uma coleção. */
function repetidos(estado: Estado, campo: string): string[] {
  if (estado.tipo !== 'colecao') return [];
  const vistos = new Map<string, number>();
  for (const { texto } of estado.linhas.values()) {
    const valor = (JSON.parse(texto) as Record<string, unknown>)[campo];
    if (valor === undefined || valor === null) continue;
    vistos.set(String(valor), (vistos.get(String(valor)) ?? 0) + 1);
  }
  return [...vistos].filter(([, n]) => n > 1).map(([v]) => v);
}

/** O que vai para onde, a partir das linhas de `documentos`. */
export function planejarCopia(documentos: Documento[]): Plano {
  const plano: Plano = { itens: [], problemas: [], avisos: [], ultimoNumero: 0 };
  for (const { chave, valor } of [...documentos].sort((a, b) => (a.chave < b.chave ? -1 : 1))) {
    if (ehChaveDeArquivo(chave)) {
      plano.avisos.push(`A chave de arquivo ${chave} está em documentos; fica de fora (os arquivos ficam no bucket).`);
      continue;
    }
    const estado = estadoDoValor(chave, valor)!;
    if (COLECOES[chave] && estado.tipo !== 'colecao')
      plano.avisos.push(`A chave ${chave} não é uma lista de registros com ${COLECOES[chave].campoDoId} único: vai inteira para configuracoes.`);
    plano.itens.push({
      chave,
      destino: estado.tipo === 'colecao' ? estado.tabela : 'configuracoes',
      linhas: estado.tipo === 'colecao' ? estado.linhas.size : 1,
      bytes: Buffer.byteLength(valor, 'utf8'),
      resumo: resumo(valor),
      estado,
    });
    if (textoDoEstado(estado) !== valor) plano.problemas.push(`A chave ${chave} não volta igual depois de dividida em linhas.`);
    if (chave === CHAVE_DOS_PEDIDOS) {
      for (const n of repetidos(estado, 'numero')) plano.problemas.push(`Número de pedido repetido: ${n}.`);
      if (estado.tipo === 'colecao')
        for (const { texto } of estado.linhas.values()) {
          const numero = (JSON.parse(texto) as { numero?: unknown }).numero;
          if (typeof numero === 'number') plano.ultimoNumero = Math.max(plano.ultimoNumero, numero);
        }
    }
    if (chave === CHAVE_DAS_MOVIMENTACOES) for (const c of repetidos(estado, 'chaveDaOperacao')) plano.problemas.push(`Movimentação repetida: ${c}.`);
    if (chave === CHAVE_DO_ULTIMO_NUMERO) {
      const ultimo: unknown = JSON.parse(valor);
      if (typeof ultimo === 'number') plano.ultimoNumero = Math.max(plano.ultimoNumero, ultimo);
    }
  }
  return plano;
}

export interface Conferencia {
  iguais: string[];
  diferentes: string[];
  /** Em documentos e não nas tabelas. */
  faltando: string[];
  /** Nas tabelas e não em documentos. */
  sobrando: string[];
  avisos: string[];
}

/** Monta cada chave a partir das tabelas e compara com `documentos`. */
export async function verificarTabelas(documentos: Documento[], persistencia: PersistenciaEmTabelas): Promise<Conferencia> {
  const { estados, avisos } = await lerTudoDasTabelas(persistencia);
  const conferencia: Conferencia = { iguais: [], diferentes: [], faltando: [], sobrando: [], avisos };
  const origem = new Map(documentos.filter((d) => !ehChaveDeArquivo(d.chave)).map((d) => [d.chave, d.valor]));
  for (const [chave, valor] of origem) {
    const estado = estados.get(chave);
    if (!estado) conferencia.faltando.push(chave);
    else if (textoDoEstado(estado) === valor) conferencia.iguais.push(chave);
    else conferencia.diferentes.push(chave);
  }
  for (const chave of estados.keys()) if (!origem.has(chave)) conferencia.sobrando.push(chave);
  return conferencia;
}

export const conferenciaOk = (c: Conferencia) => c.diferentes.length === 0 && c.faltando.length === 0 && c.sobrando.length === 0 && c.avisos.length === 0;

export interface ResultadoDaCopia {
  plano: Plano;
  /** O último número do contador dos pedidos depois da cópia. */
  contador?: number;
  conferencia?: Conferencia;
}

/** Copia `documentos` para as tabelas (fora do ensaio) e confere. Com problemas no plano, não grava nada. */
export async function copiarParaTabelas(documentos: Documento[], persistencia: PersistenciaEmTabelas, { ensaio }: { ensaio: boolean }): Promise<ResultadoDaCopia> {
  const plano = planejarCopia(documentos);
  if (ensaio || plano.problemas.length) return { plano };
  const { estados } = await lerTudoDasTabelas(persistencia);
  for (const item of plano.itens) {
    const mudanca = mudancaDaChave(item.chave, undefined, item.estado, true);
    if (mudanca) await persistencia.gravarChave(mudanca);
  }
  const copiadas = new Set(plano.itens.map((i) => i.chave));
  for (const chave of estados.keys()) if (!copiadas.has(chave)) await persistencia.gravarChave({ operacao: 'apagar', chave });
  const contador = await persistencia.garantirUltimoNumero(CONTADOR_DOS_PEDIDOS, plano.ultimoNumero);
  return { plano, contador, conferencia: await verificarTabelas(documentos, persistencia) };
}

export function textoDoPlano(plano: Plano): string[] {
  const porDestino = new Map<string, { chaves: string[]; linhas: number; bytes: number }>();
  for (const item of plano.itens) {
    const grupo = porDestino.get(item.destino) ?? { chaves: [], linhas: 0, bytes: 0 };
    grupo.chaves.push(item.chave);
    grupo.linhas += item.linhas;
    grupo.bytes += item.bytes;
    porDestino.set(item.destino, grupo);
  }
  return [
    'Por tabela:',
    ...[...porDestino].map(([destino, g]) => `  ${destino}: ${g.linhas} linha(s), ${(g.bytes / 1024).toFixed(1)} KB (${g.chaves.join(', ')})`),
    'Por chave (resumo do conteúdo):',
    ...plano.itens.map((i) => `  ${i.chave} → ${i.destino}: ${i.linhas} linha(s), resumo ${i.resumo}`),
    `Contador dos pedidos: começa do último número usado, ${plano.ultimoNumero} (o próximo pedido nunca fica abaixo de 5400).`,
    ...plano.avisos.map((a) => `Aviso: ${a}`),
    ...(plano.problemas.length ? ['PROBLEMAS (nada é gravado enquanto houver):', ...plano.problemas.map((p) => `  ${p}`)] : ['Nenhum problema.']),
  ];
}

export function textoDaConferencia(c: Conferencia): string[] {
  return [
    `Conferência: ${c.iguais.length} chave(s) iguais a documentos.`,
    ...(c.diferentes.length ? [`  Diferentes: ${c.diferentes.join(', ')}`] : []),
    ...(c.faltando.length ? [`  Faltando nas tabelas: ${c.faltando.join(', ')}`] : []),
    ...(c.sobrando.length ? [`  Sobrando nas tabelas: ${c.sobrando.join(', ')}`] : []),
    ...c.avisos.map((a) => `  Aviso: ${a}`),
    conferenciaOk(c) ? 'Tudo igual.' : 'HÁ DIFERENÇAS.',
  ];
}
