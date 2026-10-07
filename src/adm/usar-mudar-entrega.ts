import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';
import type { SituacaoDaEntrega } from '@/dominio/pedidos';
import { comVeiculo } from '@/dominio/veiculos';

/**
 * Troca a situação da entrega e/ou o veículo (`null` tira o veículo): relê o pedido guardado, muda só esses campos
 * e avisa as telas que mostram pedidos. Sem `situacao`, muda só o veículo.
 */
export function useMudarEntrega() {
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, situacao, veiculoId }: { id: string; situacao?: SituacaoDaEntrega; veiculoId?: string | null }) => {
      const atual = await pedidos.obter(id);
      if (!atual) throw new Error('Pedido não encontrado.');
      const novo = comVeiculo(situacao ? { ...atual, situacaoDaEntrega: situacao } : atual, veiculoId);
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
