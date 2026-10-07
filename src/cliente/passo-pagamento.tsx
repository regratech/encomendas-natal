import { Check } from 'lucide-react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/pagamentos';
import { MAXIMO_DAS_OBSERVACOES } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';
import { OutraForma } from './outra-forma';

export function PassoPagamento(props: {
  total: number;
  whatsapp: string;
  enviando: boolean;
  erro: string;
  observacoes: string;
  aoMudarObservacoes(texto: string): void;
  aoConfirmar(): void;
}) {
  const { total, whatsapp, enviando, erro, observacoes, aoMudarObservacoes, aoConfirmar } = props;
  const ativas = FORMAS_DE_PAGAMENTO.filter((f) => f.ativa);
  // Por enquanto só há uma forma ativa (PIX), que já vem escolhida.
  const escolhida = ativas[0]?.id;

  return (
    <div className="cartao grid gap-4 p-5">
      <h2 className="text-lg font-semibold">Pagamento</h2>
      <div className="grid gap-2">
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
        <OutraForma total={total} whatsapp={whatsapp} noPix />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="observacoes">Observações</Label>
          <span className="numeros text-[12px] text-muted-foreground" aria-hidden>
            {observacoes.length}/{MAXIMO_DAS_OBSERVACOES}
          </span>
        </div>
        <textarea
          id="observacoes"
          rows={3}
          maxLength={MAXIMO_DAS_OBSERVACOES}
          placeholder="Ex.: sem castanhas"
          className="campo-caixa h-auto min-h-[5rem] resize-y py-2.5"
          value={observacoes}
          onChange={(e) => aoMudarObservacoes(e.target.value)}
        />
      </div>
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <Button size="lg" className="w-full" disabled={enviando} onClick={aoConfirmar}>
        Confirmar encomenda
      </Button>
    </div>
  );
}
