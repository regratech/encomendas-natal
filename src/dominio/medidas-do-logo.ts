/**
 * O tamanho do logo do buffet na tela (pedido da dona de 10/11/2026): cada buffet envia um logo de um formato (largo,
 * quadrado, alto), e na mesma altura um logo quadrado parecia minúsculo perto de um largo. Agora todos ocupam a MESMA
 * ÁREA, a de um logo 4:1 na altura pedida, sem esticar nada (a proporção do arquivo fica igual):
 *  - o quadrado e o alto ficam mais altos, até 1,5 vez a altura pedida;
 *  - o muito largo fica mais baixo, sem passar da largura do logo do sistema (2900×550) na altura pedida.
 */

/** A proporção (largura ÷ altura) que aparece exatamente na altura pedida. */
export const PROPORCAO_DE_REFERENCIA = 4;
/** Quantas vezes a altura pedida um logo quadrado ou alto pode chegar. */
export const ALTURA_MAXIMA_DO_LOGO = 1.5;
/** A largura máxima, em alturas pedidas (a do logo do sistema, 2900×550). */
export const LARGURA_MAXIMA_DO_LOGO = 2900 / 550;

/** A largura e a altura (px) do logo com estas medidas do arquivo, para a `altura` pedida; sem medidas, `undefined`. */
export function medidasDoLogo(larguraDoArquivo: number, alturaDoArquivo: number, altura: number): { largura: number; altura: number } | undefined {
  if (!(larguraDoArquivo > 0 && alturaDoArquivo > 0 && altura > 0)) return undefined;
  const proporcao = larguraDoArquivo / alturaDoArquivo;
  let h = Math.min(altura * Math.sqrt(PROPORCAO_DE_REFERENCIA / proporcao), altura * ALTURA_MAXIMA_DO_LOGO);
  let w = h * proporcao;
  if (w > altura * LARGURA_MAXIMA_DO_LOGO) {
    w = altura * LARGURA_MAXIMA_DO_LOGO;
    h = w / proporcao;
  }
  return { largura: w, altura: h };
}
