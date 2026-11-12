/**
 * O pedido de teste (12/11/2026): a administradora da plataforma, entrada no ADM do Regra 3, fecha a compra na vitrine
 * do Regra 3 sem conta de cliente. O "cliente de teste" começa com os dados dela (o nome e o WhatsApp podem mudar; o
 * e-mail é sempre o dela: o servidor põe o da sessão, e os avisos ao cliente vão para ela). Quem confere é o servidor
 * (`pedidos.criarDeTeste`); a tela só sabe pelo que ele disse em `/api/sessao`.
 */
import { useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import type { ClienteDeTeste } from '@/autenticacao/acesso';
import type { Conta } from '@/dados/repositorios';

/** A compra de teste vale nesta tela: sem conta de cliente e com a administradora da plataforma no Regra 3. */
export function useCompraDeTeste(): ClienteDeTeste | null {
  const { conta } = useSessaoCliente();
  const { clienteDeTeste } = useSessaoAdm();
  return conta ? null : clienteDeTeste;
}

/** A conta de mentira do Finalizar (nunca gravada: o servidor usa a conta de teste dela). */
export const contaDeTeste = (c: ClienteDeTeste): Conta => ({
  id: 'teste',
  nome: c.nome,
  sobrenome: '',
  email: c.email,
  resumoDaSenha: '',
  dados: { nomeCompleto: c.nome, email: c.email, whatsapp: '' },
});
