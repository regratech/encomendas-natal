import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { AlvoDoEstoque } from '@/dominio/estoque';
import type { Cadastro } from '@/dominio/fichas';
import { useReceitas } from './consultas';
import { useRepositorios } from './contexto';

/** O cadastro de insumos, com o saldo de cada um. As telas invalidam a chave ao gravar (`invalidarEstoque`). */
export function useInsumos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['insumos'], queryFn: () => r.insumos.listar() });
}

/** Os preparos prontos, com o saldo e o custo em uso de cada um. */
export function usePreparos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['preparos'], queryFn: () => r.preparos.listar() });
}

/** As movimentações do estoque, a mais nova primeiro: todas, ou só as de um insumo ou preparo. */
export function useMovimentacoes(filtro?: { alvo: AlvoDoEstoque; alvoId: string }, ligada = true) {
  const r = useRepositorios();
  return useQuery({
    queryKey: ['movimentacoes', filtro?.alvo ?? 'tudo', filtro?.alvoId ?? 'tudo'],
    queryFn: () => r.estoque.movimentacoes(filtro),
    enabled: ligada,
  });
}

/** Insumos, preparos prontos e receitas juntos: o que as contas das receitas novas pedem (`calcularFicha`). */
export function useCadastro(): { cadastro: Cadastro | undefined; carregando: boolean; erro: boolean } {
  const insumos = useInsumos();
  const preparos = usePreparos();
  const receitas = useReceitas();
  const cadastro = insumos.data && preparos.data && receitas.data ? { insumos: insumos.data, preparos: preparos.data, receitas: receitas.data } : undefined;
  return { cadastro, carregando: insumos.isLoading || preparos.isLoading || receitas.isLoading, erro: insumos.isError || preparos.isError || receitas.isError };
}

/**
 * Depois de gravar um insumo, um preparo, uma receita, uma movimentação, uma importação ou uma entrada de compra: refaz
 * o estoque e tudo o que sai dele (o preço de um insumo muda o custo das receitas e dos produtos; o saldo muda os alertas
 * da lista de compras). Um ponto só, para nenhuma tela ficar com número velho.
 */
export function invalidarEstoque(consultas: QueryClient) {
  return Promise.all(
    ['insumos', 'preparos', 'movimentacoes', 'lista-de-compras', 'precos', 'receitas', 'produtos'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })),
  );
}
