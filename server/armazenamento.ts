/**
 * O "localStorage" do servidor: a mesma interface `Storage` que os repositórios usam no navegador, mas guardada em
 * arquivos JSON numa pasta (`dados/`), um arquivo por chave. Cada gravação vai primeiro para um arquivo temporário e
 * depois troca o antigo (nunca fica um arquivo pela metade). `versao()` aumenta a cada gravação: as telas abertas
 * perguntam a versão de tempos em tempos e releem os dados quando ela muda.
 *
 * Os arquivos de fotos e vídeos dos produtos (chaves `PREFIXO_DAS_MIDIAS`) são grandes: ficam só no disco e são
 * lidos na hora em que alguém pede, para não ocupar a memória do servidor. Os anexos dos avisos (11/11/2026) também.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { PREFIXO_DOS_ANEXOS } from '@/dominio/anexos-do-aviso';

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
  /** Chaves que ficam só no disco (fotos e vídeos). Sem pasta (testes), tudo fica em `valores`. */
  const noDisco = new Set<string>();
  const ficaNoDisco = (chave: string) => !!pasta && (chave.startsWith(PREFIXO_DAS_MIDIAS) || chave.startsWith(PREFIXO_DOS_ANEXOS));
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    for (const arquivo of readdirSync(pasta)) {
      if (!arquivo.endsWith(EXTENSAO)) continue; // .tmp de uma gravação interrompida fica de fora
      const chave = decodeURIComponent(arquivo.slice(0, -EXTENSAO.length));
      if (ficaNoDisco(chave)) noDisco.add(chave);
      else valores.set(chave, readFileSync(join(pasta, arquivo), 'utf8'));
    }
  }
  let versao = Date.now();

  const armazenamento: ArmazenamentoDoServidor = {
    get length() {
      return valores.size + noDisco.size;
    },
    key: (indice) => [...valores.keys(), ...noDisco][indice] ?? null,
    getItem(chave) {
      if (!noDisco.has(chave)) return valores.get(chave) ?? null;
      try {
        return readFileSync(join(pasta!, nomeDoArquivo(chave)), 'utf8');
      } catch {
        return null;
      }
    },
    setItem(chave, valor) {
      const texto = String(valor);
      if (pasta) gravarAtomico(join(pasta, nomeDoArquivo(chave)), texto);
      if (ficaNoDisco(chave)) noDisco.add(chave);
      else valores.set(chave, texto);
      versao++;
    },
    removeItem(chave) {
      if (!valores.has(chave) && !noDisco.has(chave)) return;
      if (pasta) rmSync(join(pasta, nomeDoArquivo(chave)), { force: true });
      valores.delete(chave);
      noDisco.delete(chave);
      versao++;
    },
    clear() {
      for (const chave of [...valores.keys(), ...noDisco]) armazenamento.removeItem(chave);
    },
    versao: () => versao,
  };
  return armazenamento;
}
