/**
 * O "localStorage" do servidor guardado no Supabase (fase A da mudança): a mesma interface `Storage` de
 * `armazenamento.ts`, com as mesmas chaves e os mesmos valores, mas sem arquivos em `dados/`.
 *
 * - As chaves de dados ficam na tabela `public.documentos` (uma linha por chave, o valor em JSON).
 * - As chaves de arquivo (fotos e vídeos dos produtos, imagens das embalagens, comprovantes e os logos do buffet) ficam no
 *   bucket privado `arquivos` do Storage, como arquivo de verdade (os bytes e o tipo), e não como texto.
 *
 * Os repositórios leem e gravam na hora (sem esperar a rede), então tudo é carregado para a memória ao ligar e as leituras
 * saem da memória. Cada gravação ou remoção entra numa fila que manda as mudanças para o Supabase em ordem, em lotes
 * (a última mudança de cada chave vale), e tenta de novo, com espera crescente, quando a rede ou o Supabase falham.
 * Ao desligar, `esvaziar()` espera a fila terminar.
 *
 * Só o servidor fala com o Supabase, com a chave secreta (nunca vai para o navegador).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { buscarMedido } from './medicao';
import { CHAVE_DA_CAPA_DO_BUFFET, CHAVE_DO_LOGO_DO_BUFFET, CHAVE_DO_LOGO_ESCURO_DO_BUFFET } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { PREFIXO_DOS_ANEXOS } from '@/dominio/anexos-do-aviso';
import { join } from 'node:path';
import type { ArmazenamentoDoServidor } from './armazenamento';
import { REGRA_3 } from './buffets';

export const TABELA = 'documentos';
export const BUCKET = 'arquivos';

/** As chaves cujo valor é um arquivo (data URL): vão para o Storage, não para a tabela. */
export const PREFIXOS_DE_ARQUIVO = [PREFIXO_DAS_MIDIAS, 'encomendas:embalagem-imagem:', 'encomendas:comprovante:', 'encomendas:envio:', PREFIXO_DOS_ANEXOS] as const;
export const CHAVES_DE_ARQUIVO = [CHAVE_DO_LOGO_DO_BUFFET, CHAVE_DO_LOGO_ESCURO_DO_BUFFET, CHAVE_DA_CAPA_DO_BUFFET] as const;
export const ehChaveDeArquivo = (chave: string) =>
  (CHAVES_DE_ARQUIVO as readonly string[]).includes(chave) || PREFIXOS_DE_ARQUIVO.some((p) => chave.startsWith(p));

// ---------------------------------------------------------------------------------------------------------------------
// Arquivo ⇄ valor guardado

export interface Arquivo {
  bytes: Uint8Array;
  /** Tipo do conteúdo (ex.: image/png), sem parâmetros. */
  tipo: string;
}

/** Tipo usado quando o valor não é uma data URL comum: o texto JSON vai como está e volta igual. */
export const TIPO_DO_VALOR_EM_TEXTO = 'application/vnd.encomendas.valor+json';

/** O valor guardado (texto JSON) a partir do arquivo do Storage. */
export function valorDoArquivo(arquivo: Arquivo): string {
  const bytes = Buffer.from(arquivo.bytes.buffer, arquivo.bytes.byteOffset, arquivo.bytes.byteLength);
  if (arquivo.tipo === TIPO_DO_VALOR_EM_TEXTO) return bytes.toString('utf8');
  return JSON.stringify(`data:${arquivo.tipo};base64,${bytes.toString('base64')}`);
}

/**
 * O arquivo a guardar no Storage. Uma data URL em base64 vira os bytes com o tipo dela; qualquer outro valor (ou uma
 * data URL que não voltaria exatamente igual) vai como texto, com `TIPO_DO_VALOR_EM_TEXTO`. Sempre volta igual.
 */
export function arquivoDoValor(texto: string): Arquivo {
  try {
    const valor: unknown = JSON.parse(texto);
    const achado = typeof valor === 'string' ? /^data:([^;,]+);base64,/.exec(valor) : null;
    if (achado && achado[1] !== TIPO_DO_VALOR_EM_TEXTO) {
      const arquivo = { bytes: Buffer.from((valor as string).slice(achado[0].length), 'base64'), tipo: achado[1] };
      if (valorDoArquivo(arquivo) === texto) return arquivo;
    }
  } catch {
    // não é JSON: vai como texto
  }
  return { bytes: Buffer.from(texto, 'utf8'), tipo: TIPO_DO_VALOR_EM_TEXTO };
}

// ---------------------------------------------------------------------------------------------------------------------
// Chave ⇄ caminho no bucket

