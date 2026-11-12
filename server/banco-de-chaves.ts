/**
 * Hospedagem na Vercel (16/10/2026): o que a API sem estado precisa do banco, chave por chave. Em vez de carregar tudo
 * ao ligar (como `armazenamento-em-tabelas.ts`), cada chamada lê só as chaves de que precisa (`ler`, uma ida ao banco
 * para todas, na mesma fotografia) e grava só as que mudaram (`gravar`, uma transação só para todas, conferindo a versão
 * de cada chave lida). As funções do banco estão na migração `20261016120000_api-sem-estado.sql`.
 *
 * Duas versões:
 *  - `criarBancoSupabase`: o de verdade (tabelas por coleção, `configuracoes`, o bucket `arquivos`);
 *  - `criarBancoNaMemoria`: o dos testes, sobre um `Storage` comum (com as mesmas regras de versão e de gravação), para
 *    os testes de sempre rodarem também pelo caminho sem estado.
 *
 * Vários buffets (F0, 27/10/2026): um `BancoDeChaves` é o banco de UM buffet. `criarBancoSupabase(cliente).doBuffet(id)`
 * e `criarBancosNaMemoria(...).doBuffet(id)` entregam o de cada buffet (migração `20261027120000_varios-buffets-f0.sql`).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { arquivoDoValor, BUCKET, caminhoDaChave, ehChaveDeArquivo, valorDoArquivo, type Arquivo } from './armazenamento-supabase';
import { ErroDeContagem } from './armazenamento-em-tabelas';
import { criarArmazenamento } from './armazenamento';
import { PRIMEIRO_NUMERO_DE_PEDIDO } from '@/dominio/pedidos';
import { BIBLIOTECA, MENSAGEM_BIBLIOTECA_PROTEGIDA, MENSAGEM_BUFFET_PROTEGIDO, REGRA_3 } from './buffets';
import { CONTADOR_DOS_PEDIDOS, estadoDoValor, textoDoEstado, type Estado, type Mudanca } from './tabelas';

/** Uma chave como está no banco agora. */
export interface ChaveLida {
  /** `undefined`: a chave não existe. */
  estado: Estado | undefined;
  /** A versão da chave (0 quando nunca foi gravada pela API sem estado). */
  versao: number;
  /** A tabela não tem o número de linhas da marca: a próxima gravação manda a coleção completa. */
  divergente: boolean;
}

export type ResultadoDaGravacao = { conflito: string[] } | { geral: number; versoes: Record<string, number> };

export interface BancoDeChaves {
  /** As chaves de dados (não os arquivos), todas na mesma fotografia do banco. */
  ler(chaves: string[]): Promise<Map<string, ChaveLida>>;
  /**
   * Grava as mudanças numa transação só, se nenhuma das chaves de `versoes` mudou desde a leitura (senão, `conflito`).
   * Lança `ErroDeContagem` quando uma coleção não ficou com o total esperado (nada é gravado).
   */
  gravar(mudancas: Mudanca[], versoes: Record<string, number>): Promise<ResultadoDaGravacao>;
  /** O número que as telas perguntam (`GET /api/versao`). */
  versaoGeral(): Promise<number>;
  /** Só arquivos mudaram: a versão geral sobe mesmo assim (as telas releem). */
  subirVersaoGeral(): Promise<number>;
  /** O próximo número do pedido (contador do banco; nunca repete). */
  proximoNumeroDoPedido(minimo: number): Promise<number>;
  baixarArquivo(chave: string): Promise<Arquivo | null>;
  enviarArquivo(chave: string, arquivo: Arquivo): Promise<void>;
  apagarArquivos(chaves: string[]): Promise<void>;
  /** Um endereço assinado e curto para o navegador baixar o arquivo direto do Storage (`undefined`: não existe). */
  enderecoDoArquivo?(chave: string, segundos: number): Promise<string | undefined>;
  /** As versões destas chaves agora (sem ler os dados). */
  versoesDe(chaves: string[]): Promise<Record<string, number>>;
  /** Um resultado calculado guardado (`lembrancas`): o valor, as versões de onde saiu e quando (ms). */
  lerLembranca(nome: string): Promise<{ versoes: Record<string, number>; valor: unknown; em: number } | undefined>;
  gravarLembranca(nome: string, versoes: Record<string, number>, valor: unknown): Promise<void>;
  /** Um endereço assinado e curto para o navegador mandar um arquivo direto ao Storage (`envios.ts`). */
  enderecoDeEnvio?(chave: string, tipo: string): Promise<{ url: string; cabecalhos: Record<string, string> }>;
}

