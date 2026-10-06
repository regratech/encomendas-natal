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

/** Chave PIX e WhatsApp da loja; o ADM invalida esta chave ao salvar. */
export function useConfiguracao() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['configuracao'], queryFn: () => r.configuracao.obter() });
}

/** As receitas da planilha (só leitura). */
export function useReceitas() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['receitas'], queryFn: () => r.receitas.listar() });
}