const PARTE_SEGURA = /^[A-Za-z0-9_.-]+$/;
/** `encomendas:comprovante:abc` → `encomendas/comprovante/abc`. Uma parte com outros caracteres vai em hexadecimal (`!…`). */
export function caminhoDaChave(chave: string): string {
  return chave
    .split(':')
    .map((parte) => (PARTE_SEGURA.test(parte) && parte !== '.' && parte !== '..' ? parte : '!' + Buffer.from(parte, 'utf8').toString('hex')))
    .join('/');
}
export function chaveDoCaminho(caminho: string): string {
  return caminho
    .split('/')
    .map((parte) => (parte.startsWith('!') ? Buffer.from(parte.slice(1), 'hex').toString('utf8') : parte))
    .join(':');
}

// ---------------------------------------------------------------------------------------------------------------------
// Persistência: o que o armazenamento precisa do Supabase (nos testes, uma persistência falsa na memória)

export interface Documento {
  chave: string;
  /** O valor em texto JSON, como o armazenamento guarda. */
  valor: string;
}

export interface Persistencia {
  lerDocumentos(): Promise<Documento[]>;
  gravarDocumentos(documentos: Documento[]): Promise<void>;
  apagarDocumentos(chaves: string[]): Promise<void>;
  /** As chaves de todos os arquivos guardados. */
  listarArquivos(): Promise<string[]>;
  baixarArquivo(chave: string): Promise<Arquivo | null>;
  enviarArquivo(chave: string, arquivo: Arquivo): Promise<void>;
  apagarArquivos(chaves: string[]): Promise<void>;
}

/** Cliente do Supabase só para o servidor: a chave secreta, sem sessão de login guardada. */
export function criarClienteDoServidor(url: string, chaveSecreta: string): SupabaseClient {
  // `buscarMedido`: cada ida ao banco conta na medição do pedido (`medicao.ts`, o cabeçalho `Server-Timing`)
  return createClient(url, chaveSecreta, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: buscarMedido } });
}

/** Erro com a mensagem do Supabase e o que estava sendo feito (nunca leva a chave secreta). */
function falha(acao: string, erro: { message?: string } | null | undefined): Error {
  return new Error(`${acao}: ${erro?.message ?? 'erro desconhecido'}`);
}

const POR_PAGINA = 1000;

/**
 * A persistência sobre o cliente do Supabase (tabela `documentos` e bucket `arquivos`). Vários buffets (M2, 28/10/2026):
 * a tabela `documentos` tem a chave `(buffet_id, chave)` e nenhum padrão para o buffet; este caminho antigo (fase A) é
 * SÓ do Regra 3, então lê, grava e apaga só as linhas dele.
 */
