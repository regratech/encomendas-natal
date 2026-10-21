/** Número que algumas receitas trazem no começo do passo ("1. ", "2) ", "3 - "). Quantidades como "1,5 kg" ou "3 - 5 minutos" não contam. */
const NUMERO_INICIAL = /^(?:\s*\d+(?:\s*[.)](?!\d)|\s*[-–—:]\s+(?=[^\d\s])))+\s*/;

/** Tira o número do começo do passo: na tela só fica o número do círculo. */
export function semNumeroInicial(passo: string): string {
  return passo.replace(NUMERO_INICIAL, '').trim();
}

/** Os passos como ficam guardados: sem o número digitado no começo (o número é o da posição) e sem os vazios. */
export const passosLimpos = (passos: readonly string[]): string[] => passos.map(semNumeroInicial).filter(Boolean);

/** Limites do passo a passo das receitas novas (pedido da dona de 21/10/2026). */
export const MAXIMO_DE_PASSOS = 50;
export const MAXIMO_DO_PASSO = 1000;

/** Os erros do passo a passo de uma receita nova (vazio = pode salvar); é opcional: nenhum passo também vale. */
export function validarPassos(passos: unknown): string[] {
  if (!Array.isArray(passos) || passos.some((p) => typeof p !== 'string')) return ['Passo a passo inválido.'];
  const limpos = passosLimpos(passos as string[]);
  const erros: string[] = [];
  if (limpos.length > MAXIMO_DE_PASSOS) erros.push(`O passo a passo pode ter até ${MAXIMO_DE_PASSOS} passos.`);
  if (limpos.some((p) => p.length > MAXIMO_DO_PASSO)) erros.push(`Cada passo pode ter até ${MAXIMO_DO_PASSO.toLocaleString('pt-BR')} letras.`);
  return erros;
}
