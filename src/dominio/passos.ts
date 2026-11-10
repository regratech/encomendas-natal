/** Número que algumas receitas trazem no começo do passo ("1. ", "2) ", "3 - "). Quantidades como "1,5 kg" ou "3 - 5 minutos" não contam. */
const NUMERO_INICIAL = /^(?:\s*\d+(?:\s*[.)](?!\d)|\s*[-–—:]\s+(?=[^\d\s])))+\s*/;

/** Tira o número do começo do passo: na tela só fica o número do círculo. */
export function semNumeroInicial(passo: string): string {
  return passo.replace(NUMERO_INICIAL, '').trim();
}

/** Os passos como ficam guardados: sem o número digitado no começo (o número é o da posição) e sem os vazios. */
export const passosLimpos = (passos: readonly string[]): string[] => passos.map(semNumeroInicial).filter(Boolean);

/** Um passo como aparece na tela: o texto sem o número digitado e a posição dele na lista guardada. */
export interface PassoNaTela {
  indice: number;
  texto: string;
}

/**
 * Os passos que aparecem, na ordem guardada: sem o número digitado no começo e sem os vazios. O número de cada um é o
 * da posição nesta lista (nunca o digitado); `indice` diz qual passo guardado ele é, para mexer só nele.
 */
export const passosParaMostrar = (passos: readonly string[]): PassoNaTela[] =>
  passos.map((p, indice) => ({ indice, texto: semNumeroInicial(p) })).filter((p) => p.texto !== '');

/** Troca só o passo `indice` (sem o número digitado no começo); os outros ficam exatamente como estavam guardados. */
export const comPassoTrocado = (passos: readonly string[], indice: number, texto: string): string[] =>
  passos.map((p, i) => (i === indice ? semNumeroInicial(texto) : p));

/** Tira só o passo `indice`. */
export const semOPasso = (passos: readonly string[], indice: number): string[] => passos.filter((_, i) => i !== indice);

/** Troca o passo `indice` de lugar com o vizinho que aparece na tela (−1 sobe, +1 desce); na ponta, nada muda. */
export function comPassoMovido(passos: readonly string[], indice: number, para: -1 | 1): string[] {
  const naTela = passosParaMostrar(passos);
  const posicao = naTela.findIndex((p) => p.indice === indice);
  const vizinho = posicao < 0 ? undefined : naTela[posicao + para];
  if (!vizinho) return [...passos];
  const novos = [...passos];
  [novos[indice], novos[vizinho.indice]] = [novos[vizinho.indice], novos[indice]];
  return novos;
}

/** O passo novo no fim (sem o número digitado); vazio, nada muda. */
export function comPassoNovo(passos: readonly string[], texto: string): string[] {
  const limpo = semNumeroInicial(texto);
  return limpo ? [...passos, limpo] : [...passos];
}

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
