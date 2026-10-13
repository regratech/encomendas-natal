/** Unidades e siglas que ficam como são ("kg" não vira "Kg"). */
const INTACTAS = new Set(['g', 'kg', 'ml', 'L', 'und', 'PIX']);

/**
 * Uma mensagem das regras ("Informe o nome.") como as telas escrevem: a Primeira Letra De Cada Palavra Em Maiúscula
 * (as preposições também). Unidades, siglas (PIX, CEP, DDD: o que já vem em maiúsculas não muda), nomes como
 * "WhatsApp", extensões de arquivo (".xlsx"), o que vem entre aspas e os textos de `preservar` (dados digitados: nomes
 * de insumos, de receitas, de itens) ficam como são; "e-mail" vira "E-mail". Texto que já está no padrão volta igual.
 */
export function emTitulo(texto: string, preservar: readonly string[] = []): string {
  const guardados: string[] = [];
  const guardar = (trecho: string) => `\u0000${guardados.push(trecho) - 1}\u0000`;
  let resto = texto.replace(/"[^"]*"/g, guardar);
  for (const p of [...new Set(preservar)].filter(Boolean).sort((a, b) => b.length - a.length)) resto = resto.split(p).join(guardar(p));
  return resto
    .replace(/(?<![.\p{L}])\p{L}+/gu, (palavra) => (INTACTAS.has(palavra) ? palavra : palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1)))
    .replace(/\bE-Mail\b/g, 'E-mail')
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => guardados[Number(i)]);
}
