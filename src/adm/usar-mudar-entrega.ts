import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';
import type { SituacaoDaEntrega } from '@/dominio/pedidos';

/** Troca só a situação da entrega: relê o pedido guardado, muda esse campo e avisa as telas que mostram pedidos. */
export function useMudarEntrega() {
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, situacao }: { id: string; situacao: SituacaoDaEntrega }) => {
      const atual = await pedidos.obter(id);
      if (!atual) throw new Error('Pedido não encontrado.');
      const novo = { ...atual, situacaoDaEntrega: situacao };
      await pedidos.salvar(novo);
      return novo;
    },
    onSuccess: (novo) => {
      void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
      void consultas.invalidateQueries({ queryKey: ['pedido', novo.id] });
      void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
    },
  });
}
