import { useEhORegra3 } from '@/autenticacao/sessao';
import { useConfiguracao } from '@/dados/consultas';
import { nomeDoBuffetParaMostrar } from '@/dominio/endereco-da-loja';

/**
 * O nome do buffet que as telas mostram (a capa, o rodapé, o topo, a comanda): o nome oficial (o do cadastro, que o
 * servidor manda na leitura da configuração), nunca o "Nome do buffet" do Pagamento, que é só o nome do PIX (decisão da
 * dona de 09/11/2026). A regra de quando falta está em `nomeDoBuffetParaMostrar`.
 */
export function useNomeDoBuffet(): string {
  const configuracao = useConfiguracao();
  const ehRegra3 = useEhORegra3();
  const pathname = globalThis.location?.pathname ?? '';
  return nomeDoBuffetParaMostrar(configuracao.data?.nomeOficial, pathname, ehRegra3);
}
