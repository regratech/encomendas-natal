import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/pagamentos';
import { Label } from '@/componentes/ui/label';
import { MAXIMO_DAS_OBSERVACOES, MENSAGEM_PIX_SEM_COMPROVANTE, type Comprovante } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { CampoDoComprovante } from './enviar-comprovante';
import { BotaoDeContato, linkDeOutraForma } from './outra-forma';
import { PagamentoPix } from './pagamento-pix';

/** O que o cliente escolhe no pagamento: o PIX (fluxo de sempre) ou combinar outra forma pelo WhatsApp. */
export type EscolhaDoPagamento = 'pix' | 'outra';

/**
 * Passo 3 do Finalizar. Duas escolhas legítimas: PIX (já escolhido) e "Outras formas de pagamento" (só com o WhatsApp
 * do administrador em Configurações). No PIX, o cliente vê o valor e a chave e anexa o comprovante: sem ele (ou sem
 * chave PIX configurada) não confirma, e a encomenda nasce com o comprovante, "Comprovante enviado" (decisão de
 * 07/10/2026). Em "Outras formas", a encomenda nasce "Aguardando pagamento" e o pagamento é combinado na conversa.
 */
export function PassoPagamento(props: {
  /** O Resumo da encomenda (o mesmo do Finalizar), no alto do quadro, antes das formas de pagamento (pedido da dona de 04/11/2026). */
  resumo?: ReactNode;
  total: number;
  whatsapp: string;
  chavePix: string;
  /** O comprovante do PIX já lido; o erro e o "lendo" são do arquivo escolhido. */
  comprovante?: Comprovante;
  erroDoComprovante: string;
  lendoComprovante: boolean;
  aoEscolherComprovante(arquivo: File): void;
  escolha: EscolhaDoPagamento;
  aoEscolher(e: EscolhaDoPagamento): void;
  enviando: boolean;
  /** O cupom aplicado ainda está sendo conferido: "Confirmar encomenda" espera (04/11/2026). */
  conferindoCupom?: boolean;
  /** A vitrine fechada (06/11/2026): "Confirmar encomenda" espera ela abrir. */
  vitrineFechada?: boolean;
  erro: string;
  /** A observação do cliente sobre a encomenda (opcional, 10/11/2026). */
  observacoes: string;
  aoMudarObservacoes(texto: string): void;
  aoVoltar(): void;
  aoConfirmar(): void;
}) {
  const { total, whatsapp, chavePix, comprovante, escolha, aoEscolher, enviando, erro, aoVoltar, aoConfirmar } = props;
  const pix = FORMAS_DE_PAGAMENTO.find((f) => f.id === 'pix' && f.ativa);
  const link = linkDeOutraForma(whatsapp, total);
  const opcoes = [
    pix && { valor: 'pix' as const, nome: pix.nome, texto: 'Pague pela chave PIX e anexe o comprovante.' },
    link && { valor: 'outra' as const, nome: 'Outras formas de pagamento', texto: 'Combine conosco pelo WhatsApp.' },
  ].filter((o): o is { valor: EscolhaDoPagamento; nome: string; texto: string } => !!o);
  // PIX só confirma com a chave configurada e o comprovante anexado.
  const faltaComprovante = escolha === 'pix' && (!chavePix.trim() || !comprovante);

  return (
    <div className="cartao grid gap-6 p-5 sm:p-7">
      <div>
        <p className="sobretitulo">Passo 3 de 3</p>
        <h2 className="mt-1 text-xl font-semibold">Pagamento</h2>
      </div>
      {props.resumo && (
        <aside aria-label="Resumo" className="rounded-md border border-border bg-muted/30 p-4">
          <h3 className="sobretitulo mb-3">Resumo</h3>
          {props.resumo}
        </aside>
      )}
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
            Confirme a encomenda e entre em contato conosco: o pagamento é combinado na conversa. A encomenda fica como <strong>Aguardando pagamento</strong> até
            combinarmos.
          </p>
          <BotaoDeContato link={link} className="sm:justify-self-start" />
        </div>
      )}

      {escolha === 'pix' && (
        <div className="grid gap-5 rounded-md border border-border p-4">
          <PagamentoPix total={total} chavePix={chavePix} />
          {chavePix.trim() && (
            <CampoDoComprovante
              escolhido={comprovante}
              ocupado={enviando || props.lendoComprovante}
              erro={props.erroDoComprovante}
              aoEscolher={props.aoEscolherComprovante}
            />
          )}
        </div>
      )}

      {/* a observação volta ao pagamento (pedido da dona de 10/11/2026): opcional, só texto, até 500 letras */}
      <div className="grid gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="observacao-do-pedido">Observação (opcional)</Label>
          <span className="numeros text-[12px] text-muted-foreground" aria-hidden>
            {`${props.observacoes.length}/${MAXIMO_DAS_OBSERVACOES}`}
          </span>
        </div>
        <textarea
          id="observacao-do-pedido"
          rows={3}
          maxLength={MAXIMO_DAS_OBSERVACOES}
          placeholder="Alguma informação sobre a encomenda?"
          className="campo-caixa h-auto min-h-[5rem] resize-y py-2.5"
          value={props.observacoes}
          disabled={enviando}
          onChange={(e) => props.aoMudarObservacoes(e.target.value)}
        />
      </div>

      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {faltaComprovante && chavePix.trim() && <p className="text-sm text-muted-foreground">{emFrase(MENSAGEM_PIX_SEM_COMPROVANTE)}</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" onClick={aoVoltar} disabled={enviando}>
          Voltar
        </Button>
        <Button size="lg" className="w-full sm:w-auto" disabled={enviando || faltaComprovante || props.conferindoCupom || props.vitrineFechada} onClick={aoConfirmar}>
          {enviando ? 'Registrando…' : 'Confirmar encomenda'}
        </Button>
      </div>
    </div>
  );
}
