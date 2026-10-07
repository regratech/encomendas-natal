/**
 * O "localStorage" do servidor: a mesma interface `Storage` que os repositórios usam no navegador, mas guardada em
 * arquivos JSON numa pasta (`dados/`), um arquivo por chave. Cada gravação vai primeiro para um arquivo temporário e
 * depois troca o antigo (nunca fica um arquivo pela metade). `versao()` aumenta a cada gravação: as telas abertas
 * perguntam a versão de tempos em tempos e releem os dados quando ela muda.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ArmazenamentoDoServidor extends Storage {
  /** Número que muda a cada gravação (começa na hora em que o servidor ligou, para mudar também depois de religar). */
  versao(): number;
}

const EXTENSAO = '.json';
const nomeDoArquivo = (chave: string) => encodeURIComponent(chave) + EXTENSAO;

/** Troca o arquivo de uma vez; no Windows, um antivírus pode segurar o arquivo por um instante: tenta de novo. */
function gravarAtomico(caminho: string, conteudo: string) {
  const temporario = `${caminho}.${process.pid}.tmp`;
  writeFileSync(temporario, conteudo, 'utf8');
  for (let tentativa = 0; ; tentativa++) {
    try {
      renameSync(temporario, caminho);
      return;
    } catch (erro) {
      if (tentativa >= 5) {
        rmSync(temporario, { force: true });
        throw erro;
      }
      const ate = Date.now() + 20 * (tentativa + 1);
      while (Date.now() < ate); // espera curta e síncrona: a gravação precisa terminar antes da resposta
    }
  }
}

/** Sem `pasta`, fica só na memória (testes). */
export function criarArmazenamento(pasta?: string): ArmazenamentoDoServidor {
  const valores = new Map<string, string>();
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    for (const arquivo of readdirSync(pasta)) {
      if (!arquivo.endsWith(EXTENSAO)) continue; // .tmp de uma gravação interrompida fica de fora
      valores.set(decodeURIComponent(arquivo.slice(0, -EXTENSAO.length)), readFileSync(join(pasta, arquivo), 'utf8'));
    }
  }
  let versao = Date.now();

  const armazenamento: ArmazenamentoDoServidor = {
    get length() {
      return valores.size;
    },
    key: (indice) => [...valores.keys()][indice] ?? null,
    getItem: (chave) => valores.get(chave) ?? null,
    setItem(chave, valor) {
      const texto = String(valor);
      if (pasta) gravarAtomico(join(pasta, nomeDoArquivo(chave)), texto);
      valores.set(chave, texto);
      versao++;
    },
    removeItem(chave) {
      if (!valores.has(chave)) return;
      if (pasta) rmSync(join(pasta, nomeDoArquivo(chave)), { force: true });
      valores.delete(chave);
      versao++;
    },
    clear() {
      for (const chave of [...valores.keys()]) armazenamento.removeItem(chave);
    },
    versao: () => versao,
  };
  return armazenamento;
}
