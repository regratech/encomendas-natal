import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { Cadastro } from '@/dominio/fichas';
import { useReceitas } from './consultas';
import { useRepositorios } from './contexto';

/** O cadastro de insumos (com o saldo em estoque de cada um). */
export function useInsumos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['insumos'], queryFn: () => r.insumos.listar() });
}

/** Os preparos prontos, com o custo em uso. */
export function usePreparos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['preparos'], queryFn: () => r.preparos.listar() });
}

/** Insumos, preparos prontos e receitas juntos: o que as contas das receitas novas pedem (`calcularFicha`). */
export function useCadastro(): { cadastro: Cadastro | undefined; carregando: boolean; erro: boolean } {
  const insumos = useInsumos();
  const preparos = usePreparos();
  const receitas = useReceitas();
  const cadastro = insumos.data && preparos.data && receitas.data ? { insumos: insumos.data, preparos: preparos.data, receitas: receitas.data } : undefined;
  return { cadastro, carregando: insumos.isLoading || preparos.isLoading || receitas.isLoading, erro: insumos.isError || preparos.isError || receitas.isError };
}

/** Depois de mexer no estoque ou no preço de um insumo: refaz insumos, preparos prontos e movimentações. */
export function invalidarEstoque(consultas: QueryClient) {
  return Promise.all(['insumos', 'preparos', 'movimentacoes'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })));
}
