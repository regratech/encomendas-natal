import { nomeDaEtapaNaRetirada, type SituacaoDaEntrega, type SituacaoDoPagamento } from '@/dominio/pedidos';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';

type Tom = 'neutro' | 'destaque' | 'ok' | 'preparacao';

const CLASSES: Record<Tom, { pilula: string; ponto: string }> = {
  neutro: { pilula: 'bg-muted text-muted-foreground', ponto: 'bg-muted-foreground' },
  destaque: { pilula: 'bg-accent text-accent-foreground', ponto: 'bg-accent-foreground' },
  ok: { pilula: 'bg-success-suave text-success', ponto: 'bg-success' },
  preparacao: { pilula: 'bg-foreground/10 text-foreground', ponto: 'bg-foreground' },
};

const TOM_DA_ENTREGA: Record<SituacaoDaEntrega, Tom> = {
  'A preparar': 'neutro',
  'Em preparação': 'preparacao',
  Pronto: 'destaque',
  'Em transporte': 'destaque',
  Entregue: 'ok',
};

const TOM_DO_PAGAMENTO: Record<SituacaoDoPagamento, Tom> = {
  'Aguardando pagamento': 'neutro',
  'Comprovante enviado': 'destaque',
  'Em análise': 'destaque',
  Confirmado: 'ok',
};

/**
 * O nome da etapa da entrega na tela. Na retirada, "Em transporte" aparece como "Pronto para retirada" (16/10/2026);
 * as outras etapas, como sempre (com as iniciais maiúsculas).
 */
export const textoDaSituacaoDaEntrega = (situacao: SituacaoDaEntrega, retirada = false): string => nomeDaEtapaNaRetirada(situacao, retirada) ?? emTitulo(situacao);

/**
 * Pílula com ponto colorido para a situação da entrega ou do pagamento, sempre numa linha. `compacto`: menor, para o
 * Kanban. `rotulo`: o texto mostrado no lugar da situação (o cliente lê o pagamento com outras palavras). A situação
 * guardada não muda ("A preparar"); na tela ela aparece com as iniciais maiúsculas ("A Preparar"). `retirada`: o pedido é
 * retirado no buffet (a etapa "Em transporte" aparece como "Pronto para retirada").
 */
export function SeloDeSituacao(props: { situacao: SituacaoDaEntrega | SituacaoDoPagamento; tipo: 'entrega' | 'pagamento'; compacto?: boolean; rotulo?: string; retirada?: boolean }) {
  const { situacao, tipo, compacto, rotulo, retirada } = props;
  const tons: Record<string, Tom> = tipo === 'entrega' ? TOM_DA_ENTREGA : TOM_DO_PAGAMENTO;
  const c = CLASSES[tons[situacao] ?? 'neutro'];
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full font-semibold',
        compacto ? 'gap-1 px-2 py-0.5 text-[11px]' : 'gap-1.5 px-2.5 py-0.5 text-[12px]',
        c.pilula,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', c.ponto)} aria-hidden />
      {rotulo ?? (tipo === 'entrega' ? textoDaSituacaoDaEntrega(situacao as SituacaoDaEntrega, retirada) : emTitulo(situacao))}
    </span>
  );
}
