/**
 * De onde a API tira os dados a cada pedido. As regras continuam as de sempre (`criarRepositoriosLocais`, síncronas sobre
 * um `Storage`); muda quem entrega esse `Storage`:
 *
 * - `criarFonteLocal`: o armazenamento de sempre (arquivos em `dados/` ou memória), um único processo, uma chamada por
 *   vez (a fila de sempre). É o `npm run dev` sem Supabase e a maior parte dos testes.
 * - `criarFonteSemEstado` (hospedagem na Vercel, 16/10/2026): nada fica na memória entre um pedido e outro. Cada pedido
 *   HTTP abre uma `Execucao`: lê do banco só as chaves de que a chamada precisa (`precarregar`, uma ida ao banco), roda
 *   as regras sobre um `Storage` só deste pedido e, no fim, grava só as chaves que mudaram, todas numa transação, com a
 *   versão de cada chave lida conferida (`BancoDeChaves.gravar`). Se outra chamada (em outra instância) mudou uma dessas
 *   chaves no meio do caminho, a gravação volta com `conflito`: as chaves são lidas de novo e a chamada inteira roda de
 *   novo (até `TENTATIVAS_NO_CONFLITO` vezes). Uma chave que a chamada leu sem estar prevista não trava nada: a leitura
 *   devolve "falta", a rodada é descartada, a chave é lida e a chamada roda de novo (`RODADAS_DE_LEITURA`).
 */
import { criarRepositoriosLocais, type OpcoesDosRepositorios, type Repositorios } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { PREFIXO_DOS_ANEXOS } from '@/dominio/anexos-do-aviso';
import type { MedidorDeDistancia } from '@/dominio/frete';
import type { EnviadorDeEmail } from '@/dominio/notificacoes';
import type { ArmazenamentoDoServidor } from './armazenamento';
import { ErroDeContagem } from './armazenamento-em-tabelas';
import { arquivoDoValor, ehChaveDeArquivo, valorDoArquivo } from './armazenamento-supabase';
import { ehBancoDosBuffets, exigirBuffet, type BancoDeChaves, type BancoDosBuffets } from './banco-de-chaves';
import { BIBLIOTECA, REGRA_3 } from './buffets';
import { estadoDoValor, mudancaDaChave, textoDoEstado, type Estado } from './tabelas';

export type Tarefa<T> = (repos: Repositorios, armazenamento: Storage) => Promise<T>;

/** Os dados de UM pedido HTTP. */
export interface Execucao {
  /** Lê de uma vez as chaves que o pedido vai usar (na fonte local, nada a fazer). */
  precarregar(chaves: Iterable<string>): Promise<void>;
  /** Roda as regras e grava o que mudou (na fonte sem estado, com a conferência das versões). */
  executar<T>(tarefa: Tarefa<T>): Promise<T>;
  /** O que está rodando agora (grupo.metodo), para o registro das chaves imprevistas. */
  rotulo?: string;
  /**
   * A versão geral do buffet logo depois da última gravação deste pedido (só na fonte sem estado; sem gravação, nada).
   * A tela que gravou fica sabendo que a versão nova é a dela e não precisa reler tudo (`src/dados/vigia-da-versao.ts`).
   */
  versaoGravada?: number;
}

/**
 * Vários buffets (F0, 27/10/2026): tudo recebe o buffet (`buffetId`, o que o middleware `resolverBuffet` achou pelo
 * endereço): os dados, a versão, os arquivos e os resultados guardados de um buffet nunca se misturam com os de outro.
 */
