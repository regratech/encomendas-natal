/** Unidades e siglas que ficam como são ("kg" não vira "Kg"). */
const INTACTAS = new Set(['g', 'kg', 'ml', 'L', 'und', 'PIX']);

/**
 * As palavras de ligação (artigos, preposições, conjunções e as contrações delas) que ficam em minúscula quando não são
 * a primeira palavra da frase: "Todos os Pedidos", "Preço de Compra por Unidade". A lista é a que a dona passou.
 */
export const PALAVRAS_DE_LIGACAO: readonly string[] = [
  ...['a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas'],
  ...['de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'por', 'pelo', 'pela', 'pelos', 'pelas', 'para', 'pra', 'com', 'sem', 'sob', 'sobre', 'entre', 'até', 'ao', 'aos', 'à', 'às'],
  ...['e', 'ou', 'mas', 'que', 'se', 'como', 'quando', 'num', 'numa'],
];
const DE_LIGACAO = new Set(PALAVRAS_DE_LIGACAO);

/** Depois destes sinais começa outra frase mesmo sem espaço: o parêntese e os separadores (" · ", " › ", " | ", " / "). */
const ABRE_FRASE = /[(·›|/—–]$/u;
/**
 * `antes`: tudo o que vem antes da palavra. A palavra é a primeira de uma frase? No começo do texto e depois de ". ",
 * ": ", "? " e "! " (com o espaço: em "13:00" e ".xlsx" não começa frase nenhuma), de um parêntese ou de um separador.
 */
export function comecaFrase(antes: string): boolean {
  const aparado = antes.trimEnd();
  // início do texto, ou só sinais antes (um marcador de lista, por exemplo)
  if (!/[\p{L}\p{N}\u0000]/u.test(aparado)) return true;
  if (/[.:?!…]$/u.test(aparado)) return aparado.length < antes.length;
  return ABRE_FRASE.test(aparado);
}

/**
 * O padrão dos textos de todas as telas (decisão da dona): a Primeira Letra de Cada Palavra em Maiúscula, com as
 * palavras de ligação (`PALAVRAS_DE_LIGACAO`) em minúscula, a não ser quando são a primeira palavra da frase: no começo
 * do texto e depois de ". ", ": ", "? " e "! " (e de um parêntese ou de um separador como " · "). "Todos os pedidos"
 * e "Todos Os Pedidos" viram "Todos os Pedidos".
 *
 * Unidades, siglas (PIX, CEP, FC, DDD: o que já vem em maiúsculas não muda), nomes como "WhatsApp", extensões de
 * arquivo (".xlsx"), o que vem entre aspas e os textos de `preservar` (dados digitados: nomes de insumos, de receitas,
 * de itens) ficam como são; "e-mail" vira "E-mail". Texto que já está no padrão volta igual.
 */
export function emTitulo(texto: string, preservar: readonly string[] = []): string {
  const guardados: string[] = [];
  const guardar = (trecho: string) => `\u0000${guardados.push(trecho) - 1}\u0000`;
  let resto = texto.replace(/"[^"]*"/g, guardar);
  for (const p of [...new Set(preservar)].filter(Boolean).sort((a, b) => b.length - a.length)) resto = resto.split(p).join(guardar(p));
  return resto
    .replace(/(?<![.\p{L}])\p{L}+/gu, (palavra: string, posicao: number, inteiro: string) => {
      if (INTACTAS.has(palavra)) return palavra;
      const antes = inteiro.slice(0, posicao);
      const depois = inteiro.slice(posicao + palavra.length);
      const minuscula = palavra.toLocaleLowerCase('pt-BR');
      // "E-mail", "Contra-filé": parte de palavra composta não é palavra de ligação
      const composta = /\p{L}-$/u.test(antes) || /^-\p{L}/u.test(depois);
      // sigla: duas letras ou mais, todas maiúsculas ("DE" numa sigla não é a preposição)
      const sigla = palavra.length > 1 && palavra === palavra.toLocaleUpperCase('pt-BR');
      if (DE_LIGACAO.has(minuscula) && !composta && !sigla && !comecaFrase(antes)) return minuscula;
      return palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1);
    })
    .replace(/\bE-Mail\b/g, 'E-mail')
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => guardados[Number(i)]);
}
