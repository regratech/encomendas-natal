/** Número que algumas receitas trazem no começo do passo ("1. ", "2) ", "3 - "). Quantidades como "1,5 kg" ou "3 - 5 minutos" não contam. */
const NUMERO_INICIAL = /^(?:\s*\d+(?:\s*[.)](?!\d)|\s*[-–—:]\s+(?=[^\d\s])))+\s*/;

/** Tira o número do começo do passo: na tela só fica o número do círculo. */
export function semNumeroInicial(passo: string): string {
  return passo.replace(NUMERO_INICIAL, '').trim();
}