export interface FonteDeDados {
  abrir(buffetId: string): Execucao;
  /** O número que as telas deste buffet perguntam para saber se algo mudou. */
  versao(buffetId: string): Promise<number>;
  /**
   * Um endereço curto e assinado para o navegador buscar um arquivo (foto, vídeo) direto do Storage. `undefined`: a fonte
   * não tem isso (o arquivo sai pela própria API).
   */
  enderecoDoArquivo?(buffetId: string, chave: string): Promise<string | undefined>;
  /** Um endereço curto e assinado para a tela mandar um arquivo direto ao Storage; sem isso, vai pela própria API. */
  enderecoDeEnvio?(buffetId: string, chave: string, tipo: string): Promise<{ url: string; cabecalhos: Record<string, string> }>;
  /**
   * Um resultado que só depende de `chaves` (a vitrine), guardado POR BUFFET: enquanto nenhuma delas mudar, volta o
   * guardado sem ler os dados (só as versões). Sem isso (a fonte local, tudo na memória), calcula sempre.
   */
  lembrar?<T>(buffetId: string, nome: string, chaves: string[], calcular: (exec: Execucao) => Promise<T>): Promise<T>;
  /** Na fonte sem estado: as chaves lidas fora do previsto, por rótulo (grupo.metodo), para o log e os testes. */
  readonly imprevistas?: Map<string, Set<string>>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Fonte local

/**
 * O armazenamento de sempre, com uma chamada por vez (duas gravações nunca se misturam). Os arquivos de `dados/` (ou a
 * memória) são do Regra 3; com `biblioteca` (12/11/2026), também os da biblioteca dos modelos (outra pasta), que registra
 * as novidades (`registrarNovidadesDoRegra3`). Outro buffet: erro.
 */
export function criarFonteLocal(armazenamento: ArmazenamentoDoServidor, opcoes: OpcoesDosRepositorios = {}, biblioteca?: ArmazenamentoDoServidor): FonteDeDados {
  let fila: Promise<unknown> = Promise.resolve();
  const umPorVez = <T>(tarefa: () => Promise<T>): Promise<T> => {
    const resultado = fila.then(tarefa, tarefa);
    fila = resultado.catch(() => undefined);
    return resultado;
  };
  const execucaoDe = (arm: ArmazenamentoDoServidor, o: OpcoesDosRepositorios) => {
    const repos = criarRepositoriosLocais(arm, o);
    const execucao: Execucao = {
      precarregar: async () => undefined,
      executar: (tarefa) => umPorVez(() => tarefa(repos, arm)),
    };
    return { execucao, armazenamento: arm };
  };
  const dados = new Map([[REGRA_3, execucaoDe(armazenamento, opcoes)]]);
  if (biblioteca) dados.set(BIBLIOTECA, execucaoDe(biblioteca, { ...opcoes, registrarNovidadesDoRegra3: true }));
  const doBuffet = (buffetId: string) => {
    const d = dados.get(buffetId);
    if (!d) throw new Error('Os dados locais são só do Regra 3 e da biblioteca dos modelos.');
    return d;
  };
  return {
    abrir: (buffetId) => doBuffet(buffetId).execucao,
    versao: async (buffetId) => doBuffet(buffetId).armazenamento.versao(),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fonte sem estado

/** Uma rodada leu uma chave que não estava carregada: a rodada é descartada. */
export class ErroDeChaveFaltando extends Error {
  constructor() {
    super('Faltou carregar uma chave.');
  }
}

/** A gravação não passou depois de todas as tentativas (muita gente mudando as mesmas coisas ao mesmo tempo). */
export class ErroDeConcorrencia extends Error {}
export const MENSAGEM_DE_CONCORRENCIA = 'Outra pessoa mudou isso agora. Tente novamente.';

export const TENTATIVAS_NO_CONFLITO = 12;
export const RODADAS_DE_LEITURA = 8;

/** O que este pedido HTTP sabe de cada chave (o texto, o estado no banco e a versão lida). */
interface Conhecida {
  texto: string | null;
  estado?: Estado;
  versao?: number;
  divergente?: boolean;
}

/** O `Storage` de uma rodada: lê do que o pedido carregou, anota o que falta e guarda as gravações à parte. */
export class ArmazenamentoDoPedido implements Storage {
  readonly escritas = new Map<string, string | null>();
  readonly lidas = new Set<string>();
  readonly faltas = new Set<string>();
  constructor(private readonly conhecidas: Map<string, Conhecida>) {}

  get length(): number {
    throw new Error('A API sem estado não percorre todas as chaves.');
  }
  key(): string | null {
    throw new Error('A API sem estado não percorre todas as chaves.');
  }
  getItem(chave: string): string | null {
    this.lidas.add(chave);
    if (this.escritas.has(chave)) return this.escritas.get(chave)!;
    const conhecida = this.conhecidas.get(chave);
    if (conhecida) return conhecida.texto;
    this.faltas.add(chave);
    return null;
  }
  setItem(chave: string, valor: string): void {
    const texto = String(valor);
    if (!ehChaveDeArquivo(chave)) {
      JSON.parse(texto); // as tabelas só guardam JSON: recusa aqui, como o armazenamento em tabelas
      // para gravar uma chave de dados é preciso saber o que o banco tem (a diferença e a versão)
      if (!this.conhecidas.has(chave)) this.faltas.add(chave);
    }
    this.escritas.set(chave, texto);
  }
  removeItem(chave: string): void {
    if (!ehChaveDeArquivo(chave) && !this.conhecidas.has(chave) && !this.escritas.has(chave)) this.faltas.add(chave);
    this.escritas.set(chave, null);
  }
  clear(): void {
    throw new Error('A API sem estado não apaga todas as chaves.');
  }
}

export interface OpcoesDaFonteSemEstado {
  /** Um enviador para todos, ou um por buffet (o nome do buffet vai no remetente dos avisos ao cliente). */
  enviador?: EnviadorDeEmail | ((buffetId: string) => EnviadorDeEmail);
  /** Um medidor para todos, ou um por buffet (o cache e o limite do frete no banco são de cada buffet). */
  medidorDeDistancia?: MedidorDeDistancia | ((buffetId: string) => MedidorDeDistancia | undefined);
  /** Onde avisar (padrão: console). */
  avisar?: (mensagem: string) => void;
  /** Espera antes de tentar de novo depois de um conflito (os testes trocam por nada). */
  esperar?: (ms: number) => Promise<void>;
  /** Quantos arquivos baixar ao mesmo tempo. */
  downloadsSimultaneos?: number;
  /** Por quanto tempo um resultado guardado vale no máximo (mesmo sem mudança nas versões). */
  validadeDaLembranca?: number;
  /** Validade dos endereços assinados dos arquivos. */
  segundosDoEndereco?: number;
  /**
   * Os testes ligam: uma chave lida fora do previsto (`precarregar`) que não é de arquivo vira erro, para o mapa das
   * chaves (`chaves-dos-metodos.ts`) nunca ficar para trás.
   */
  estrito?: boolean;
}

/** Baixa com no máximo `simultaneos` ao mesmo tempo. */
async function emParalelo<T>(itens: T[], simultaneos: number, fazer: (item: T) => Promise<void>) {
  const fila = [...itens];
  const trabalhar = async () => {
    for (let item = fila.shift(); item !== undefined; item = fila.shift()) await fazer(item);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(simultaneos, fila.length)) }, trabalhar));
}

