import { useQuery, type QueryClient } from '@tanstack/react-query';
import { custoDoProduto } from '@/dominio/custos';
import { useRepositorios } from './contexto';

/** Produtos com o custo calculado pela receita (sem receita, fica o custo da planilha). O ADM invalida a chave ao salvar. */
export function useProdutos() {
  const r = useRepositorios();
  return useQuery({
    queryKey: ['produtos'],
    queryFn: async () => {
      const [produtos, receitas, precos] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter()]);
      return produtos.map((p) => ({ ...p, custo: custoDoProduto(p, receitas.find((x) => x.id === p.receitaId), precos) }));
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

/** Chave PIX e WhatsApp da loja; o ADM invalida esta chave ao salvar. */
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
