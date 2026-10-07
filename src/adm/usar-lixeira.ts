import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';
import type { Pedido } from '@/dominio/pedidos';

/** Excluir (vai para a lixeira), restaurar e apagar de vez um pedido; depois, avisa as telas que mostram pedidos. */
export function useLixeira() {
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const avisar = (_: void, p: Pedido) => {
    void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
    void consultas.invalidateQueries({ queryKey: ['pedido', p.id] });
    void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', p.contaId] });
  };
  const excluir = useMutation({ mutationFn: (p: Pedido) => pedidos.excluir(p.id), onSuccess: avisar });
  const restaurar = useMutation({ mutationFn: (p: Pedido) => pedidos.restaurar(p.id), onSuccess: avisar });
  const apagar = useMutation({ mutationFn: (p: Pedido) => pedidos.apagar(p.id), onSuccess: avisar });
  return { excluir, restaurar, apagar };
}
