import { useEhORegra3 } from '@/autenticacao/sessao';
import { useConfiguracao } from '@/dados/consultas';
import { nomeDoBuffetParaMostrar } from '@/dominio/endereco-da-loja';

/** O nome do buffet que a capa e o rodapé da vitrine mostram (a regra está em `nomeDoBuffetParaMostrar`). */
export function useNomeDoBuffet(): string {
  const configuracao = useConfiguracao();
  const ehRegra3 = useEhORegra3();
  const pathname = globalThis.location?.pathname ?? '';
  return nomeDoBuffetParaMostrar(configuracao.data?.nomeDoBuffet, pathname, ehRegra3);
}
