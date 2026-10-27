/**
 * Fase B2: o "localStorage" do servidor guardado em tabelas de verdade no Supabase. A mesma interface `Storage` de
 * `armazenamento.ts` e de `armazenamento-supabase.ts`, com as mesmas chaves e os mesmos valores; muda só onde fica:
 *
 * - cada chave de lista (`COLECOES` em `tabelas.ts`: pedidos, produtos, insumos…) fica na sua tabela, uma linha por
 *   registro, com a posição na lista (`ordem`);
 * - as outras chaves ficam em `configuracoes` (chave/valor);
 * - os arquivos continuam no bucket `arquivos`, como na fase A.
 *
 * Como na fase A, tudo é carregado para a memória ao ligar e as leituras saem da memória (os repositórios continuam
 * síncronos). Cada gravação entra numa fila que manda as mudanças em ordem, tenta de novo com espera crescente e é
 * esperada ao desligar (`esvaziar`). Na hora de mandar uma chave de lista, compara o valor novo com o que o banco tem
 * (`persistido`) e manda só as linhas novas, mudadas ou apagadas e as posições que mudaram, numa transação só por chave
 * (função `gravar_chave`). Se o banco avisar que a contagem não bate, a chave vai completa na tentativa seguinte.
 *
 * O número dos pedidos sai da função `proximo_numero` do banco (`reservarNumeroDoPedido`): nunca se repete, nem depois
 * de religar o servidor.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ArmazenamentoDoServidor } from './armazenamento';
import { arquivoDoValor, ehChaveDeArquivo, valorDoArquivo, type Documento, type OpcoesDoArmazenamento, type Persistencia } from './armazenamento-supabase';
import { REGRA_3 } from './buffets';
import { CONTADOR_DOS_PEDIDOS, estadoDoValor, mudancaDaChave, textoDoEstado, type Estado, type Linha, type Mudanca } from './tabelas';

/** O banco avisou que a tabela não tem o número de linhas esperado: o servidor manda a coleção completa. */
export class ErroDeContagem extends Error {}

export interface MarcaDaColecao {
  chave: string;
  tabela: string;
  total: number;
}

/** O que o armazenamento precisa do Supabase (nos testes, uma persistência falsa na memória). */
export interface PersistenciaEmTabelas extends Pick<Persistencia, 'listarArquivos' | 'baixarArquivo' | 'enviarArquivo' | 'apagarArquivos'> {
  lerConfiguracoes(): Promise<Documento[]>;
  lerColecoes(): Promise<MarcaDaColecao[]>;
  /** As linhas da tabela, pela ordem. */
  lerLinhas(tabela: string): Promise<Linha[]>;
  /** Uma chave numa transação só (função `gravar_chave`). */
  gravarChave(mudanca: Mudanca): Promise<void>;
  /** O próximo número do contador (função `proximo_numero`). */
  proximoNumero(contador: string, minimo: number): Promise<number>;
  /** Garante que o contador chegou a `ultimo` e devolve o último dele (função `garantir_ultimo_numero`). */
  garantirUltimoNumero(contador: string, ultimo: number): Promise<number>;
}

const POR_PAGINA = 1000;

function falha(acao: string, erro: { message?: string } | null | undefined): Error {
  return new Error(`${acao}: ${erro?.message ?? 'erro desconhecido'}`);
}

/**
 * A persistência em tabelas sobre o cliente do Supabase. Os arquivos usam a mesma persistência da fase A. Vários buffets
 * (M2, 28/10/2026): este caminho antigo é SÓ do Regra 3. As leituras filtram o Regra 3 e as funções sem o buffet
 * (`gravar_chave(json)`, `proximo_numero(text, integer)` e `garantir_ultimo_numero(text, integer)`) gravam no Regra 3.
 */
