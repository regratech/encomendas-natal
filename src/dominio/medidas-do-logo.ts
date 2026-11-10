/**
 * O tamanho do logo do buffet na tela (pedido da dona de 10/11/2026): cada buffet envia um logo de um formato (largo,
 * quadrado, alto), e na mesma altura um logo quadrado ou alto parecia minúsculo perto de um largo. Cada formato ganha uma
 * altura própria, em vezes a altura do lugar (a do logo do sistema), para todos ficarem legíveis e com o mesmo destaque
 * do logo do sistema, sem esticar nada (a proporção do arquivo fica igual):
 *  - largo (3:1 ou mais): 1,1 vez a altura, até 7 alturas de largura (um muito largo fica mais baixo para caber);
 *  - quadrado (1:1): 1,35 vez;
 *  - alto (1:2 ou mais alto): 1,75 vez.
 * Entre um formato e outro, a altura vai mudando aos poucos. Num quadro de altura fixa (o cartão da capa), o logo não
 * passa da altura do quadro.
 */

/** Quantas vezes a altura do lugar, pelo formato (largura ÷ altura do arquivo). */
const ALTURA_DO_LARGO = 1.1;
const ALTURA_DO_QUADRADO = 1.35;
export const ALTURA_DO_ALTO = 1.75;
/** A largura máxima, em alturas do lugar. */
export const LARGURA_MAXIMA_DO_LOGO = 7;

/** Vai de `a` (em `de`) a `b` (em `ate`), aos poucos. */
const entre = (x: number, de: number, ate: number, a: number, b: number) => a + ((b - a) * (Math.min(Math.max(x, de), ate) - de)) / (ate - de);

/** Quantas vezes a altura do lugar o logo deste formato ocupa. */
export function fatorDaAltura(proporcao: number): number {
  return proporcao >= 1 ? entre(proporcao, 1, 3, ALTURA_DO_QUADRADO, ALTURA_DO_LARGO) : entre(proporcao, 0.5, 1, ALTURA_DO_ALTO, ALTURA_DO_QUADRADO);
}

/** A largura e a altura (px) do logo com estas medidas do arquivo, para a `altura` do lugar; sem medidas, `undefined`. */
export function medidasDoLogo(larguraDoArquivo: number, alturaDoArquivo: number, altura: number): { largura: number; altura: number } | undefined {
  if (!(larguraDoArquivo > 0 && alturaDoArquivo > 0 && altura > 0)) return undefined;
  const proporcao = larguraDoArquivo / alturaDoArquivo;
  let h = altura * fatorDaAltura(proporcao);
  let w = h * proporcao;
  if (w > altura * LARGURA_MAXIMA_DO_LOGO) {
    w = altura * LARGURA_MAXIMA_DO_LOGO;
    h = w / proporcao;
  }
  return { largura: w, altura: h };
}

/** A partir desta proporção (largura ÷ altura), o cartão do logo na capa vira um retângulo. */
export const PROPORCAO_DO_LOGO_LARGO = 1.6;
/** O que o cartão tem em volta do logo: a folga de dentro (4 px de cada lado) e a borda (1 px de cada lado). */
const SOBRA_DO_CARTAO = 10;

/**
 * A largura (px) do cartão do logo na capa da vitrine (pedido da dona de 10/11/2026): para um logo largo, um retângulo da
 * mesma altura do cartão quadrado que cabe o logo na altura da capa (`altura`), com a mesma folga, de 64 a 160 px no
 * celular e de 80 a 200 px no computador. Quadrado, alto ou ainda sem as medidas: `undefined` (o cartão quadrado).
 */
export function larguraDoCartaoDoLogo(proporcao: number, altura = 40): { celular: number; computador: number } | undefined {
  if (!(proporcao >= PROPORCAO_DO_LOGO_LARGO)) return undefined;
  const largura = Math.round(medidasDoLogo(proporcao * 100, 100, altura)!.largura + SOBRA_DO_CARTAO);
  const entreOs = (min: number, max: number) => Math.min(max, Math.max(min, largura));
  return { celular: entreOs(64, 160), computador: entreOs(80, 200) };
}