/**
 * Os bancos de cada buffet (vários buffets, F0): `doBuffet(id)` devolve o banco SÓ daquele buffet (toda função do banco
 * recebe o buffet, todo arquivo fica em `b/<buffet>/…`).
 */
export interface BancoDosBuffets {
  doBuffet(buffetId: string): BancoDeChaves;
  /**
   * Excluídos (05/11/2026): apaga todos os arquivos de um buffet apagado de vez (só em `b/<buffet>/`, nunca outro
   * caminho) e devolve quantos saíram. O Regra 3 é recusado.
   */
  apagarArquivosDoBuffet?(buffetId: string): Promise<number>;
  /** Os buffets que têm alguma pasta de arquivos em `b/` (a varredura dos que ficaram depois de apagar de vez). */
  buffetsComArquivos?(): Promise<string[]>;
}

export const ehBancoDosBuffets = (b: BancoDosBuffets | BancoDeChaves): b is BancoDosBuffets => typeof (b as BancoDosBuffets).doBuffet === 'function';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Recusa um buffet vazio ou inventado antes de chegar ao banco. */
export function exigirBuffet(buffetId: string): string {
  if (typeof buffetId !== 'string' || !UUID.test(buffetId)) throw new Error('Loja inválida.');
  return buffetId;
}

/** O começo dos caminhos dos arquivos de cada buffet no bucket. */
export const PREFIXO_DOS_BUFFETS_NO_BUCKET = 'b/';
/** `encomendas:comprovante:abc` do buffet X → `b/X/encomendas/comprovante/abc`. */
export const caminhoNoBuffet = (buffetId: string, chave: string) => `${PREFIXO_DOS_BUFFETS_NO_BUCKET}${exigirBuffet(buffetId)}/${caminhoDaChave(chave)}`;

function falha(acao: string, erro: { message?: string } | null | undefined): Error {
  return new Error(`${acao}: ${erro?.message ?? 'erro desconhecido'}`);
}

interface RespostaDaLeitura {
  versoes?: Record<string, number>;
  valores?: Record<string, string>;
  colecoes?: Record<string, { tabela: string; total: number; linhas: [string, number, string][] }>;
}

/** A leitura do banco (`ler_chaves`) em estados, como `lerTudoDasTabelas` faz com tudo. */
export function chavesDaResposta(chaves: string[], resposta: RespostaDaLeitura): Map<string, ChaveLida> {
  const lidas = new Map<string, ChaveLida>();
  for (const chave of chaves) {
    const versao = Number(resposta.versoes?.[chave] ?? 0);
    const valor = resposta.valores?.[chave];
    const colecao = resposta.colecoes?.[chave];
    // a mesma chave nos dois lugares: vale o valor avulso (como ao ligar)
    if (valor !== undefined) lidas.set(chave, { estado: { tipo: 'valor', texto: valor }, versao, divergente: false });
    else if (colecao)
      lidas.set(chave, {
        estado: { tipo: 'colecao', tabela: colecao.tabela, linhas: new Map(colecao.linhas.map(([id, ordem, texto]) => [id, { ordem, texto }])) },
        versao,
        divergente: colecao.linhas.length !== colecao.total,
      });
    else lidas.set(chave, { estado: undefined, versao, divergente: false });
  }
  return lidas;
}

/**
 * O banco de verdade: as funções da migração `20261027120000_varios-buffets-f0.sql` (todas com `p_buffet`) e o bucket
 * `arquivos`, com os arquivos de cada buffet em `b/<buffet>/…`. Os arquivos do Regra 3 de antes da troca continuam no
 * caminho antigo até a cópia (`scripts/copiar-arquivos-para-buffet.ts`): só para o Regra 3, a leitura tenta o caminho
 * antigo quando o novo não existe, e apagar tira os dois (o antigo nunca "volta").
 */
