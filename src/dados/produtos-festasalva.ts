/**
 * "Produtos Festa salva" (pedido da dona de 05/11/2026): o que a janela do botão pede ao servidor
 * (`/api/produtos-festasalva*`, só o administrador de outro buffet, conferido lá). O buffet é sempre o do endereço.
 */
import { enderecoDaApi } from './base-da-api';
import { pedir } from './plataforma';
import type { Buscar } from './remotos';

/** Um produto do Regra 3 na janela. */
export interface ProdutoFestasalva {
  id: string;
  nome: string;
  categoria: string;
  /** O buffet já tem este produto (trazido do Regra 3): "Já no seu cardápio". */
  noCardapio: boolean;
  /** O preço de venda na vitrine do Regra 3 (`null`: sem preço; ausente nas respostas antigas). */
  preco?: number | null;
}

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

export function criarProdutosFestasalva(buscar: Buscar = buscarPadrao) {
  const base = () => enderecoDaApi('/produtos-festasalva');
  return {
    async listar(): Promise<ProdutoFestasalva[]> {
      return ((await pedir(buscar, base())).produtos as ProdutoFestasalva[]) ?? [];
    },
    async importar(ids: string[]): Promise<void> {
      await pedir(buscar, `${base()}/importar`, { ids });
    },
    /** Devolve os ids (no Regra 3) dos que ficaram por ter encomenda em aberto. */
    async excluir(ids: string[]): Promise<{ mantidos: string[] }> {
      const r = await pedir(buscar, `${base()}/excluir`, { ids });
      const excluidos = (r.excluidos ?? {}) as { mantidos?: unknown };
      return { mantidos: Array.isArray(excluidos.mantidos) ? (excluidos.mantidos as string[]) : [] };
    },
  };
}
