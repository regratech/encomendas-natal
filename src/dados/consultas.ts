import { useQuery } from '@tanstack/react-query';
import { useRepositorios } from './contexto';

/** Listas lidas pelas telas; o ADM invalida estas chaves ao salvar. */
export function useProdutos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['produtos'], queryFn: () => r.produtos.listar() });
}

export function useEmbalagens() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['embalagens'], queryFn: () => r.embalagens.listar() });
}