export function criarBancoSupabase(cliente: SupabaseClient): BancoDosBuffets {
  const bucket = () => cliente.storage.from(BUCKET);
  /**
   * Os itens DENTRO de uma pasta do bucket (`pasta` sempre termina em `/`: o limite da pasta é explícito), de 1000 em
   * 1000 (uma pasta não tem `id`). Um nome vazio, com `/`, `.` ou `..` sairia da pasta: para tudo, nada é apagado.
   */
  async function itensDaPasta(pasta: string): Promise<{ name: string; id: string | null }[]> {
    if (!pasta.endsWith('/')) throw new Error(`Lista dos arquivos: a pasta precisa terminar em /: ${pasta}`);
    const itens: { name: string; id: string | null }[] = [];
    for (let inicio = 0; ; inicio += LOTE_DO_BUCKET) {
      const { data, error } = await bucket().list(pasta, { limit: LOTE_DO_BUCKET, offset: inicio });
      if (error) throw falha(`Lista dos arquivos em ${pasta}`, error);
      for (const i of data ?? []) {
        if (!/^[^/]+$/.test(i.name) || i.name === '.' || i.name === '..') throw new Error(`Lista dos arquivos em ${pasta}: nome inesperado`);
        itens.push({ name: i.name, id: i.id ?? null });
      }
      if ((data ?? []).length < LOTE_DO_BUCKET) return itens;
    }
  }
  /** Todos os caminhos de arquivo dentro da pasta (terminada em `/`), em todas as subpastas. */
  async function arquivosDaPasta(pasta: string): Promise<string[]> {
    const caminhos: string[] = [];
    for (const item of await itensDaPasta(pasta)) {
      const local = `${pasta}${item.name}`;
      if (item.id) caminhos.push(local);
      else caminhos.push(...(await arquivosDaPasta(`${local}/`)));
    }
    return caminhos;
  }
  return {
    doBuffet: (buffetId) => bancoSupabaseDoBuffet(cliente, exigirBuffet(buffetId)),
    async apagarArquivosDoBuffet(buffetId) {
      if (exigirBuffet(buffetId) === REGRA_3) throw new Error(MENSAGEM_BUFFET_PROTEGIDO);
      // os arquivos da biblioteca dos modelos nunca saem por aqui (nem pela varredura do cron)
      if (buffetId === BIBLIOTECA) throw new Error(MENSAGEM_BIBLIOTECA_PROTEGIDA);
      // só o que está dentro de `b/<buffet>/` (nunca outro caminho: cada nome listado é conferido em `itensDaPasta`)
      const caminhos = await arquivosDaPasta(`${PREFIXO_DOS_BUFFETS_NO_BUCKET}${buffetId}/`);
      for (let i = 0; i < caminhos.length; i += LOTE_DO_BUCKET) {
        const { error } = await bucket().remove(caminhos.slice(i, i + LOTE_DO_BUCKET));
        if (error) throw falha('Remoção dos arquivos do buffet', error);
      }
      return caminhos.length;
    },
    async buffetsComArquivos() {
      const itens = await itensDaPasta(PREFIXO_DOS_BUFFETS_NO_BUCKET);
      return itens.filter((i) => !i.id && UUID.test(i.name)).map((i) => i.name);
    },
  };
}

/** Quantos itens o bucket lista ou remove de uma vez. */
const LOTE_DO_BUCKET = 1000;

