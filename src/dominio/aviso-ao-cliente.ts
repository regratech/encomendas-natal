import { linkDoWhatsApp } from './pagamentos';

/** Endereço da página em que o cliente acompanha o pedido. */
export function linkDeAcompanhar(origem: string, pedidoId: string): string {
  return `${origem}/acompanhar/${pedidoId}`;
}

/**
 * Link do wa.me que abre a conversa com o WhatsApp do cliente, sem mensagem pronta; `null` se o número não servir.
 */
export function linkDeContatoComCliente(whatsapp: string): string | null {
  return linkDoWhatsApp(whatsapp, '')?.replace(/\?text=$/, '') ?? null;
}
