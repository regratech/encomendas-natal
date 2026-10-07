export const CATEGORIAS = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export interface Produto {
  id: string; // slug do nome, ex.: 'torta-mousse-de-alho-poro'
  nome: string;
  categoria: Categoria;
  descricao?: string; // curta, para o cliente (vazia na semente)
  foto?: string; // URL/dataURL (vazia na semente)
  unidade: string; // 'G'
  porPax: number; // D — editável no ADM
  pesoUnitario: number; // F (g) — editável no ADM
  pesoReceita: number; // I (g)
  custo: number; // K (R$) — custo da planilha
  percentualVenda: number; // M — editável no ADM
  embalagemId: string;
  receitaId?: string; // id em receitas.json
  ativo?: boolean; // false = esgotado; ausente (produtos já guardados) = à venda
}

/** Produto à venda (não esgotado). Sem `ativo` guardado, está à venda. */
export const estaAVenda = (p: Pick<Produto, 'ativo'>) => p.ativo !== false;

/** O id de um produto novo: o mesmo slug que a semente usa (scripts/extrair-semente.mjs). */
export function slugDoNome(nome: string): string {
  return nome
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface Embalagem {
  id: string;
  nome: string;
  custo: number; // R$ por unidade
  unidade?: string; // dado antigo; não aparece mais nem se edita
  descricao?: string;
  tamanho?: string; // texto livre, ex.: '25 cm', '20 x 20 x 8 cm'
  imagem?: string; // dataURL; no armazenamento local fica em chave própria
}
export const TIPOS_DA_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];
export const TAMANHO_MAXIMO_DA_IMAGEM = 1024 * 1024;

export interface BlocoDaReceita {
  nome: string;
  meta: Record<string, string>;
  ingredientes: [string, number | null, string, number, number, number, number][]; // nome, qtd líquida (null = em branco na planilha), un., FC, qtd bruta, preço/kg, custo
  ligacoes: (number | null)[]; // por ingrediente: índice do preparo (bloco) da mesma receita que esta linha usa, ou null
  custoDigitado?: boolean[]; // por ingrediente: true quando o custo da linha foi digitado na planilha (não é conta); fica fixo
  total: number;
  resumo: (string | number)[][];
  passos: string[];
  observacoes: string[];
}
export interface Receita {
  id: string;
  titulo: string;
  categoria: string;
  blocos: BlocoDaReceita[];
}
