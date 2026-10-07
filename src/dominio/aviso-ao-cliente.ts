import { linkDoWhatsApp } from './pagamentos';
import { numeroDoPedido, type Pedido, type SituacaoDaEntrega } from './pedidos';

type PedidoDoAviso = Pick<Pedido, 'id' | 'numero' | 'situacaoDaEntrega' | 'dados'>;

/** Endereço da página em que o cliente acompanha o pedido. */
export function linkDeAcompanhar(origem: string, pedidoId: string): string {
  return `${origem}/acompanhar/${pedidoId}`;
}

/** O que dizer da encomenda (feminino) em cada situação da entrega. */
const FRASE_DA_SITUACAO: Record<SituacaoDaEntrega, string> = {
  'A preparar': 'foi recebida e está na fila de preparo',
  'Em preparação': 'está sendo preparada',
  Pronto: 'está pronta',
  'Em transporte': 'saiu para entrega',
  Entregue: 'foi entregue',
};

/** "Olá, Ana! Sua encomenda #0001 saiu para entrega." e, com o link, " Acompanhe: <link>". */
export function mensagemDaSituacao(p: Omit<PedidoDoAviso, 'id'>, linkAcompanhar?: string): string {
  const primeiroNome = p.dados.nomeCompleto.trim().split(/\s+/)[0] ?? '';
  const texto = `Olá, ${primeiroNome}! Sua encomenda ${numeroDoPedido(p.numero)} ${FRASE_DA_SITUACAO[p.situacaoDaEntrega]}.`;
  return linkAcompanhar ? `${texto} Acompanhe: ${linkAcompanhar}` : texto;
}

/**
 * Link do wa.me para o WhatsApp do cliente com a mensagem da situação atual; `null` se o número não servir.
 * A dona toca e envia pelo próprio WhatsApp.
 */
// REGRA PENDENTE: envio automático pela API do WhatsApp Business (hoje a dona envia à mão pelo link).
export function linkDoAvisoAoCliente(p: PedidoDoAviso, origem: string): string | null {
  return linkDoWhatsApp(p.dados.whatsapp, mensagemDaSituacao(p, linkDeAcompanhar(origem, p.id)));
}
