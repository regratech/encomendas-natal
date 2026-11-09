import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRepositorios } from '@/dados/contexto';

export type Configuracao = Awaited<ReturnType<ReturnType<typeof useRepositorios>['configuracao']['obter']>>;

/**
 * Grava uma parte da configuração; o resto é relido na hora de gravar e continua como está guardado (a outra parte
 * pode ter acabado de ser salva). A parte também pode ser feita do que está guardado (mudar um só campo de dentro dela).
 */
export function useSalvarConfiguracao(aoSalvar: () => void) {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (parte: Partial<Configuracao> | ((guardada: Configuracao) => Partial<Configuracao>)) => {
      const guardada = await configuracao.obter();
      return configuracao.salvar({ ...guardada, ...(typeof parte === 'function' ? parte(guardada) : parte) });
    },
    onSuccess: () => {
      aoSalvar();
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });
}