export function criarPersistenciaEmTabelas(cliente: SupabaseClient, arquivos: Persistencia): PersistenciaEmTabelas {
  async function paginas<T>(acao: string, pedir: (inicio: number, fim: number) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<T[]> {
    const todas: T[] = [];
    for (let inicio = 0; ; inicio += POR_PAGINA) {
      const { data, error } = await pedir(inicio, inicio + POR_PAGINA - 1);
      if (error) throw falha(acao, error);
      const linhas = (data ?? []) as T[];
      todas.push(...linhas);
      if (linhas.length < POR_PAGINA) return todas;
    }
  }
  return {
    listarArquivos: () => arquivos.listarArquivos(),
    baixarArquivo: (chave) => arquivos.baixarArquivo(chave),
    enviarArquivo: (chave, arquivo) => arquivos.enviarArquivo(chave, arquivo),
    apagarArquivos: (chaves) => arquivos.apagarArquivos(chaves),
    async lerConfiguracoes() {
      // `valor::text`: o texto guardado, sem passar por outro JSON no caminho
      const linhas = await paginas<{ chave: string; valor: string | null }>('Leitura das configurações', (i, f) =>
        cliente.from('configuracoes').select('chave, valor::text').eq('buffet_id', REGRA_3).order('chave').range(i, f),
      );
      return linhas.map((l) => ({ chave: l.chave, valor: l.valor ?? 'null' }));
    },
    async lerColecoes() {
      return paginas<MarcaDaColecao>('Leitura das coleções', (i, f) => cliente.from('colecoes').select('chave, tabela, total').eq('buffet_id', REGRA_3).order('chave').range(i, f));
    },
    async lerLinhas(tabela) {
      const linhas = await paginas<{ id: string; ordem: number; dados: string }>(`Leitura de ${tabela}`, (i, f) =>
        cliente.from(tabela).select('id, ordem, dados::text').eq('buffet_id', REGRA_3).order('ordem').order('id').range(i, f),
      );
      return linhas.map((l) => ({ id: l.id, ordem: l.ordem, texto: l.dados }));
    },
    async gravarChave(mudanca) {
      const { error } = await cliente.rpc('gravar_chave', { p_mudanca: mudanca });
      if (!error) return;
      if (error.code === 'ENC01' || error.hint === 'contagem-diferente') throw new ErroDeContagem(`Gravação de ${mudanca.chave}: ${error.message}`);
      throw falha(`Gravação de ${mudanca.chave}`, error);
    },
    async proximoNumero(contador, minimo) {
      const { data, error } = await cliente.rpc('proximo_numero', { p_contador: contador, p_minimo: minimo });
      if (error || typeof data !== 'number') throw falha('Número do pedido', error);
      return data;
    },
    async garantirUltimoNumero(contador, ultimo) {
      const { data, error } = await cliente.rpc('garantir_ultimo_numero', { p_contador: contador, p_ultimo: ultimo });
      if (error || typeof data !== 'number') throw falha('Contador dos pedidos', error);
      return data;
    },
  };
}

/** Lê tudo das tabelas: o texto de cada chave, como o armazenamento guarda, e o estado de cada uma no banco. */
export async function lerTudoDasTabelas(persistencia: PersistenciaEmTabelas): Promise<{ estados: Map<string, Estado>; avisos: string[]; divergentes: Set<string> }> {
  const estados = new Map<string, Estado>();
  const avisos: string[] = [];
  /** Chaves cuja tabela não tem o número de linhas da marca. */
  const divergentes = new Set<string>();
  for (const { chave, valor } of await persistencia.lerConfiguracoes()) estados.set(chave, { tipo: 'valor', texto: valor });
  for (const marca of await persistencia.lerColecoes()) {
    if (estados.has(marca.chave)) {
      avisos.push(`A chave ${marca.chave} está nos valores avulsos e também na tabela ${marca.tabela}; vale o valor avulso.`);
      continue;
    }
    const linhas = await persistencia.lerLinhas(marca.tabela);
    if (linhas.length !== marca.total) {
      avisos.push(`A tabela ${marca.tabela} tem ${linhas.length} linha(s); a marca diz ${marca.total}.`);
      divergentes.add(marca.chave);
    }
    estados.set(marca.chave, { tipo: 'colecao', tabela: marca.tabela, linhas: new Map(linhas.map((l) => [l.id, { ordem: l.ordem, texto: l.texto }])) });
  }
  return { estados, avisos, divergentes };
}

export interface ArmazenamentoEmTabelas extends ArmazenamentoDoServidor {
  esvaziar(limiteMs?: number): Promise<boolean>;
  pendentes(): number;
  /**
   * O número do pedido novo, pelo contador do banco: o maior entre o próximo do contador e `minimo` (o próximo pelos
   * dados da memória). Se o banco não responder, usa `minimo` e avisa (o contador alcança na próxima vez).
   */
  reservarNumeroDoPedido(minimo: number): Promise<number>;
}

export interface OpcoesDoArmazenamentoEmTabelas extends OpcoesDoArmazenamento {
  /** Quanto esperar pelo número do pedido antes de usar o da memória. */
  limiteDoNumeroMs?: number;
}

type Operacao = { tipo: 'gravar'; texto: string } | { tipo: 'apagar' };

/** Carrega tudo das tabelas para a memória e devolve o armazenamento pronto para os repositórios. */
export async function abrirArmazenamentoEmTabelas(persistencia: PersistenciaEmTabelas, opcoes: OpcoesDoArmazenamentoEmTabelas = {}): Promise<ArmazenamentoEmTabelas> {
  const avisar = opcoes.avisar ?? ((mensagem, erro) => console.error(mensagem, erro instanceof Error ? erro.message : (erro ?? '')));
  const esperar = opcoes.esperar ?? ((ms) => new Promise<void>((pronto) => setTimeout(pronto, ms)));
  const esperaInicial = opcoes.esperaInicial ?? 500;
  const esperaMaxima = opcoes.esperaMaxima ?? 30_000;
  const limiteDoNumero = opcoes.limiteDoNumeroMs ?? 8_000;

  const valores = new Map<string, string>();
  /** O que o banco tem de cada chave (sem os arquivos): a base de comparação de cada gravação. */
  const persistido = new Map<string, Estado>();
  /** Chaves que vão completas na próxima gravação (o que o servidor sabe do banco pode estar errado). */
  const completas = new Set<string>();

  const { estados, avisos, divergentes } = await lerTudoDasTabelas(persistencia);
  for (const aviso of avisos) avisar(aviso);
  for (const chave of divergentes) completas.add(chave);
  for (const [chave, estado] of estados) {
    persistido.set(chave, estado);
    valores.set(chave, textoDoEstado(estado));
  }
  const fila = [...(await persistencia.listarArquivos())];
  const baixar = async () => {
    for (let chave = fila.shift(); chave !== undefined; chave = fila.shift()) {
      const arquivo = await persistencia.baixarArquivo(chave);
      if (arquivo) valores.set(chave, valorDoArquivo(arquivo));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opcoes.downloadsSimultaneos ?? 4) }, baixar));

  let versao = Date.now();
  let pendentes = new Map<string, Operacao>();
  let trabalhando = false;
  let esperando: (() => void)[] = [];
  const vazia = () => pendentes.size === 0 && !trabalhando;

  /** Manda um lote. Cada chave gravada sai do lote; no fim, se alguma falhou, o que sobrou volta para a fila. */
  async function persistir(lote: Map<string, Operacao>) {
    const daEtapa = (arquivo: boolean, tipo: Operacao['tipo']) => [...lote].filter(([chave, op]) => ehChaveDeArquivo(chave) === arquivo && op.tipo === tipo);
    // 1. arquivos novos antes dos registros que apontam para eles
    for (const [chave, op] of daEtapa(true, 'gravar')) {
      await persistencia.enviarArquivo(chave, arquivoDoValor((op as { texto: string }).texto));
      lote.delete(chave);
    }
    // 2. cada chave de dados numa transação; uma chave que falha não segura as outras
    let primeiraFalha: unknown;
    for (const [chave, op] of [...lote].filter(([c]) => !ehChaveDeArquivo(c))) {
      const desejado = estadoDoValor(chave, op.tipo === 'gravar' ? op.texto : null);
      try {
        const mudanca = mudancaDaChave(chave, persistido.get(chave), desejado, completas.has(chave));
        if (mudanca) await persistencia.gravarChave(mudanca);
        if (desejado) persistido.set(chave, desejado);
        else persistido.delete(chave);
        completas.delete(chave);
        lote.delete(chave);
      } catch (erro) {
        if (erro instanceof ErroDeContagem) completas.add(chave);
        primeiraFalha ??= erro;
      }
    }
    if (primeiraFalha !== undefined) throw primeiraFalha;
    // 3. arquivos que saíram, por último (só depois de todos os registros gravados)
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

  const armazenamento: ArmazenamentoEmTabelas = {
    get length() {
      return valores.size;
    },
    key: (indice) => [...valores.keys()][indice] ?? null,
    getItem: (chave) => valores.get(chave) ?? null,
    setItem(chave, valor) {
      const texto = String(valor);
      // as tabelas só guardam JSON (é o que os repositórios gravam): recusa antes de mudar a memória, e não na fila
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
    async reservarNumeroDoPedido(minimo) {
      let relogio: ReturnType<typeof setTimeout> | undefined;
      try {
        const limite = new Promise<never>((_, recusar) => {
          relogio = setTimeout(() => recusar(new Error('o banco demorou a responder')), limiteDoNumero);
        });
        return Math.max(await Promise.race([persistencia.proximoNumero(CONTADOR_DOS_PEDIDOS, minimo), limite]), minimo);
      } catch (erro) {
        avisar(`Não foi possível pegar o número do pedido no Supabase; usa o ${minimo}, pelos dados do servidor.`, erro);
        return minimo;
      } finally {
        clearTimeout(relogio);
      }
    },
  };
  return armazenamento;
}
