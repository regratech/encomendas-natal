import { useQuery, type QueryClient } from '@tanstack/react-query';
import { invalidarEstoque } from './consultas-estoque';
import { useRepositorios } from './contexto';

/** As tarefas de produção, prontas para as telas (sem cliente, preço nem custo). Produção e Cozinha leem a mesma chave. */
export function useTarefas() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['tarefas'], queryFn: () => r.tarefas.listar() });
}

/**
 * As comandas da cozinha (os pedidos inteiros, sem valores). Com `atualizar`, relê sozinha de tempos em tempos: na
 * tela própria da cozinha, o pedido novo aparece sem ninguém recarregar.
 */
export function useComandas(atualizar = false) {
  const r = useRepositorios();
  return useQuery({ queryKey: ['comandas'], queryFn: () => r.tarefas.comandas(), ...(atualizar ? { refetchInterval: 30_000 } : {}) });
}

/** A equipe da cozinha. */
export function useEquipeDaCozinha() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['equipe-da-cozinha'], queryFn: () => r.equipeDaCozinha.listar() });
}

/**
 * Depois de qualquer mudança numa tarefa ou na equipe: refaz as tarefas, as comandas, a equipe e o estoque (iniciar,
 * concluir e cancelar lançam movimentações, que mudam saldos e alertas da lista de compras) e os pedidos (a cozinha
 * leva o pedido a "Pronto").
 */
export function invalidarTarefas(consultas: QueryClient) {
  return Promise.all([
    ...['tarefas', 'comandas', 'equipe-da-cozinha', 'pedidos-adm'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })),
    invalidarEstoque(consultas),
  ]);
}
