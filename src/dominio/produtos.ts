import type { Unidade } from './insumos';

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

export interface Embalagem {
  id: string;
  nome: string;
  custo: number; // R$ por unidade
  unidade?: string; // dado antigo; não aparece mais nem se edita
  descricao?: string;
  tamanho?: string; // texto livre, ex.: '25 cm', '20 x 20 x 8 cm'
  imagem?: string; // dataURL; no armazenamento local fica em chave própria
  fornecedorId?: string; // id em `fornecedores`; embalagens antigas não têm
}
/** De quem a dona compra (hoje, só as embalagens): guardado uma vez e referenciado pelo id. */
export interface Fornecedor {
  id: string;
  nome: string;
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
/** Um ingrediente de uma receita nova: um insumo ou um preparo pronto, com a quantidade e a unidade usadas. */
export interface ComponenteDaReceita {
  tipo: 'insumo' | 'preparo';
  /** Id do insumo ou do preparo pronto. */
  id: string;
  quantidade: number;
  unidade: Unidade;
  descricao?: string;
}
export interface Rendimento {
  quantidade: number;
  unidade: Unidade;
}
export interface Receita {
  id: string;
  titulo: string;
  categoria: string;
  /** Preparos no formato da planilha. As receitas novas (com `componentes`) guardam a lista vazia. */
  blocos: BlocoDaReceita[];
  /**
   * Receitas novas, criadas pela dona (13/10/2026): os insumos e preparos prontos escolhidos, a descrição e o
   * rendimento. O custo sai dos insumos (`calcularFicha`). As receitas da planilha não têm estes campos.
   */
  descricao?: string;
  componentes?: ComponenteDaReceita[];
  rendimento?: Rendimento;
}
