import { cn } from '@/lib/utils';

/**
 * A marca do pedido de teste (12/11/2026), igual em todas as telas que mostram pedidos (ADM, cozinha e entregador): o
 * pedido feito pela administradora da plataforma na vitrine do Regra 3, sem cliente de verdade.
 */
export function SeloDeTeste({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-warning/15 px-2.5 py-0.5 text-[12px] font-semibold text-foreground', className)}>Teste</span>;
}
