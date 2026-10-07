import { Check, MapPin } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/componentes/ui/button';
import type { TipoDeEntrega } from '@/dominio/agenda';
import { errosDoEndereco, type Endereco } from '@/dominio/contas';
import { cn } from '@/lib/utils';
import { CamposDoEndereco } from './campos-do-endereco';

/** O que o cliente escolheu no passo Entrega. */
export interface EscolhaDaEntrega {
  tipo: TipoDeEntrega;
}

/**
 * Passo 2 do Finalizar: receber em casa (com o endereço) ou retirar no local. Sem data nem horário (a Agenda saiu em
 * 07/10/2026). "Retirar no local" só aparece quando há endereço de retirada em Configurações.
 */
export function PassoEntrega(props: {
  escolha: EscolhaDaEntrega;
  aoMudarEscolha(e: EscolhaDaEntrega): void;
  endereco: Endereco;
  aoMudarEndereco(e: Endereco): void;
  enderecoRetirada: string;
  aoContinuar(): void;
  aoVoltar?(): void;
}) {
  const { escolha, aoMudarEscolha, endereco, aoMudarEndereco, enderecoRetirada, aoContinuar, aoVoltar } = props;
  const [tentou, setTentou] = useState(false);
  const retiradaLigada = enderecoRetirada.trim() !== '';
  const errosDoPasso = () => (escolha.tipo === 'entrega' ? errosDoEndereco(endereco) : {});
  const erros = tentou ? errosDoPasso() : {};

  function continuar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (Object.keys(errosDoPasso()).length === 0) aoContinuar();
  }

  return (
    <form onSubmit={continuar} noValidate className="cartao grid gap-5 p-5 sm:p-7">
      <div>
        <p className="sobretitulo">Passo 2 de 3</p>
        <h2 className="mt-1 text-xl font-semibold">Entrega</h2>
      </div>

      {retiradaLigada && (
        <Escolha
          rotulo="Como receber"
          opcoes={[
            { valor: 'entrega', nome: 'Receber em casa' },
            { valor: 'retirada', nome: 'Retirar no local' },
          ]}
          escolhido={escolha.tipo}
          aoEscolher={(tipo) => tipo !== escolha.tipo && aoMudarEscolha({ tipo: tipo as TipoDeEntrega })}
        />
      )}

      {escolha.tipo === 'retirada' && (
        <div className="flex items-start gap-2.5 rounded-md border border-border/80 bg-muted/50 px-4 py-3 text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
          <div className="min-w-0">
            <p className="sobretitulo">Local de retirada</p>
            <p className="mt-0.5 whitespace-pre-line">{enderecoRetirada.trim()}</p>
          </div>
        </div>
      )}

      {escolha.tipo === 'entrega' && (
        <div className={cn('grid gap-4', retiradaLigada && 'border-t border-border/80 pt-5')}>
          <h3 className="sobretitulo">Endereço de entrega</h3>
          <CamposDoEndereco valor={endereco} aoMudar={aoMudarEndereco} erros={erros} />
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {aoVoltar ? (
          <Button variant="ghost" onClick={aoVoltar}>
            Voltar
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          Continuar
        </Button>
      </div>
    </form>
  );
}

/** Dois botões grandes, lado a lado (uma escolha só). */
function Escolha(props: { rotulo: string; opcoes: { valor: string; nome: string }[]; escolhido: string; aoEscolher(v: string): void }) {
  const { rotulo, opcoes, escolhido, aoEscolher } = props;
  const id = useId();
  return (
    <div className="grid gap-2">
      <p id={`${id}-rotulo`} className="text-sm font-medium">
        {rotulo}
      </p>
      <div role="radiogroup" aria-labelledby={`${id}-rotulo`} className="grid grid-cols-2 gap-2">
        {opcoes.map((o) => {
          const ligada = o.valor === escolhido;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={ligada}
              onClick={() => aoEscolher(o.valor)}
              className={cn(
                'flex min-w-0 items-center justify-between gap-2 rounded-md border px-3.5 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              {o.nome}
              {ligada && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
