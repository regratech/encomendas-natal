/**
 * Dados que um navegador guardava antes do servidor local (07/10/2026). Na primeira vez que o app abre nesse navegador,
 * eles vão para o servidor, mas só as chaves que o servidor ainda não tem: nada que já está no sistema é trocado.
 * Sessão (quem está logado), sacola e o menu recolhido continuam só no navegador.
 */
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';

const PREFIXO = 'encomendas:';
const SO_DO_NAVEGADOR = new Set([
  'encomendas:sessao-cliente',
  'encomendas:sessao-adm',
  'encomendas:sessao-equipe',
  'encomendas:sacola',
  'encomendas:menu-recolhido',
]);
/** Marca, no navegador, que os dados antigos dele já foram oferecidos ao servidor. */
export const CHAVE_DA_MIGRACAO = 'encomendas:dados-enviados-ao-servidor';
export const AVISO_DA_MIGRACAO = 'Dados deste navegador enviados ao sistema.';

// as sessões (16/10/2026: também as de cada aba e de cada tipo, `encomendas:sessao-...` e `encomendas:sessoes-...`) nunca vão;
// a sacola de cada loja aberta pela barra (`encomendas:sacola@<nome>`, 03/11/2026) também não
export const chaveMigravel = (chave: string) =>
  chave.startsWith(PREFIXO) && !SO_DO_NAVEGADOR.has(chave) && !/^encomendas:(sess(ao|oes)-|sacola@)/.test(chave) && chave !== CHAVE_DA_MIGRACAO;

/** As chaves de dados guardadas neste navegador (vazio se já foram enviadas antes). */
export function dadosAntigosDoNavegador(armazenamento: Storage): Record<string, string> {
  if (armazenamento.getItem(CHAVE_DA_MIGRACAO) !== null) return {};
  const dados: Record<string, string> = {};
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i);
    if (chave === null || !chaveMigravel(chave)) continue;
    const valor = armazenamento.getItem(chave);
    if (valor !== null) dados[chave] = valor;
  }
  return dados;
}

/**
 * Os dados antigos de um navegador são do Regra 3: desde 04/11/2026 (entrar geral na raiz) ele abre em `/regra3`, e só
 * lá eles são oferecidos ao servidor (nunca na raiz, que não é buffet nenhum, nem na loja de outro buffet).
 */
export function deveMigrarDadosAntigos(caminho: string): boolean {
  return prefixoDaLoja(caminho) === '/regra3';
}

/** Copia para `destino` só as chaves de dados que ele ainda não tem; devolve as que copiou. */
export function importarSemSobrescrever(destino: Storage, dados: Record<string, unknown>): string[] {
  const importadas: string[] = [];
  for (const [chave, valor] of Object.entries(dados)) {
    if (!chaveMigravel(chave) || typeof valor !== 'string' || destino.getItem(chave) !== null) continue;
    try {
      JSON.parse(valor);
    } catch {
      continue; // valor estragado não entra
    }
    destino.setItem(chave, valor);
    importadas.push(chave);
  }
  return importadas;
}
