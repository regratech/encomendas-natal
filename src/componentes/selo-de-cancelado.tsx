import { cn } from '@/lib/utils';

/** A marca do pedido cancelado, igual em todas as telas que mostram pedidos (ADM e cliente). */
export function SeloDeCancelado({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-[12px] font-semibold text-destructive', className)}>Cancelado</span>;
}
