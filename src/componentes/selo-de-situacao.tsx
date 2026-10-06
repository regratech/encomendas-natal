import type { SituacaoDoPagamento, SituacaoDoPedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

type Tom = 'neutro' | 'destaque' | 'ok' | 'preparacao';

const CLASSES: Record<Tom, { pilula: string; ponto: string }> = {
  neutro: { pilula: 'bg-muted text-muted-foreground', ponto: 'bg-muted-foreground' },
  destaque: { pilula: 'bg-accent text-accent-foreground', ponto: 'bg-accent-foreground' },
  ok: { pilula: 'bg-success-suave text-success', ponto: 'bg-success' },
  preparacao: { pilula: 'bg-foreground/10 text-foreground', ponto: 'bg-foreground' },
};

const TOM_DO_PEDIDO: Record<SituacaoDoPedido, Tom> = {
  Novo: 'neutro',
  'Aguardando pagamento': 'neutro',
  'Pagamento em análise': 'destaque',
  'Pagamento confirmado': 'ok',
  'Em preparação': 'preparacao',
  Pronto: 'ok',
  Finalizado: 'ok',
};

const TOM_DO_PAGAMENTO: Record<SituacaoDoPagamento, Tom> = {
  'Aguardando pagamento': 'neutro',
  'Comprovante enviado': 'destaque',
  'Em análise': 'destaque',
  Confirmado: 'ok',
};

/** Pílula com ponto colorido para a situação do pedido ou do pagamento. */
export function SeloDeSituacao(props: { situacao: SituacaoDoPedido | SituacaoDoPagamento; tipo: 'pedido' | 'pagamento' }) {
  const { situacao, tipo } = props;
  const tons: Record<string, Tom> = tipo === 'pedido' ? TOM_DO_PEDIDO : TOM_DO_PAGAMENTO;
  const c = CLASSES[tons[situacao] ?? 'neutro'];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold', c.pilula)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', c.ponto)} aria-hidden />
      {situacao}
    </span>
  );
}
