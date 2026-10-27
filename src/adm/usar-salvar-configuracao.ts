import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';

export type Configuracao = Awaited<ReturnType<ReturnType<typeof useRepositorios>['configuracao']['obter']>>;

/**
 * Grava uma parte da configuração; o resto é relido na hora de gravar e continua como está guardado (a outra parte
 * pode ter acabado de ser salva).
 */
export function useSalvarConfiguracao(aoSalvar: () => void) {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (parte: Partial<Configuracao>) => configuracao.salvar({ ...(await configuracao.obter()), ...parte }),
    onSuccess: () => {
      aoSalvar();
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });
}
