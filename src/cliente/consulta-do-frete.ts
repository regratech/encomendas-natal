import { useQuery } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';
import type { Repositorios } from '@/dados/repositorios';
import type { Endereco } from '@/dominio/contas';
import { chaveDoEnderecoDoFrete, type FreteDoPedido } from '@/dominio/frete';

/**
 * A pergunta do frete de um endereço, igual no Finalizar e na sacola (a mesma chave: a resposta guardada vale nas duas
 * telas por 5 minutos). Sem resposta (o mapa fora do ar), vira "A Combinar" e a encomenda segue.
 */
export const perguntaDoFrete = (repositorioDoFrete: Repositorios['frete'], e: Endereco) => ({
  queryKey: ['frete', chaveDoEnderecoDoFrete(e)],
  queryFn: async (): Promise<FreteDoPedido> => {
    try {
      return await repositorioDoFrete.calcular(e);
    } catch {
      return { situacao: 'a-combinar', motivo: 'falha', calculadoEm: new Date().toISOString() };
    }
  },
  staleTime: 5 * 60 * 1000,
});

/** "Calcular Frete por Distância" (desligado de fábrica, 16/10/2026): desligado, nada vai ao mapa e o frete é a combinar. */
export function useFreteLigado(): boolean {
  const { frete } = useRepositorios();
  const ligado = useQuery({ queryKey: ['frete-ligado'], queryFn: () => frete.ligado().catch(() => false), staleTime: 60_000 });
  return ligado.data === true;
}
