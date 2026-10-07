import { linkDoWhatsApp } from './pagamentos';
import { numeroDoPedido, type Pedido } from './pedidos';

type PedidoDoAviso = Pick<Pedido, 'id' | 'numero' | 'situacaoDaEntrega' | 'dados'>;

/** Endereço da página em que o cliente acompanha o pedido. */
export function linkDeAcompanhar(origem: string, pedidoId: string): string {
  return `${origem}/acompanhar/${pedidoId}`;
}

/** "Olá, Ana! Sua encomenda #0001 está em transporte." e, com o link, " Acompanhe: <link>". */
export function mensagemDaSituacao(p: Omit<PedidoDoAviso, 'id'>, linkAcompanhar?: string): string {
  const primeiroNome = p.dados.nomeCompleto.trim().split(/\s+/)[0] ?? '';
  const texto = `Olá, ${primeiroNome}! Sua encomenda ${numeroDoPedido(p.numero)} está ${p.situacaoDaEntrega.toLowerCase()}.`;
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
