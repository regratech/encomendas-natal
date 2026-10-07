import { useQuery, type QueryClient } from '@tanstack/react-query';
import { custoDoProduto, origemDoCusto, type OrigemDoCusto } from '@/dominio/custos';
import type { Produto } from '@/dominio/produtos';
import { useRepositorios } from './contexto';

export type ProdutoComCusto = Produto & { origemDoCusto: OrigemDoCusto };

/**
 * Produtos com o custo em uso: o da planilha até um ingrediente usado pela receita ter preço editado; daí, o da receita.
 * O ADM invalida a chave ao salvar.
 */
export function useProdutos() {
  const r = useRepositorios();
  return useQuery({
    queryKey: ['produtos'],
    queryFn: async (): Promise<ProdutoComCusto[]> => {
      const [produtos, receitas, precos] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter()]);
      return produtos.map((p) => {
        const receita = receitas.find((x) => x.id === p.receitaId);
        return { ...p, custo: custoDoProduto(p, receita, precos), origemDoCusto: origemDoCusto(p, receita, precos) };
      });
    },
  });
}

/** Preços de ingredientes editados (nome normalizado → preço/kg). */
export function usePrecos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['precos'], queryFn: () => r.precos.obter() });
}

export function useEmbalagens() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['embalagens'], queryFn: () => r.embalagens.listar() });
}

/** Chave PIX, WhatsApp e endereço de retirada da loja; o ADM invalida esta chave ao salvar. */
export function useConfiguracao() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['configuracao'], queryFn: () => r.configuracao.obter() });
}

/** As receitas (da planilha, com as edições guardadas). */
export function useReceitas() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['receitas'], queryFn: () => r.receitas.listar() });
}

/** Depois de mudar um preço de ingrediente ou uma receita: refaz receitas, preços e o custo dos produtos (a loja do cliente também). */
export function invalidarCustos(consultas: QueryClient) {
  for (const chave of ['precos', 'receitas', 'produtos']) void consultas.invalidateQueries({ queryKey: [chave] });
}

/** Os veículos com motorista (cadastro em Entregas → Veículos), que invalida a chave ao salvar ou remover. */
export function useVeiculos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['veiculos'], queryFn: () => r.veiculos.listar() });
}

/** A lista de compras e as faltas marcadas em cada produção; Produção e Lista de compras invalidam as duas juntas. */
export function useListaDeCompras() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['lista-de-compras'], queryFn: () => r.compras.listar() });
}
export function useFaltasDaProducao() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['producao-faltas'], queryFn: () => r.compras.faltas() });
}
export function invalidarCompras(consultas: QueryClient) {
  return Promise.all(['lista-de-compras', 'producao-faltas'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })));
}