export function criarPersistenciaSupabase(cliente: SupabaseClient): Persistencia {
  const tabela = () => cliente.from(TABELA);
  const bucket = () => cliente.storage.from(BUCKET);
  return {
    async lerDocumentos() {
      const documentos: Documento[] = [];
      for (let inicio = 0; ; inicio += POR_PAGINA) {
        const { data, error } = await tabela().select('chave, valor').eq('buffet_id', REGRA_3).order('chave').range(inicio, inicio + POR_PAGINA - 1);
        if (error) throw falha('Leitura dos documentos', error);
        const linhas = (data ?? []) as { chave: string; valor: unknown }[];
        for (const linha of linhas) documentos.push({ chave: linha.chave, valor: JSON.stringify(linha.valor) });
        if (linhas.length < POR_PAGINA) return documentos;
      }
    },
    async gravarDocumentos(documentos) {
      if (documentos.length === 0) return;
      const agora = new Date().toISOString();
      const linhas = documentos.map((d) => ({ buffet_id: REGRA_3, chave: d.chave, valor: JSON.parse(d.valor) as unknown, atualizado_em: agora }));
      const { error } = await tabela().upsert(linhas, { onConflict: 'buffet_id,chave' });
      if (error) throw falha('Gravação dos documentos', error);
    },
    async apagarDocumentos(chaves) {
      for (let i = 0; i < chaves.length; i += POR_PAGINA) {
        const { error } = await tabela().delete().eq('buffet_id', REGRA_3).in('chave', chaves.slice(i, i + POR_PAGINA));
        if (error) throw falha('Remoção dos documentos', error);
      }
    },
    async listarArquivos() {
      const chaves: string[] = [];
      const percorrer = async (pasta: string): Promise<void> => {
        for (let inicio = 0; ; inicio += POR_PAGINA) {
          const { data, error } = await bucket().list(pasta, { limit: POR_PAGINA, offset: inicio, sortBy: { column: 'name', order: 'asc' } });
          if (error) throw falha('Lista dos arquivos', error);
          for (const item of data ?? []) {
            const caminho = pasta ? `${pasta}/${item.name}` : item.name;
            // pasta: sem id (o Storage mostra as "pastas" dos caminhos como itens sem id)
            if (item.id === null || item.id === undefined) await percorrer(caminho);
            else chaves.push(chaveDoCaminho(caminho));
          }
          if ((data ?? []).length < POR_PAGINA) return;
        }
      };
      await percorrer('');
      return chaves;
    },
    async baixarArquivo(chave) {
      const { data, error } = await bucket().download(caminhoDaChave(chave));
      if (error) {
        const status = (error as { status?: number; statusCode?: string | number }).status ?? Number((error as { statusCode?: string }).statusCode);
        if (status === 404 || status === 400) return null;
        throw falha(`Leitura do arquivo ${chave}`, error);
      }
      const tipo = (data.type || 'application/octet-stream').split(';')[0].trim();
      return { bytes: new Uint8Array(await data.arrayBuffer()), tipo };
    },
    async enviarArquivo(chave, arquivo) {
      const { error } = await bucket().upload(caminhoDaChave(chave), arquivo.bytes, { contentType: arquivo.tipo, upsert: true, cacheControl: '0' });
      if (error) throw falha(`Envio do arquivo ${chave}`, error);
    },
    async apagarArquivos(chaves) {
      for (let i = 0; i < chaves.length; i += POR_PAGINA) {
        const { error } = await bucket().remove(chaves.slice(i, i + POR_PAGINA).map(caminhoDaChave));
        if (error) throw falha('Remoção dos arquivos', error);
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// O armazenamento

export interface ArmazenamentoSupabase extends ArmazenamentoDoServidor {
  /** Espera a fila de gravações terminar (no máximo `limiteMs`). `true` se não sobrou nada para gravar. */
  esvaziar(limiteMs?: number): Promise<boolean>;
  /** Quantas chaves ainda esperam para ir ao Supabase. */
  pendentes(): number;
}

export interface OpcoesDoArmazenamento {
  /** Onde avisar as falhas (padrão: console.error). */
  avisar?: (mensagem: string, erro?: unknown) => void;
  /** Espera entre tentativas (os testes trocam por uma espera instantânea). */
  esperar?: (ms: number) => Promise<void>;
  /** Primeira espera depois de uma falha; dobra a cada falha seguida, até `esperaMaxima`. */
  esperaInicial?: number;
  esperaMaxima?: number;
  /** Quantos arquivos baixar ao mesmo tempo ao ligar. */
  downloadsSimultaneos?: number;
}

type Operacao = { tipo: 'gravar'; texto: string } | { tipo: 'apagar' };

/** Carrega tudo do Supabase para a memória e devolve o armazenamento pronto para os repositórios. */
export async function abrirArmazenamentoSupabase(persistencia: Persistencia, opcoes: OpcoesDoArmazenamento = {}): Promise<ArmazenamentoSupabase> {
  const avisar = opcoes.avisar ?? ((mensagem, erro) => console.error(mensagem, erro instanceof Error ? erro.message : (erro ?? '')));
  const esperar = opcoes.esperar ?? ((ms) => new Promise<void>((pronto) => setTimeout(pronto, ms)));
  const esperaInicial = opcoes.esperaInicial ?? 500;
  const esperaMaxima = opcoes.esperaMaxima ?? 30_000;

  const valores = new Map<string, string>();
  for (const { chave, valor } of await persistencia.lerDocumentos()) valores.set(chave, valor);
  const fila = [...(await persistencia.listarArquivos())];
  const baixar = async () => {
    for (let chave = fila.shift(); chave !== undefined; chave = fila.shift()) {
      const arquivo = await persistencia.baixarArquivo(chave);
      if (arquivo) valores.set(chave, valorDoArquivo(arquivo));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opcoes.downloadsSimultaneos ?? 4) }, baixar));

  let versao = Date.now();

  // A fila de gravações: a última operação de cada chave, na ordem da última mudança.
  let pendentes = new Map<string, Operacao>();
  let trabalhando = false;
  let esperando: (() => void)[] = [];
  const vazia = () => pendentes.size === 0 && !trabalhando;

  /** Manda um lote. Cada etapa que deu certo sai do lote; numa falha, o que sobrou volta para a fila. */
  async function persistir(lote: Map<string, Operacao>) {
    const daEtapa = (arquivo: boolean, tipo: Operacao['tipo']) => [...lote].filter(([chave, op]) => ehChaveDeArquivo(chave) === arquivo && op.tipo === tipo);
    // 1. arquivos novos antes dos documentos que apontam para eles
    for (const [chave, op] of daEtapa(true, 'gravar')) {
      await persistencia.enviarArquivo(chave, arquivoDoValor((op as { texto: string }).texto));
      lote.delete(chave);
    }
    // 2. documentos (um lote só: o upsert de várias linhas é uma transação)
    const documentos = daEtapa(false, 'gravar');
    if (documentos.length) {
      await persistencia.gravarDocumentos(documentos.map(([chave, op]) => ({ chave, valor: (op as { texto: string }).texto })));
      for (const [chave] of documentos) lote.delete(chave);
    }
    // 3. remoções por último
    const semDocumentos = daEtapa(false, 'apagar').map(([chave]) => chave);
    if (semDocumentos.length) {
      await persistencia.apagarDocumentos(semDocumentos);
      for (const chave of semDocumentos) lote.delete(chave);
    }
    const semArquivos = daEtapa(true, 'apagar').map(([chave]) => chave);
    if (semArquivos.length) {
      await persistencia.apagarArquivos(semArquivos);
      for (const chave of semArquivos) lote.delete(chave);
    }
  }

  async function trabalhar() {
    trabalhando = true;
    let falhasSeguidas = 0;
    while (pendentes.size > 0) {
      const lote = pendentes;
      pendentes = new Map();
      try {
        await persistir(lote);
        if (falhasSeguidas > 0) console.log('As mudanças voltaram a ser gravadas no Supabase.');
        falhasSeguidas = 0;
      } catch (erro) {
        // o que não foi gravado volta para a frente da fila; uma mudança mais nova da mesma chave vale mais
        const devolvido = new Map(lote);
        for (const [chave, op] of pendentes) {
          devolvido.delete(chave);
          devolvido.set(chave, op);
        }
        pendentes = devolvido;
        falhasSeguidas++;
        const espera = Math.min(esperaInicial * 2 ** (falhasSeguidas - 1), esperaMaxima);
        avisar(`Não foi possível gravar ${pendentes.size} mudança(s) no Supabase (tentativa ${falhasSeguidas}); tenta de novo em ${Math.round(espera / 1000)} s.`, erro);
        await esperar(espera);
      }
    }
    trabalhando = false;
    const avisados = esperando;
    esperando = [];
    for (const pronto of avisados) pronto();
  }

  function agendar(chave: string, op: Operacao) {
    pendentes.delete(chave);
    pendentes.set(chave, op);
    if (!trabalhando) void trabalhar();
  }

  const armazenamento: ArmazenamentoSupabase = {
    get length() {
      return valores.size;
    },
    key: (indice) => [...valores.keys()][indice] ?? null,
    getItem: (chave) => valores.get(chave) ?? null,
    setItem(chave, valor) {
      const texto = String(valor);
      // a tabela só guarda JSON (é o que os repositórios gravam): recusa antes de mudar a memória, e não na fila
      if (!ehChaveDeArquivo(chave)) JSON.parse(texto);
      valores.set(chave, texto);
      versao++;
      agendar(chave, { tipo: 'gravar', texto });
    },
    removeItem(chave) {
      if (!valores.has(chave)) return;
      valores.delete(chave);
      versao++;
      agendar(chave, { tipo: 'apagar' });
    },
    clear() {
      for (const chave of [...valores.keys()]) armazenamento.removeItem(chave);
    },
    versao: () => versao,
    pendentes: () => pendentes.size,
    esvaziar(limiteMs = 20_000) {
      if (vazia()) return Promise.resolve(true);
      return new Promise<boolean>((resolver) => {
        const relogio = setTimeout(() => resolver(vazia()), limiteMs);
        esperando.push(() => {
          clearTimeout(relogio);
          resolver(true);
        });
      });
    },
  };
  return armazenamento;
}

/** As variáveis do Supabase, se estiverem todas presentes (senão o servidor usa os arquivos de `dados/`). */
export function configuracaoDoSupabase(ambiente: NodeJS.ProcessEnv = process.env): { url: string; chaveSecreta: string } | undefined {
  const url = ambiente.SUPABASE_URL?.trim();
  const chaveSecreta = ambiente.SUPABASE_SECRET_KEY?.trim();
  return url && chaveSecreta ? { url, chaveSecreta } : undefined;
}

/**
 * Lê o `.env` do projeto (ou outro arquivo, como o `.env.supabase` do teste e do script da troca do acesso), se existir.
 * As variáveis que já estão no ambiente continuam valendo.
 */
export function lerArquivoDeAmbiente(raiz: string, arquivo = '.env') {
  try {
    process.loadEnvFile(join(raiz, arquivo));
  } catch {
    // sem .env: usa só o ambiente
  }
}