function bancoSupabaseDoBuffet(cliente: SupabaseClient, buffet: string): BancoDeChaves {
  const bucket = () => cliente.storage.from(BUCKET);
  const caminho = (chave: string) => caminhoNoBuffet(buffet, chave);
  const comCaminhoAntigo = buffet === REGRA_3;
  const numero = async (funcao: string, args: Record<string, unknown>) => {
    const { data, error } = await cliente.rpc(funcao, { p_buffet: buffet, ...args });
    if (error) throw falha(funcao, error);
    return Number(data);
  };
  const statusDoErro = (error: unknown) =>
    (error as { status?: number; statusCode?: string | number }).status ?? Number((error as { statusCode?: string }).statusCode);
  async function baixar(chave: string, local: string): Promise<Arquivo | null> {
    const { data, error } = await bucket().download(local);
    if (error) {
      const status = statusDoErro(error);
      if (status === 404 || status === 400) return null;
      throw falha(`Leitura do arquivo ${chave}`, error);
    }
    const tipo = (data.type || 'application/octet-stream').split(';')[0].trim();
    return { bytes: new Uint8Array(await data.arrayBuffer()), tipo };
  }
  async function assinado(local: string, segundos: number): Promise<string | undefined> {
    const { data, error } = await bucket().createSignedUrl(local, segundos);
    if (error || !data?.signedUrl) return undefined;
    return data.signedUrl;
  }
  return {
    async ler(chaves) {
      if (chaves.length === 0) return new Map();
      const { data, error } = await cliente.rpc('ler_chaves', { p_buffet: buffet, p_chaves: chaves });
      if (error) throw falha('Leitura das chaves', error);
      return chavesDaResposta(chaves, (data ?? {}) as RespostaDaLeitura);
    },
    async gravar(mudancas, versoes) {
      const { data, error } = await cliente.rpc('gravar_chaves', { p_buffet: buffet, p_mudancas: mudancas, p_versoes: versoes });
      if (error) {
        if (error.code === 'ENC01' || error.hint === 'contagem-diferente') throw new ErroDeContagem(`Gravação: ${error.message}`);
        throw falha('Gravação das chaves', error);
      }
      const r = (data ?? {}) as { conflito?: string[]; geral?: number; versoes?: Record<string, number> };
      if (r.conflito) return { conflito: r.conflito };
      return { geral: Number(r.geral ?? 0), versoes: Object.fromEntries(Object.entries(r.versoes ?? {}).map(([k, v]) => [k, Number(v)])) };
    },
    versaoGeral: () => numero('versao_geral', {}),
    subirVersaoGeral: () => numero('subir_versao_geral', {}),
    proximoNumeroDoPedido: (minimo) => numero('proximo_numero', { p_contador: CONTADOR_DOS_PEDIDOS, p_minimo: minimo }),
    async baixarArquivo(chave) {
      const novo = await baixar(chave, caminho(chave));
      if (novo || !comCaminhoAntigo) return novo;
      return baixar(chave, caminhoDaChave(chave));
    },
    async enviarArquivo(chave, arquivo) {
      const { error } = await bucket().upload(caminho(chave), arquivo.bytes, { contentType: arquivo.tipo, upsert: true, cacheControl: '0' });
      if (error) throw falha(`Envio do arquivo ${chave}`, error);
    },
    async apagarArquivos(chaves) {
      const caminhos = chaves.flatMap((c) => (comCaminhoAntigo ? [caminho(c), caminhoDaChave(c)] : [caminho(c)]));
      for (let i = 0; i < caminhos.length; i += 1000) {
        const { error } = await bucket().remove(caminhos.slice(i, i + 1000));
        if (error) throw falha('Remoção dos arquivos', error);
      }
    },
    async versoesDe(chaves) {
      const { data, error } = await cliente.from('versoes_das_chaves').select('chave, versao').eq('buffet_id', buffet).in('chave', chaves);
      if (error) throw falha('Leitura das versões', error);
      return Object.fromEntries(chaves.map((c) => [c, Number((data ?? []).find((l: { chave: string }) => l.chave === c)?.versao ?? 0)]));
    },
    async lerLembranca(nome) {
      const { data, error } = await cliente.from('lembrancas').select('versoes, valor, atualizado_em').eq('buffet_id', buffet).eq('nome', nome).maybeSingle();
      if (error || !data) return undefined;
      const l = data as { versoes: Record<string, number>; valor: unknown; atualizado_em: string };
      return { versoes: l.versoes, valor: l.valor, em: Date.parse(l.atualizado_em) };
    },
    async gravarLembranca(nome, versoes, valor) {
      const { error } = await cliente
        .from('lembrancas')
        .upsert({ buffet_id: buffet, nome, versoes, valor, atualizado_em: new Date().toISOString() }, { onConflict: 'buffet_id,nome' });
      if (error) throw falha('Gravação da lembrança', error);
    },
    async enderecoDeEnvio(chave, tipo) {
      const { data, error } = await bucket().createSignedUploadUrl(caminho(chave), { upsert: true });
      if (error || !data?.signedUrl) throw falha('Endereço de envio', error);
      return { url: data.signedUrl, cabecalhos: { 'Content-Type': tipo, 'x-upsert': 'true', 'cache-control': 'max-age=0' } };
    },
    async enderecoDoArquivo(chave, segundos) {
      const novo = await assinado(caminho(chave), segundos);
      if (novo || !comCaminhoAntigo) return novo;
      return assinado(caminhoDaChave(chave), segundos);
    },
  };
}

