/** Unidades e siglas que ficam como são. */
const INTACTAS = new Set(['g', 'kg', 'ml', 'L', 'und', 'PIX']);

/**
 * Uma mensagem das regras ("Informe o nome.") como as telas do estoque escrevem: a primeira letra de cada palavra em
 * maiúscula. Unidades, siglas, extensões de arquivo (".xlsx") e o que vem entre aspas (o que a dona digitou) ficam como
 * são.
 */
export function emTitulo(texto: string): string {
  return texto
    .split(/("[^"]*")/)
    .map((parte, i) => (i % 2 ? parte : parte.replace(/(?<![.\p{L}])\p{L}+/gu, (p) => (INTACTAS.has(p) ? p : p[0].toLocaleUpperCase('pt-BR') + p.slice(1)))))
    .join('');
}
