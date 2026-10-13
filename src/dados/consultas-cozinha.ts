import { useQuery, type QueryClient } from '@tanstack/react-query';
import { invalidarEstoque } from './consultas-estoque';
import { useRepositorios } from './contexto';

/** As tarefas de produção, prontas para as telas (sem cliente, preço nem custo). Produção e Cozinha leem a mesma chave. */
export function useTarefas() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['tarefas'], queryFn: () => r.tarefas.listar() });
}

/** A equipe da cozinha. */
export function useEquipeDaCozinha() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['equipe-da-cozinha'], queryFn: () => r.equipeDaCozinha.listar() });
}

/**
 * Depois de qualquer mudança numa tarefa ou na equipe: refaz as tarefas, a equipe e o estoque (iniciar, concluir e
 * cancelar lançam movimentações, que mudam saldos e alertas da lista de compras).
 */
export function invalidarTarefas(consultas: QueryClient) {
  return Promise.all([...['tarefas', 'equipe-da-cozinha'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })), invalidarEstoque(consultas)]);
}
