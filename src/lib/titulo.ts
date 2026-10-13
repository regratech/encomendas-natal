/** Unidades e siglas que ficam como são. */
const INTACTAS = new Set(['g', 'kg', 'ml', 'L', 'und', 'PIX']);

/**
 * Uma mensagem das regras ("Informe o nome.") como as telas escrevem: a primeira letra de cada palavra em maiúscula
 * (as preposições também). Unidades, siglas (PIX, CEP, DDD: o que já vem em maiúsculas não muda), nomes como
 * "WhatsApp", extensões de arquivo (".xlsx") e o que vem entre aspas (o que a dona digitou) ficam como são;
 * "e-mail" vira "E-mail". Texto que já está no padrão volta igual.
 */
export function emTitulo(texto: string): string {
  return texto
    .split(/("[^"]*")/)
    .map((parte, i) =>
      i % 2
        ? parte
        : parte
            .replace(/(?<![.\p{L}])\p{L}+/gu, (p) => (INTACTAS.has(p) ? p : p[0].toLocaleUpperCase('pt-BR') + p.slice(1)))
            .replace(/\bE-Mail\b/g, 'E-mail'),
    )
    .join('');
}