/** Aplica uma mudança (o que a `gravar_chave` faz no banco) a um estado. */
export function aplicarMudanca(anterior: Estado | undefined, mudanca: Mudanca): Estado | undefined {
  if (mudanca.operacao === 'apagar') return undefined;
  if (mudanca.operacao === 'valor') return { tipo: 'valor', texto: mudanca.valor };
  const linhas = new Map(!mudanca.completa && anterior?.tipo === 'colecao' ? anterior.linhas : []);
  if (mudanca.completa) linhas.clear();
  for (const id of mudanca.apagar) linhas.delete(id);
  for (const l of mudanca.gravar) linhas.set(l.id, { ordem: l.ordem, texto: l.dados });
  for (const o of mudanca.ordens) {
    const linha = linhas.get(o.id);
    if (linha) linhas.set(o.id, { ...linha, ordem: o.ordem });
  }
  return { tipo: 'colecao', tabela: mudanca.tabela, linhas };
}

export interface OpcoesDoBancoNaMemoria {
  /** Antes de cada gravação (os testes de concorrência gravam "por fora" aqui). */
  antesDeGravar?: () => void | Promise<void>;
  /**
   * O número dos pedidos começa daqui (como `buffets.primeiro_numero_do_pedido` no banco). Sem ele: 5400 (o Regra 3);
   * nos outros buffets de `criarBancosNaMemoria`, 1 (o padrão da coluna no banco).
   */
  primeiroNumero?: number;
}

export interface BancoNaMemoria extends BancoDeChaves {
  /** Quantas vezes cada função foi chamada (para os testes contarem as idas ao banco). */
  chamadas: Record<'ler' | 'gravar' | 'baixar' | 'enviar' | 'apagar', number>;
  versoes: Map<string, number>;
}

/**
 * O banco dos testes sobre um `Storage` comum: cada chave de dados guarda o texto de sempre (a coleção remontada) e cada
 * arquivo guarda o valor de sempre (data URL em JSON). As versões, a conferência e a contagem seguem as regras do banco.
 */
export function criarBancoNaMemoria(armazenamento: Storage, opcoes: OpcoesDoBancoNaMemoria = {}): BancoNaMemoria {
  const versoes = new Map<string, number>();
  let geral = 1;
  let contador = 0;
  const chamadas = { ler: 0, gravar: 0, baixar: 0, enviar: 0, apagar: 0 };
  const lembrancas = new Map<string, { versoes: Record<string, number>; valor: unknown; em: number }>();
  const estadoDe = (chave: string) => estadoDoValor(chave, armazenamento.getItem(chave));
  return {
    chamadas,
    versoes,
    async ler(chaves) {
      chamadas.ler++;
      return new Map(chaves.map((chave) => [chave, { estado: estadoDe(chave), versao: versoes.get(chave) ?? 0, divergente: false }]));
    },
    async gravar(mudancas, esperadas) {
      chamadas.gravar++;
      await opcoes.antesDeGravar?.();
      for (const m of mudancas) if (!(m.chave in esperadas)) throw new Error('gravar_chaves: toda chave gravada precisa da versão lida');
      const conflito = Object.keys(esperadas)
        .filter((chave) => (versoes.get(chave) ?? 0) !== esperadas[chave])
        .sort();
      if (conflito.length) return { conflito };
      // primeiro confere tudo (a transação desfaz tudo se uma coleção não fechar a conta)
      const novos = new Map<string, Estado | undefined>();
      for (const m of mudancas) {
        const novo = aplicarMudanca(novos.has(m.chave) ? novos.get(m.chave) : estadoDe(m.chave), m);
        if (m.operacao === 'colecao' && novo?.tipo === 'colecao' && novo.linhas.size !== m.total) throw new ErroDeContagem(`contagem diferente em ${m.tabela}`);
        novos.set(m.chave, novo);
      }
      for (const [chave, estado] of novos) {
        if (estado) armazenamento.setItem(chave, textoDoEstado(estado));
        else armazenamento.removeItem(chave);
        versoes.set(chave, (versoes.get(chave) ?? 0) + 1);
      }
      if (novos.size) geral++;
      return { geral, versoes: Object.fromEntries([...novos.keys()].map((c) => [c, versoes.get(c)!])) };
    },
    versaoGeral: async () => geral,
    versoesDe: async (chaves) => Object.fromEntries(chaves.map((c) => [c, versoes.get(c) ?? 0])),
    lerLembranca: async (nome) => lembrancas.get(nome),
    async gravarLembranca(nome, v, valor) {
      lembrancas.set(nome, { versoes: v, valor: JSON.parse(JSON.stringify(valor)), em: Date.now() });
    },
    subirVersaoGeral: async () => ++geral,
    async proximoNumeroDoPedido(minimo) {
      contador = Math.max(contador + 1, minimo, opcoes.primeiroNumero ?? PRIMEIRO_NUMERO_DE_PEDIDO);
      return contador;
    },
    async baixarArquivo(chave) {
      chamadas.baixar++;
      const texto = armazenamento.getItem(chave);
      return texto === null ? null : arquivoDoValor(texto);
    },
    async enviarArquivo(chave, arquivo) {
      chamadas.enviar++;
      armazenamento.setItem(chave, valorDoArquivo(arquivo));
    },
    async apagarArquivos(chaves) {
      chamadas.apagar++;
      for (const chave of chaves) armazenamento.removeItem(chave);
    },
  };
}

