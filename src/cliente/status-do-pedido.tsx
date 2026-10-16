import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/componentes/ui/button';
import { formatarDataCurta } from '@/dominio/agenda';
import { textoDaSituacaoDaEntrega } from '@/componentes/selo-de-situacao';
import { ehRetirada, type Pedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

/**
 * Status do pedido para o cliente, só com as situações que já existem: "✓ Pedido entregue" (verde, com a data de
 * entrega quando o pedido guarda uma) ou "Em andamento" (âmbar) com a situação atual da entrega (na retirada, "Em
 * transporte" aparece como "Pronto para retirada").
 */
export function StatusDoPedido({ pedido, className }: { pedido: Pick<Pedido, 'situacaoDaEntrega' | 'entrega' | 'cancelamento'>; className?: string }) {
  // cancelado vale antes de tudo: a situação da entrega fica guardada, mas o cliente lê só "Pedido Cancelado"
  if (pedido.cancelamento) {
    return (
      <p data-status="cancelado" className={cn('inline-flex flex-wrap items-center gap-x-1.5 rounded-full bg-destructive/10 px-3 py-1 text-[13px] font-semibold text-destructive', className)}>
        Pedido Cancelado
      </p>
    );
  }
  if (pedido.situacaoDaEntrega === 'Entregue') {
    const data = pedido.entrega?.data;
    return (
      <p data-status="entregue" className={cn('inline-flex flex-wrap items-center gap-x-1.5 rounded-full bg-success-suave px-3 py-1 text-[13px] font-semibold text-success', className)}>
        <span>✓ Pedido Entregue</span>
        {data && (
          <>
            <span aria-hidden>·</span>
            <span className="numeros font-medium">{formatarDataCurta(data)}</span>
          </>
        )}
      </p>
    );
  }
  return (
    <p data-status="em-andamento" className={cn('inline-flex flex-wrap items-center gap-x-1.5 rounded-full bg-warning/10 px-3 py-1 text-[13px] font-semibold text-warning', className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />
      <span>Em Andamento</span>
      <span aria-hidden>·</span>
      <span className="font-medium">{textoDaSituacaoDaEntrega(pedido.situacaoDaEntrega, ehRetirada(pedido))}</span>
    </p>
  );
}

/** "Acompanhar encomenda": abre a página de acompanhamento do pedido (`/acompanhar/:id`). */
export function BotaoAcompanhar({ id, className }: { id: string; className?: string }) {
  return (
    <Link to={`/acompanhar/${id}`} className={cn(buttonVariants({ variant: 'outline' }), className)}>
      <MapPin aria-hidden />
      Acompanhar Encomenda
    </Link>
  );
}
