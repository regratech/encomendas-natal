/**
 * Cópia única de uma pasta `dados/` (um arquivo JSON por chave) para o Supabase: as chaves de dados vão para a tabela
 * `documentos` e as chaves de arquivo para o bucket `arquivos`. Pode repetir: o que já está igual no Supabase não é
 * enviado de novo. Nunca apaga nada (nem os arquivos da pasta, nem o que já está no Supabase).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arquivoDoValor, ehChaveDeArquivo, valorDoArquivo, type Documento, type Persistencia } from './armazenamento-supabase';

const EXTENSAO = '.json';

export interface ChaveDaPasta {
  chave: string;
  texto: string;
}

/** As chaves da pasta (o mesmo jeito de ler de `armazenamento.ts`) e os arquivos que não são JSON válido. */
export function lerPastaDeDados(pasta: string): { chaves: ChaveDaPasta[]; invalidas: string[] } {
  const chaves: ChaveDaPasta[] = [];
  const invalidas: string[] = [];
  for (const arquivo of readdirSync(pasta).sort()) {
    if (!arquivo.endsWith(EXTENSAO)) continue; // .tmp de uma gravação interrompida fica de fora
    const chave = decodeURIComponent(arquivo.slice(0, -EXTENSAO.length));
    const texto = readFileSync(join(pasta, arquivo), 'utf8');
    try {
      JSON.parse(texto);
      chaves.push({ chave, texto });
    } catch {
      invalidas.push(chave);
    }
  }
  return { chaves, invalidas };
}

export interface Contagem {
  novos: number;
  diferentes: number;
  iguais: number;
  bytes: number;
}
export interface ResultadoDaMigracao {
  documentos: Contagem;
  arquivos: Contagem;
  invalidas: string[];
  /** As chaves enviadas (ou que seriam enviadas, no ensaio). */
  enviadas: string[];
}

const contagem = (): Contagem => ({ novos: 0, diferentes: 0, iguais: 0, bytes: 0 });
/** O mesmo JSON, escrito do mesmo jeito (a tabela devolve o valor sem espaços extras). */
const normalizado = (texto: string) => JSON.stringify(JSON.parse(texto));
const iguais = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

/** Lote de documentos de até ~4 MB por envio. */
function emLotes(documentos: Documento[], limite = 4 * 1024 * 1024): Documento[][] {
  const lotes: Documento[][] = [];
  let atual: Documento[] = [];
  let tamanho = 0;
  for (const d of documentos) {
    if (atual.length && tamanho + d.valor.length > limite) {
      lotes.push(atual);
      atual = [];
      tamanho = 0;
    }
    atual.push(d);
    tamanho += d.valor.length;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

/** Compara a pasta com o Supabase e, fora do ensaio (`ensaio: true`), envia o que é novo ou diferente. */
export async function migrarParaSupabase(pasta: string, persistencia: Persistencia, { ensaio }: { ensaio: boolean }): Promise<ResultadoDaMigracao> {
  const { chaves, invalidas } = lerPastaDeDados(pasta);
  const remotos = new Map((await persistencia.lerDocumentos()).map((d) => [d.chave, d.valor]));
  const arquivosRemotos = new Set(await persistencia.listarArquivos());
  const resultado: ResultadoDaMigracao = { documentos: contagem(), arquivos: contagem(), invalidas, enviadas: [] };
  const documentosParaEnviar: Documento[] = [];
  const arquivosParaEnviar: ChaveDaPasta[] = [];

  for (const item of chaves) {
    if (ehChaveDeArquivo(item.chave)) {
      const conta = resultado.arquivos;
      const local = arquivoDoValor(item.texto);
      conta.bytes += local.bytes.byteLength;
      if (!arquivosRemotos.has(item.chave)) conta.novos++;
      else {
        const remoto = await persistencia.baixarArquivo(item.chave);
        if (remoto && remoto.tipo === local.tipo && iguais(remoto.bytes, local.bytes) && valorDoArquivo(remoto) === item.texto) {
          conta.iguais++;
          continue;
        }
        conta.diferentes++;
      }
      arquivosParaEnviar.push(item);
    } else {
      const conta = resultado.documentos;
      conta.bytes += Buffer.byteLength(item.texto, 'utf8');
      const remoto = remotos.get(item.chave);
      if (remoto === undefined) conta.novos++;
      else if (normalizado(remoto) === normalizado(item.texto)) {
        conta.iguais++;
        continue;
      } else conta.diferentes++;
      documentosParaEnviar.push({ chave: item.chave, valor: item.texto });
    }
  }
  resultado.enviadas = [...arquivosParaEnviar.map((a) => a.chave), ...documentosParaEnviar.map((d) => d.chave)];
  if (ensaio) return resultado;

  // os arquivos antes dos documentos que apontam para eles (como a fila do servidor)
  for (const item of arquivosParaEnviar) await persistencia.enviarArquivo(item.chave, arquivoDoValor(item.texto));
  for (const lote of emLotes(documentosParaEnviar)) await persistencia.gravarDocumentos(lote);
  return resultado;
}

const linha = (nome: string, c: Contagem) =>
  `${nome}: ${c.novos} novo(s), ${c.diferentes} diferente(s), ${c.iguais} igual(is); ${(c.bytes / 1024).toFixed(1)} KB na pasta.`;

export function textoDaMigracao(r: ResultadoDaMigracao, ensaio: boolean): string {
  return [
    ensaio ? 'Ensaio: nada foi enviado ao Supabase.' : 'Cópia para o Supabase concluída.',
    linha('Documentos (tabela documentos)', r.documentos),
    linha('Arquivos (bucket arquivos)', r.arquivos),
    `${ensaio ? 'Seriam enviadas' : 'Enviadas'}: ${r.enviadas.length} chave(s).`,
    ...(r.invalidas.length ? [`Arquivos que não são JSON válido (ficaram de fora): ${r.invalidas.join(', ')}.`] : []),
  ].join('\n');
}
