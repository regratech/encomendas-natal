import { ErroDeAcesso } from '@/dominio/erros';
import { lerCsv, type Celula } from '@/dominio/importacao';

/** Uma aba da planilha: as linhas como estão no arquivo (nada é presumido sobre o que cada coluna é). */
export interface AbaDaPlanilha {
  nome: string;
  linhas: Celula[][];
}

export const MENSAGEM_TIPO_DE_ARQUIVO = 'Escolha um Arquivo .xlsx ou .csv.';
export const MENSAGEM_ARQUIVO_ILEGIVEL = 'Não Foi Possível Ler o Arquivo.';
export const MENSAGEM_ARQUIVO_VAZIO = 'O Arquivo Não Tem Linhas.';

function lerBytes(arquivo: Blob): Promise<ArrayBuffer> {
  return new Promise((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result as ArrayBuffer);
    leitor.onerror = () => recusar(new Error(MENSAGEM_ARQUIVO_ILEGIVEL));
    leitor.readAsArrayBuffer(arquivo);
  });
}

/** O texto de um CSV: UTF-8 quando é válido; senão, o Windows-1252 que o Excel em português costuma gravar. */
export function textoDoCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Uma célula de .xlsx como a importação a recebe: datas viram texto (dd/mm/aaaa); o resto fica como está. */
function celula(valor: unknown): Celula {
  if (valor instanceof Date) return valor.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') return valor;
  return null;
}

/**
 * Lê o arquivo que a dona escolheu (.xlsx ou .csv) em abas de linhas e colunas. O .csv tem uma aba só. Outro tipo de
 * arquivo, arquivo que não abre ou sem linhas: `ErroDeAcesso` com a mensagem para a tela.
 */
export async function lerPlanilha(arquivo: File): Promise<AbaDaPlanilha[]> {
  const nome = arquivo.name.toLowerCase();
  let abas: AbaDaPlanilha[];
  if (nome.endsWith('.csv')) {
    abas = [{ nome: arquivo.name, linhas: lerCsv(textoDoCsv(await lerBytes(arquivo))) }];
  } else if (nome.endsWith('.xlsx')) {
    try {
      const { default: lerXlsx } = await import('read-excel-file/universal');
      const bytes = await lerBytes(arquivo);
      // uma cópia no `ArrayBuffer` deste contexto (o do leitor de arquivos pode ser de outro)
      const planilhas = await lerXlsx(new Uint8Array(bytes).slice().buffer);
      abas = planilhas.map((p) => ({ nome: p.sheet, linhas: p.data.map((linha) => linha.map(celula)) }));
    } catch {
      throw new ErroDeAcesso(MENSAGEM_ARQUIVO_ILEGIVEL);
    }
  } else throw new ErroDeAcesso(MENSAGEM_TIPO_DE_ARQUIVO);
  abas = abas.filter((a) => a.linhas.length > 0);
  if (!abas.length) throw new ErroDeAcesso(MENSAGEM_ARQUIVO_VAZIO);
  return abas;
}
