/** Unidades de medida: ficam como são ("kg" não vira "Kg"). */
const UNIDADES = new Set(['g', 'kg', 'ml', 'L', 'und']);

/**
 * Uma mensagem das regras ("Informe o nome da receita.") com a Primeira Letra De Cada Palavra Em Maiúscula, como os
 * textos das telas. Unidades (g, kg, ml, L, und), o que está entre aspas e os textos de `preservar` (dados digitados:
 * nomes de insumos, de receitas, de itens) ficam como são.
 */
export function emTitulo(texto: string, preservar: readonly string[] = []): string {
  const guardados: string[] = [];
  const guardar = (trecho: string) => `\u0000${guardados.push(trecho) - 1}\u0000`;
  let resto = texto.replace(/"[^"]*"/g, guardar);
  for (const p of [...new Set(preservar)].filter(Boolean).sort((a, b) => b.length - a.length)) resto = resto.split(p).join(guardar(p));
  return resto
    .replace(/\p{L}+/gu, (palavra) => (UNIDADES.has(palavra) ? palavra : palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1)))
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => guardados[Number(i)]);
}
