import { Check } from 'lucide-react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/pagamentos';
import { cn } from '@/lib/utils';
import { OutraForma } from './outra-forma';

export function PassoPagamento(props: { total: number; whatsapp: string; enviando: boolean; erro: string; aoConfirmar(): void }) {
  const { total, whatsapp, enviando, erro, aoConfirmar } = props;
  const ativas = FORMAS_DE_PAGAMENTO.filter((f) => f.ativa);
  // Por enquanto só há uma forma ativa (PIX), que já vem escolhida.
  const escolhida = ativas[0]?.id;

  return (
    <div className="cartao grid gap-4 p-5">
      <h2 className="text-lg font-semibold">Pagamento</h2>
      <div role="radiogroup" aria-label="Forma de pagamento" className="grid gap-2 sm:grid-cols-2">
        {ativas.map((f) => {
          const ligada = f.id === escolhida;
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={ligada}
              className={cn(
                'flex items-center justify-between gap-3 rounded-md border px-4 py-3 text-left font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              {f.nome}
              {ligada && <Check className="h-4 w-4" aria-hidden />}
            </button>
          );
        })}
      </div>
      <OutraForma total={total} whatsapp={whatsapp} />
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <Button size="lg" className="w-full" disabled={enviando} onClick={aoConfirmar}>
        Confirmar encomenda
      </Button>
    </div>
  );
}