/**
 * `bancos`: os bancos de cada buffet (`doBuffet`); um `BancoDeChaves` sozinho é o banco só do Regra 3 (os testes de
 * sempre): pedir outro buffet a ele é erro.
 */
export function criarFonteSemEstado(bancos: BancoDosBuffets | BancoDeChaves, opcoes: OpcoesDaFonteSemEstado = {}): FonteDeDados {
  const avisar = opcoes.avisar ?? ((m: string) => console.warn(m));
  const esperar = opcoes.esperar ?? ((ms: number) => new Promise<void>((pronto) => setTimeout(pronto, ms)));
  const simultaneos = opcoes.downloadsSimultaneos ?? 8;
  const imprevistas = new Map<string, Set<string>>();
  const bancoDo = (buffetId: string): BancoDeChaves => {
    exigirBuffet(buffetId);
    if (ehBancoDosBuffets(bancos)) return bancos.doBuffet(buffetId);
    if (buffetId !== REGRA_3) throw new Error('Este banco é só do Regra 3.');
    return bancos;
  };
  const medidorDo = (buffetId: string) =>
    typeof opcoes.medidorDeDistancia === 'function' ? opcoes.medidorDeDistancia(buffetId) : opcoes.medidorDeDistancia;

  function abrir(buffetId: string): Execucao {
    const banco = bancoDo(buffetId);
    const medidorDeDistancia = medidorDo(buffetId);
    const enviador = typeof opcoes.enviador === 'function' ? opcoes.enviador(buffetId) : opcoes.enviador;
    const conhecidas = new Map<string, Conhecida>();
    /** O número reservado por este pedido: refazer a chamada (conflito) não gasta outro número. */
    let numeroReservado: number | undefined;
    /** A rodada em andamento (os serviços de fora param se ela já leu algo que faltava). */
    let rodada: ArmazenamentoDoPedido | undefined;
    const exigirRodadaCompleta = () => {
      if (rodada && rodada.faltas.size > 0) throw new ErroDeChaveFaltando();
    };

    async function carregar(chaves: Iterable<string>) {
      const novas = [...new Set(chaves)].filter((c) => !conhecidas.has(c));
      const dados = novas.filter((c) => !ehChaveDeArquivo(c));
      const arquivos = novas.filter(ehChaveDeArquivo);
      await Promise.all([
        dados.length
          ? banco.ler(dados).then((lidas) => {
              for (const [chave, lida] of lidas)
                conhecidas.set(chave, { texto: lida.estado ? textoDoEstado(lida.estado) : null, estado: lida.estado, versao: lida.versao, divergente: lida.divergente });
            })
          : undefined,
        emParalelo(arquivos, simultaneos, async (chave) => {
          const arquivo = await banco.baixarArquivo(chave);
          conhecidas.set(chave, { texto: arquivo ? valorDoArquivo(arquivo) : null });
        }),
      ]);
    }

    const opcoesDosRepositorios: OpcoesDosRepositorios = {
      arquivosPorEndereco: true,
      // o primeiro número de pedido é o do buffet: o contador do banco aplica (`buffets.primeiro_numero_do_pedido`)
      primeiroNumeroDoPedido: 1,
      // as sementes (produtos, receitas, embalagem e insumos da planilha) são só do Regra 3 e da biblioteca dos modelos
      // (12/11/2026: as duas já nascem com as listas gravadas; a semente só aparece onde nada foi gravado)
      semSemente: buffetId !== REGRA_3 && buffetId !== BIBLIOTECA,
      // as novidades do Festa salva (central de avisos, 09/11/2026): desde 12/11/2026, só a biblioteca dos modelos registra
      // (as mudanças na loja Regra 3 são dela)
      registrarNovidadesDoRegra3: buffetId === BIBLIOTECA,
      reservarNumeroDoPedido: async (minimo) => {
        exigirRodadaCompleta();
        if (numeroReservado === undefined || numeroReservado < minimo) numeroReservado = Math.max(await banco.proximoNumeroDoPedido(minimo), minimo);
        return numeroReservado;
      },
      ...(medidorDeDistancia && {
        medidorDeDistancia: {
          medir: (origem, destino, o) => {
            exigirRodadaCompleta();
            return medidorDeDistancia.medir(origem, destino, o);
          },
        },
      }),
      ...(enviador && {
        enviador: {
          ligado: enviador.ligado,
          ...(enviador.motivo && { motivo: enviador.motivo }),
          enviar: (mensagem: Parameters<EnviadorDeEmail['enviar']>[0]) => {
            exigirRodadaCompleta();
            return enviador.enviar(mensagem);
          },
        } as EnviadorDeEmail,
      }),
    };

    /** Grava o que a rodada mudou. `true`: gravado; `false`: conflito (as chaves em conflito já foram relidas). */
    async function persistir(r: ArmazenamentoDoPedido): Promise<boolean> {
      const mudadas = [...r.escritas].filter(([chave, texto]) => {
        const conhecida = conhecidas.get(chave);
        return !conhecida || conhecida.texto !== texto;
      });
      if (mudadas.length === 0) return true;
      const arquivosGravados = mudadas.filter(([c, t]) => ehChaveDeArquivo(c) && t !== null) as [string, string][];
      const arquivosApagados = mudadas.filter(([c, t]) => ehChaveDeArquivo(c) && t === null && conhecidas.get(c)?.texto !== null).map(([c]) => c);
      const dados = mudadas.filter(([c]) => !ehChaveDeArquivo(c));

      // 1. arquivos novos antes dos registros que apontam para eles
      await emParalelo(arquivosGravados, simultaneos, ([chave, texto]) => banco.enviarArquivo(chave, arquivoDoValor(texto)));

      // 2. as chaves de dados numa transação só, conferindo as versões de tudo o que a rodada leu ou gravou
      const desejados = new Map<string, Estado | undefined>();
      const mudancas = [];
      for (const [chave, texto] of dados) {
        const conhecida = conhecidas.get(chave)!;
        const desejado = estadoDoValor(chave, texto);
        desejados.set(chave, desejado);
        const mudanca = mudancaDaChave(chave, conhecida.estado, desejado, !!conhecida.divergente);
        if (mudanca) mudancas.push(mudanca);
      }
      let geralSubiu = false;
      if (mudancas.length) {
        const versoes: Record<string, number> = {};
        for (const chave of [...r.lidas, ...desejados.keys()]) {
          const conhecida = conhecidas.get(chave);
          if (!ehChaveDeArquivo(chave) && conhecida?.versao !== undefined) versoes[chave] = conhecida.versao;
        }
        let resultado;
        try {
          resultado = await banco.gravar(mudancas, versoes);
        } catch (erro) {
          if (!(erro instanceof ErroDeContagem)) throw erro;
          // o banco não tem o que o pedido achava: as coleções vão completas na próxima tentativa
          for (const m of mudancas) if (m.operacao === 'colecao') conhecidas.set(m.chave, { ...conhecidas.get(m.chave)!, divergente: true });
          await desfazerMidias(arquivosGravados);
          return false;
        }
        if ('conflito' in resultado) {
          for (const chave of resultado.conflito) conhecidas.delete(chave);
          await carregar(resultado.conflito);
          await desfazerMidias(arquivosGravados);
          return false;
        }
        geralSubiu = true;
        execucao.versaoGravada = resultado.geral;
        for (const [chave, desejado] of desejados)
          conhecidas.set(chave, {
            texto: desejado ? textoDoEstado(desejado) : null,
            estado: desejado,
            versao: resultado.versoes[chave] ?? conhecidas.get(chave)!.versao,
            divergente: false,
          });
      } else {
        for (const [chave, desejado] of desejados) conhecidas.set(chave, { ...conhecidas.get(chave)!, texto: desejado ? textoDoEstado(desejado) : null, estado: desejado });
      }

      // 3. os arquivos que saíram, por último (só depois de os registros estarem gravados)
      if (arquivosApagados.length) await banco.apagarArquivos(arquivosApagados).catch((e: unknown) => avisar(`Arquivos não apagados: ${e instanceof Error ? e.message : e}`));
      for (const [chave, texto] of [...arquivosGravados, ...arquivosApagados.map((c) => [c, null] as const)]) conhecidas.set(chave, { texto });
      if (!geralSubiu && (arquivosGravados.length || arquivosApagados.length)) execucao.versaoGravada = await banco.subirVersaoGeral();
      return true;
    }

    /** Depois de um conflito: as fotos e vídeos novos (id novo a cada gravação) não ficam soltos no Storage. */
    async function desfazerMidias(gravados: [string, string][]) {
      // e os anexos dos avisos (11/11/2026), também com id novo a cada gravação
      const midias = gravados.map(([c]) => c).filter((c) => c.startsWith(PREFIXO_DAS_MIDIAS) || c.startsWith(PREFIXO_DOS_ANEXOS));
      if (midias.length) await banco.apagarArquivos(midias).catch(() => undefined);
    }

    const execucao: Execucao = {
      precarregar: (chaves) => carregar(chaves),
      async executar<T>(tarefa: Tarefa<T>): Promise<T> {
        let conflitos = 0;
        let leituras = 0;
        for (;;) {
          const r = new ArmazenamentoDoPedido(conhecidas);
          rodada = r;
          let resultado: T | undefined;
          let erro: unknown;
          let falhou = false;
          try {
            resultado = await tarefa(criarRepositoriosLocais(r, opcoesDosRepositorios), r);
          } catch (e) {
            erro = e;
            falhou = true;
          } finally {
            rodada = undefined;
          }
          if (r.faltas.size > 0) {
            const faltas = [...r.faltas];
            const rotulo = execucao.rotulo ?? '(quem pede)';
            const doRotulo = imprevistas.get(rotulo) ?? new Set<string>();
            for (const chave of faltas) doRotulo.add(chave);
            imprevistas.set(rotulo, doRotulo);
            const deDados = faltas.filter((c) => !ehChaveDeArquivo(c));
            if (deDados.length) {
              const mensagem = `${rotulo}: chaves lidas fora do previsto: ${deDados.join(', ')}`;
              if (opcoes.estrito) throw new Error(mensagem);
              avisar(mensagem);
            }
            if (++leituras > RODADAS_DE_LEITURA) throw new Error('A chamada não terminou de carregar as chaves.');
            await carregar(faltas);
            continue;
          }
          if (falhou) throw erro;
          if (await persistir(r)) return resultado as T;
          if (++conflitos >= TENTATIVAS_NO_CONFLITO) throw new ErroDeConcorrencia(MENSAGEM_DE_CONCORRENCIA);
          await esperar(15 * conflitos + Math.floor(Math.random() * 30));
        }
      },
    };
    return execucao;
  }

  const validade = opcoes.validadeDaLembranca ?? 10 * 60 * 1000;
  async function lembrar<T>(buffetId: string, nome: string, chaves: string[], calcular: (exec: Execucao) => Promise<T>): Promise<T> {
    const banco = bancoDo(buffetId);
    // as versões ANTES de ler os dados: se algo mudar no meio, o guardado fica com versões velhas e é refeito depois
    const [versoes, guardada] = await Promise.all([banco.versoesDe(chaves), banco.lerLembranca(nome).catch(() => undefined)]);
    const iguais = guardada && Date.now() - guardada.em < validade && chaves.every((c) => guardada.versoes[c] === versoes[c]);
    if (iguais) return guardada.valor as T;
    const valor = await calcular(abrir(buffetId));
    await banco.gravarLembranca(nome, versoes, valor).catch((e: unknown) => avisar(`Lembrança ${nome} não guardada: ${e instanceof Error ? e.message : e}`));
    return valor;
  }

  // os endereços assinados existem quando o banco tem (o do Regra 3 serve de amostra: todos são do mesmo tipo)
  const amostra = bancoDo(REGRA_3);
  return {
    abrir,
    lembrar,
    versao: (buffetId) => bancoDo(buffetId).versaoGeral(),
    imprevistas,
    ...(amostra.enderecoDeEnvio && {
      enderecoDeEnvio: (buffetId: string, chave: string, tipo: string) => bancoDo(buffetId).enderecoDeEnvio!(chave, tipo),
    }),
    ...(amostra.enderecoDoArquivo && {
      enderecoDoArquivo: (buffetId: string, chave: string) => bancoDo(buffetId).enderecoDoArquivo!(chave, opcoes.segundosDoEndereco ?? 3600),
    }),
  };
}
