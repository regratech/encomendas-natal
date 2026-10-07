import { linkDoWhatsApp, mensagemOutraForma } from '@/dominio/pagamentos';

/**
 * Linha discreta, logo abaixo do PIX: "Precisa de outra forma de pagamento? Fale conosco" (conversa pronta no WhatsApp da loja).
 * Sem WhatsApp configurado, só "Entre em contato conosco." no passo do PIX (`noPix`); fora dele, sem link, não mostra nada.
 */
export function OutraForma({ numeroPedido, total, whatsapp, noPix }: { numeroPedido?: string; total: number; whatsapp: string; noPix?: boolean }) {
  const link = linkDoWhatsApp(whatsapp, mensagemOutraForma(numeroPedido ?? '', total));
  if (!link && !noPix) return null;
  return (
    <p className="text-[13px] text-muted-foreground">
      Precisa de outra forma de pagamento?{' '}
      {link ? (
        <a href={link} target="_blank" rel="noopener" className="font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Fale conosco
        </a>
      ) : (
        'Entre em contato conosco.'
      )}
    </p>
  );
}
