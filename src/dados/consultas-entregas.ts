import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NovaAtribuicao } from '@/dominio/atribuicao';
import { useRepositorios } from './contexto';

/** Os usuários: as contas de acesso da equipe (Usuários E Acessos invalida esta chave ao salvar). */
export function useUsuarios() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['usuarios'], queryFn: () => r.usuarios.listar() });
}

/** Os entregadores do cadastro (Entregas › Entregadores), com as contas de entregador de antes dele. */
export function useEntregadores() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['entregadores'], queryFn: () => r.entregadores.listar() });
}

/** O contato do responsável pelo buffet (Configurações); `null` = não configurado. */
export function useContatoDoBuffet() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['contato-do-buffet'], queryFn: () => r.contatoDoBuffet.obter() });
}

/** Guarda quem leva a entrega de um pedido e avisa as telas que mostram pedidos. */
export function useAtribuirEntrega() {
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: ({ id, atribuicao }: { id: string; atribuicao: NovaAtribuicao }) => pedidos.atribuirEntrega(id, atribuicao),
    onSuccess: (_nada, { id }) => {
      void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
      void consultas.invalidateQueries({ queryKey: ['pedido', id] });
      void consultas.invalidateQueries({ queryKey: ['entregador'] });
    },
  });
}
