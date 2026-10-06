import { MessageCircle } from 'lucide-react';
import { Button } from '@/componentes/ui/button';
import { linkDoWhatsApp, mensagemOutraForma } from '@/dominio/pagamentos';

/** Conversa no WhatsApp da loja para pagar de outro jeito; some quando o WhatsApp não está configurado. */
export function OutraForma({ numeroPedido, total, whatsapp }: { numeroPedido?: string; total: number; whatsapp: string }) {
  const link = linkDoWhatsApp(whatsapp, mensagemOutraForma(numeroPedido ?? '', total));
  if (!link) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3">
      <p className="text-sm text-muted-foreground">Precisa de outra forma de pagamento?</p>
      <Button asChild variant="outline">
        <a href={link} target="_blank" rel="noopener">
          <MessageCircle aria-hidden />
          Falar pelo WhatsApp
        </a>
      </Button>
    </div>
  );
}
