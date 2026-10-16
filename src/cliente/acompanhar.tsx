import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao, textoDaSituacaoDaEntrega } from '@/componentes/selo-de-situacao';
import { Voltar } from '@/componentes/voltar';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { SITUACOES_DA_ENTREGA, ehRetirada, numeroDoPedido, rotuloDoPagamentoAoCliente, type SituacaoDaEntrega } from '@/dominio/pedidos';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { StatusDoPedido } from './status-do-pedido';

type Estado = 'feito' | 'etapa atual' | 'a seguir';
const NOME_DO_ESTADO: Record<Estado, string> = { feito: 'Feito', 'etapa atual': 'Etapa Atual', 'a seguir': 'A Seguir' };

/** As etapas da entrega; na retirada (`retirada`), "Em transporte" aparece como "Pronto para retirada". */
function LinhaDoTempo({ atual, retirada }: { atual: SituacaoDaEntrega; retirada: boolean }) {
  const indice = SITUACOES_DA_ENTREGA.indexOf(atual);
  return (
    <ol aria-label="Andamento da Entrega" className="grid gap-0">
      {SITUACOES_DA_ENTREGA.map((s, i) => {
        const estado: Estado = i < indice ? 'feito' : i === indice ? 'etapa atual' : 'a seguir';
        const ultima = i === SITUACOES_DA_ENTREGA.length - 1;
        return (
          <li key={s} aria-label={`${textoDaSituacaoDaEntrega(s, retirada)}: ${NOME_DO_ESTADO[estado]}`} aria-current={estado === 'etapa atual' ? 'step' : undefined} className="relative flex gap-3 pb-5 last:pb-0">
            {!ultima && (
              <span aria-hidden className={cn('absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5', i < indice ? 'bg-primary' : 'bg-border')} />
            )}
            <span
              aria-hidden
              className={cn(
                'relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2',
                estado === 'feito' && 'border-primary bg-primary text-primary-foreground',
                estado === 'etapa atual' && 'border-primary bg-card ring-4 ring-primary/15',
                estado === 'a seguir' && 'border-border bg-card',
              )}
            >
              {estado === 'feito' && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              {estado === 'etapa atual' && <span className="h-2 w-2 rounded-full bg-primary" />}
            </span>
            <span
              className={cn(
                'pt-0.5 text-sm',
                estado === 'feito' && 'text-foreground',
                estado === 'etapa atual' && 'font-semibold text-primary-forte',
                estado === 'a seguir' && 'text-muted-foreground',
              )}
            >
              {textoDaSituacaoDaEntrega(s, retirada)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** `/acompanhar/:id`: página pública do pedido (sem conta), só com o andamento e o primeiro nome do cliente. */
export function Acompanhar() {
  const { id = '' } = useParams();
  const { pedidos } = useRepositorios();
  const pedido = useQuery({ queryKey: ['pedido', id], queryFn: async () => (await pedidos.obter(id)) ?? null });

  if (pedido.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p || p.excluidoEm) return <Alerta className="mt-8">Pedido Não Encontrado.</Alerta>;
  const primeiroNome = p.dados.nomeCompleto.trim().split(/\s+/)[0];

  return (
    <div className="mx-auto mt-6 grid max-w-lg gap-6 sm:mt-8">
      <Voltar destino="/" />
      <header className="grid gap-3">
        <div>
          <p className="sobretitulo">Acompanhar Encomenda</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight sm:text-[32px]">
            Pedido <span className="numeros">{numeroDoPedido(p.numero)}</span>
          </h1>
          {primeiroNome && <p className="mt-1 text-muted-foreground">Olá, {primeiroNome}!</p>}
        </div>
        <StatusDoPedido pedido={p} className="justify-self-start" />
      </header>
      {p.cancelamento ? (
        <Alerta className="mb-0">Este Pedido Foi Cancelado.</Alerta>
      ) : (
      <section aria-labelledby="titulo-entrega" className="cartao grid gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="titulo-entrega" className="font-titulo text-lg font-semibold">
            Entrega
          </h2>
          {p.entrega && <p className="numeros text-sm text-muted-foreground">{emTitulo(rotuloDaEntrega(p.entrega))}</p>}
        </div>
        <LinhaDoTempo atual={p.situacaoDaEntrega} retirada={ehRetirada(p)} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <h2 className="text-sm font-semibold">Pagamento</h2>
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" rotulo={rotuloDoPagamentoAoCliente(p.situacaoDoPagamento)} />
        </div>
      </section>
      )}
    </div>
  );
}
