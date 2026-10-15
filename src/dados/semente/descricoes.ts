import type { Produto } from '@/dominio/produtos';

/**
 * As descrições curtas dos 14 produtos da planilha (rodada visual de 14/10), para a loja. Cada uma diz só o que está
 * nos dados: o nome do produto (com o tamanho, quando o nome traz) e as preparações e ingredientes da ficha da receita
 * dele em `receitas.json`. Nada de "artesanal", "o melhor", alergênicos, origem ou quantas pessoas serve.
 *
 * São conteúdo (frases), não rótulos: ficam em letra de frase, sem a Primeira Letra de Cada Palavra em Maiúscula.
 * Entram uma vez só (`comDescricoesDaSemente` e a marca no repositório) e só onde a descrição está vazia: o que a dona
 * escreveu nunca é trocado, e uma descrição que ela apagar depois não volta.
 */
export const DESCRICOES_DA_SEMENTE: Readonly<Record<string, string>> = {
  'torta-mousse-de-alho-poro': 'Massa brisée com mousse de alho-poró, ricota e cream cheese, finalizada com brunoise de legumes e tuile de gergelim.',
  'torta-de-frango-20cm': 'Torta de 20 cm de massa podre, recheada com frango desfiado, requeijão cremoso, tomate e azeitona verde.',
  'torta-de-camarao-20cm': 'Torta de 20 cm de massa podre, recheada com camarão, tomate, creme de leite e catupiry.',
  'torta-brandade-de-bacalhau-25cm': 'Torta de 25 cm de massa podre, recheada com brandade de bacalhau: lascas de bacalhau, batata, parmesão e azeite.',
  'galette-de-aboboras-25-cm': 'Galette de 25 cm de massa brisée, com três tipos de abóbora, cebola roxa, ervas frescas e sementes de abóbora e girassol.',
  'couscous-marroquino-com-frutas-secas': 'Couscous marroquino com legumes salteados, uva-passa, damasco e tâmaras, temperado com azeite e salsinha.',
  'guirlanda-de-ricota-com-figo-mel-e-amendoas-torradas': 'Guirlanda de ricota e cream cheese, finalizada com figo fresco, mel e alecrim.',
  'beef-wellington': 'Filé mignon selado com mostarda dijon, envolto em panqueca, duxelles de cogumelos e parma, dentro de massa folhada.',
  'brie-folhado-com-mel-e-castanhas': 'Queijo brie envolto em massa filo, finalizado com mel, castanha-do-pará, castanha de caju, amêndoas laminadas e nozes.',
  'torta-de-limao-com-merengue-tostado-20cm': 'Torta de 20 cm com base doce, creme de limão e merengue tostado.',
  'torta-de-maca-quadriculada-20cm': 'Torta quadriculada de 20 cm, de massa sablé com recheio de maçã e canela.',
  'torta-de-frutas-vermelhas-quadriculada-25cm': 'Torta quadriculada de 25 cm, de massa sablé com recheio de morango e mirtilo.',
  'macaron-de-champagne-e-morangos': 'Bolo de base macaron, com ganache de champagne e chocolate branco, geleia de morango e frutas vermelhas.',
  'cheesecake-de-frutas-vermelhas': 'Cheesecake assada sobre massa doce, com geleia de morango, morango, mirtilo, amora e framboesa.',
};

/** Os produtos com a descrição da semente onde a deles está vazia (o que já tem texto fica como está). */
export function comDescricoesDaSemente(lista: Produto[]): Produto[] {
  return lista.map((p) => (!p.descricao?.trim() && DESCRICOES_DA_SEMENTE[p.id] ? { ...p, descricao: DESCRICOES_DA_SEMENTE[p.id] } : p));
}
