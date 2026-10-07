import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useRepositorios } from '@/dados/contexto';
import type { Produto } from '@/dominio/produtos';

/**
 * Grava só a mudança no produto: relê o produto guardado (não o calculado, para o custo da planilha não ser sobrescrito),
 * aplica o campo editado e invalida os produtos. `salvo` fica ligado por 2 s depois de gravar.
 */
export function useSalvarProduto(id: string) {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (!salvo) return;
    const t = setTimeout(() => setSalvo(false), 2000);
    return () => clearTimeout(t);
  }, [salvo]);

  const salvar = useMutation({
    mutationFn: async (mudanca: Partial<Produto>) => {
      const guardado = (await produtos.listar()).find((x) => x.id === id);
      if (guardado) await produtos.salvar({ ...guardado, ...mudanca });
    },
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });

  return { salvar, salvo };
}
