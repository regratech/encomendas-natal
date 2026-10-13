import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import { comDisponibilidade, type Produto } from '@/dominio/produtos';
import { emTitulo } from '@/lib/titulo';

/** A mensagem de quando o produto não foi gravado: a da regra (limite de foto, preço…) ou a geral. */
export function mensagemDoErroAoSalvarProduto(erro: unknown): string {
  return erro instanceof ErroDeAcesso ? emTitulo(erro.message) : 'Não Foi Possível Salvar.';
}

/**
 * Grava só a mudança no produto: relê o produto guardado (não o calculado, para o custo da planilha não ser sobrescrito),
 * aplica o campo editado e invalida os produtos. Devolve o produto como ficou guardado (as fotos e o vídeo novos já com
 * o id definitivo). `salvo` fica ligado por 2 s depois de gravar.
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
    mutationFn: async (mudanca: Partial<Produto>): Promise<Produto | undefined> => {
      const guardado = (await produtos.listar()).find((x) => x.id === id);
      if (!guardado) return undefined;
      const novo = { ...guardado, ...mudanca };
      await produtos.salvar(mudanca.disponibilidade ? comDisponibilidade(novo, mudanca.disponibilidade) : novo);
      return (await produtos.listar()).find((x) => x.id === id);
    },
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });

  return { salvar, salvo };
}