export interface BancosNaMemoria extends BancoDosBuffets {
  doBuffet(buffetId: string): BancoNaMemoria;
  /** O `Storage` de cada buffet (os testes olham os dados por ele). */
  armazenamentoDe(buffetId: string): Storage;
  /** Tira as chaves de dados (não os arquivos) do buffet: o papel da função `apagar_buffet_de_vez` nos testes. */
  esquecerDados(buffetId: string): void;
  apagarArquivosDoBuffet(buffetId: string): Promise<number>;
  buffetsComArquivos(): Promise<string[]>;
}

/** As chaves de um `Storage` que passam no filtro. */
function chavesDe(armazenamento: Storage, filtro: (chave: string) => boolean): string[] {
  const chaves: string[] = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i);
    if (chave !== null && filtro(chave)) chaves.push(chave);
  }
  return chaves;
}

/**
 * Os bancos dos testes, um por buffet (vários buffets, F0): o do Regra 3 grava em `regra3` (o armazenamento de sempre
 * dos testes); os outros, cada um no seu `Storage` novo. Nada é dividido entre eles (versões, contador, lembranças).
 */
export function criarBancosNaMemoria(
  regra3: Storage = criarArmazenamento(),
  opcoes: OpcoesDoBancoNaMemoria & { porBuffet?: Record<string, OpcoesDoBancoNaMemoria> } = {},
): BancosNaMemoria {
  const { porBuffet, ...doRegra3 } = opcoes;
  const armazenamentos = new Map<string, Storage>([[REGRA_3, regra3]]);
  const bancos = new Map<string, BancoNaMemoria>();
  const armazenamentoDe = (buffetId: string) => {
    exigirBuffet(buffetId);
    let a = armazenamentos.get(buffetId);
    if (!a) armazenamentos.set(buffetId, (a = criarArmazenamento()));
    return a;
  };
  return {
    armazenamentoDe,
    doBuffet(buffetId) {
      let banco = bancos.get(buffetId);
      if (!banco) bancos.set(buffetId, (banco = criarBancoNaMemoria(armazenamentoDe(buffetId), porBuffet?.[buffetId] ?? (buffetId === REGRA_3 ? doRegra3 : { primeiroNumero: 1 }))));
      return banco;
    },
    esquecerDados(buffetId) {
      const armazenamento = armazenamentoDe(buffetId);
      for (const chave of chavesDe(armazenamento, (c) => !ehChaveDeArquivo(c))) armazenamento.removeItem(chave);
    },
    async apagarArquivosDoBuffet(buffetId) {
      if (exigirBuffet(buffetId) === REGRA_3) throw new Error(MENSAGEM_BUFFET_PROTEGIDO);
      // os arquivos da biblioteca dos modelos nunca saem por aqui (nem pela varredura do cron)
      if (buffetId === BIBLIOTECA) throw new Error(MENSAGEM_BIBLIOTECA_PROTEGIDA);
      const armazenamento = armazenamentoDe(buffetId);
      const chaves = chavesDe(armazenamento, ehChaveDeArquivo);
      for (const chave of chaves) armazenamento.removeItem(chave);
      return chaves.length;
    },
    async buffetsComArquivos() {
      return [...armazenamentos].filter(([, a]) => chavesDe(a, ehChaveDeArquivo).length > 0).map(([id]) => id);
    },
  };
}
