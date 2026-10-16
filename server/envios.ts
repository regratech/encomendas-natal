/**
 * Arquivos que as telas mandam (fotos e vídeos dos produtos, comprovantes, imagens das embalagens, o logo) NUNCA vão
 * dentro do pedido à API (a Vercel aceita no máximo 4,5 MB por pedido). O caminho, desde 16/10/2026:
 *
 *  1. a tela pede `POST /api/envios` com o tipo e o tamanho; o servidor confere quem é (administrador ou cliente), o
 *     tipo e o tamanho, e devolve um endereço de envio curto e assinado (o do Storage do Supabase, ou o da própria API
 *     no computador) e o id do envio;
 *  2. a tela manda o arquivo direto para esse endereço;
 *  3. a chamada que grava o registro leva só a referência `envio:<id>` no lugar do arquivo. Antes de rodar as regras,
 *     o servidor busca o arquivo enviado, confere de novo o tipo (pelos primeiros bytes), o tamanho e quem pode, põe o
 *     arquivo no lugar da referência (as regras de sempre conferem os limites de cada caso) e apaga o envio.
 *
 * `remotos.ts` faz os passos 1 e 2 sozinho para qualquer arquivo (data URL) que uma tela mande: nenhuma tela mudou.
 */
import { TAMANHO_MAXIMO_DO_COMPROVANTE, TIPOS_DO_COMPROVANTE } from '@/dominio/pedidos';
import { TAMANHO_MAXIMO_DO_VIDEO, TIPOS_DA_IMAGEM, TIPOS_DO_VIDEO } from '@/dominio/produtos';

/** Onde cada envio fica guardado até a gravação que o usa (no bucket `arquivos`). */
export const PREFIXO_DOS_ENVIOS = 'encomendas:envio:';
const REFERENCIA = /^envio:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/**
 * O tamanho máximo de um envio deste tipo: imagens e PDF até 2 MB, vídeos até o limite dos vídeos dos produtos. O tipo
 * exato (e o limite menor de cada caso: foto, logo, comprovante) quem confere são as regras, com as mensagens delas.
 */
export function limiteDoEnvio(tipo: string): number | undefined {
  if (!/^[a-z]+\/[\w.+-]+$/.test(tipo)) return undefined;
  if (tipo.startsWith('image/') || tipo === 'application/pdf') return TAMANHO_MAXIMO_DO_COMPROVANTE;
  if (tipo.startsWith('video/')) return TAMANHO_MAXIMO_DO_VIDEO;
  return undefined;
}

/** Os tipos que se conferem pelos primeiros bytes (um arquivo destes precisa ser o que diz). */
const CONHECIDOS: readonly string[] = [...TIPOS_DA_IMAGEM, ...TIPOS_DO_COMPROVANTE, ...TIPOS_DO_VIDEO];

export const MENSAGEM_ENVIO_INVALIDO = 'Tipo ou Tamanho de Arquivo Não Aceito.';
export const MENSAGEM_ENVIO_SUMIU = 'O Arquivo Enviado Não Foi Encontrado. Envie de Novo.';

/** O que impede este envio (tipo, tamanho, quem); vazio quando pode. */
export function recusaDoEnvio(tipo: unknown, tamanho: unknown, quem: 'adm' | 'cliente'): string {
  const limite = typeof tipo === 'string' ? limiteDoEnvio(tipo) : undefined;
  if (limite === undefined) return MENSAGEM_ENVIO_INVALIDO;
  // o cliente só manda comprovante: foto ou PDF
  if (quem === 'cliente' && !(tipo as string).startsWith('image/') && tipo !== 'application/pdf') return MENSAGEM_ENVIO_INVALIDO;
  if (typeof tamanho !== 'number' || !Number.isInteger(tamanho) || tamanho <= 0 || tamanho > limite) return MENSAGEM_ENVIO_INVALIDO;
  return '';
}

/** O tipo pelos primeiros bytes do arquivo (não pelo que o navegador disse). */
export function tipoPelosBytes(b: Uint8Array): string | undefined {
  const ascii = (inicio: number, fim: number) => String.fromCharCode(...b.subarray(inicio, fim));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  if (ascii(4, 8) === 'ftyp') return 'video/mp4';
  return undefined;
}

/**
 * Confere o arquivo enviado (o valor guardado: uma data URL em JSON) e devolve a data URL para as regras, ou a recusa.
 * O tipo precisa ser aceito, bater com os primeiros bytes e caber no limite.
 */
export function arquivoDoEnvio(valor: string | null, quem: 'adm' | 'cliente'): { dataUrl: string } | { recusa: string } {
  if (valor === null) return { recusa: MENSAGEM_ENVIO_SUMIU };
  let dataUrl: unknown;
  try {
    dataUrl = JSON.parse(valor);
  } catch {
    return { recusa: MENSAGEM_ENVIO_INVALIDO };
  }
  const achado = typeof dataUrl === 'string' ? /^data:([^;,]+);base64,/.exec(dataUrl.slice(0, 200)) : null;
  if (!achado) return { recusa: MENSAGEM_ENVIO_INVALIDO };
  const bytes = Buffer.from((dataUrl as string).slice(achado[0].length, achado[0].length + 64), 'base64');
  const tamanho = Buffer.byteLength((dataUrl as string).slice(achado[0].length), 'base64');
  if (recusaDoEnvio(achado[1], tamanho, quem)) return { recusa: MENSAGEM_ENVIO_INVALIDO };
  // um tipo conhecido precisa ser o que os primeiros bytes dizem; os outros as regras recusam com a mensagem delas
  const pelosBytes = tipoPelosBytes(bytes);
  if (pelosBytes && pelosBytes !== achado[1] && CONHECIDOS.includes(achado[1])) return { recusa: MENSAGEM_ENVIO_INVALIDO };
  return { dataUrl: dataUrl as string };
}

/** O id de uma referência `envio:<id>` (ou `undefined`). */
export const idDaReferencia = (v: unknown): string | undefined => (typeof v === 'string' ? REFERENCIA.exec(v)?.[1] : undefined);

/** As referências de envio que aparecem nos argumentos (em qualquer profundidade). */
export function referenciasDosArgumentos(valor: unknown, achadas = new Set<string>()): Set<string> {
  const id = idDaReferencia(valor);
  if (id) achadas.add(id);
  else if (Array.isArray(valor)) for (const v of valor) referenciasDosArgumentos(v, achadas);
  else if (valor && typeof valor === 'object') for (const v of Object.values(valor)) referenciasDosArgumentos(v, achadas);
  return achadas;
}

/** Os argumentos com cada referência trocada pelo arquivo. */
export function trocarReferencias(valor: unknown, arquivos: Map<string, string>): unknown {
  const id = idDaReferencia(valor);
  if (id) return arquivos.get(id);
  if (Array.isArray(valor)) return valor.map((v) => trocarReferencias(v, arquivos));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, trocarReferencias(v, arquivos)]));
  return valor;
}
