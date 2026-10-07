import { Check } from 'lucide-react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/pagamentos';
import { cn } from '@/lib/utils';
import { BotaoDeContato, linkDeOutraForma } from './outra-forma';

/** O que o cliente escolhe no pagamento: o PIX (fluxo de sempre) ou combinar outra forma pelo WhatsApp. */
export type EscolhaDoPagamento = 'pix' | 'outra';

/**
 * Passo 3 do Finalizar. Duas escolhas legítimas: PIX (já escolhido) e "Outras formas de pagamento" (só com o WhatsApp
 * do administrador em Configurações). Nas duas a encomenda é registrada com o pagamento "Aguardando pagamento"; em
 * "Outras formas", o pagamento é combinado na conversa e nunca é marcado como pago aqui.
 */
export function PassoPagamento(props: {
  total: number;
  whatsapp: string;
  escolha: EscolhaDoPagamento;
  aoEscolher(e: EscolhaDoPagamento): void;
  enviando: boolean;
  erro: string;
  aoVoltar(): void;
  aoConfirmar(): void;
}) {
  const { total, whatsapp, escolha, aoEscolher, enviando, erro, aoVoltar, aoConfirmar } = props;
  const pix = FORMAS_DE_PAGAMENTO.find((f) => f.id === 'pix' && f.ativa);
  const link = linkDeOutraForma(whatsapp, total);
  const opcoes = [
    pix && { valor: 'pix' as const, nome: pix.nome, texto: 'A chave PIX aparece assim que você confirmar.' },
    link && { valor: 'outra' as const, nome: 'Outras formas de pagamento', texto: 'Combine com a gente pelo WhatsApp.' },
  ].filter((o): o is { valor: EscolhaDoPagamento; nome: string; texto: string } => !!o);

  return (
    <div className="cartao grid gap-6 p-5 sm:p-7">
      <div>
        <p className="sobretitulo">Passo 3 de 3</p>
        <h2 className="mt-1 text-xl font-semibold">Pagamento</h2>
      </div>
      <div role="radiogroup" aria-label="Forma de pagamento" className="grid gap-2.5">
        {opcoes.map((o) => {
          const ligada = o.valor === escolha;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={ligada}
              onClick={() => aoEscolher(o.valor)}
              className={cn(
                'flex items-start gap-3 rounded-md border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-accent/70' : 'bg-card hover:border-primary/50',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2',
                  ligada ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card',
                )}
              >
                {ligada && <Check className="h-3 w-3" strokeWidth={3.5} />}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{o.nome}</span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">{o.texto}</span>
              </span>
            </button>
          );
        })}
      </div>

      {escolha === 'outra' && link && (
        <div className="grid gap-3 rounded-md border border-border bg-muted/50 p-4">
          <p className="text-sm">
            Confirme a encomenda e fale com a gente: o pagamento é combinado na conversa. A encomenda fica como <strong>Aguardando pagamento</strong> até
            combinarmos.
          </p>
          <BotaoDeContato link={link} className="sm:justify-self-start" />
        </div>
      )}

      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" onClick={aoVoltar} disabled={enviando}>
          Voltar
        </Button>
        <Button size="lg" className="w-full sm:w-auto" disabled={enviando} onClick={aoConfirmar}>
          {enviando ? 'Registrando…' : 'Confirmar encomenda'}
        </Button>
      </div>
    </div>
  );
}
