import { Minus, Plus } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface CampoQuantidadeProps {
  valor: number;
  aoMudar(novo: number): void;
  /** Padrão 0 (na loja, chegar a 0 pelo botão Diminuir tira da sacola). */
  min?: number;
  /** Padrão 999. */
  max?: number;
  /** Quanto cada clique / seta muda. Padrão 1. */
  passo?: number;
  /** O que se conta (ex.: o produto): vira "Quantidade de X" no número e "Diminuir X" / "Aumentar X" nos botões. Sem ele, "Quantidade" (sem `id`); com `id`, vale o `<label htmlFor>` de fora. */
  rotulo?: string;
  id?: string;
  /** Versão mais baixa, para linhas de lista. */
  compacto?: boolean;
  desativado?: boolean;
  className?: string;
}

/**
 * O − número + único do sistema. O número é editável (só dígitos) e fica sempre entre `min` e `max`; ↑/↓ no número
 * somam/subtraem `passo`; cada botão fica desativado no seu limite. Digitar nunca leva a 0: o zero só vem do botão
 * Diminuir (assim, na loja, apagar o número para digitar outro não tira o produto da sacola).
 */
export function CampoQuantidade(props: CampoQuantidadeProps) {
  const { valor, aoMudar, min = 0, max = 999, passo = 1, rotulo, id, compacto, desativado, className } = props;
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);

  const limitar = (n: number) => Math.min(max, Math.max(min, n));
  const mudar = (n: number) => {
    const novo = limitar(n);
    if (novo !== valor) aoMudar(novo);
    setTexto(String(novo));
  };
  const podeDiminuir = !desativado && valor > min;
  const podeAumentar = !desativado && valor < max;

  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      mudar(valor + passo);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      mudar(valor - passo);
    }
  };

  const botao = cn(
    'grid shrink-0 place-items-center rounded-sm text-foreground transition-colors',
    'hover:bg-accent hover:text-primary-forte focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
    'disabled:cursor-not-allowed disabled:text-fraca disabled:hover:bg-transparent',
    compacto ? 'h-9 w-9' : 'h-11 w-11',
  );

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-md border border-input bg-card p-0.5 transition-[border-color,box-shadow]',
        'focus-within:border-primary hover:border-primary/50',
        desativado && 'bg-muted opacity-60',
        className,
      )}
    >
      <button type="button" aria-label={rotulo ? `Diminuir ${rotulo}` : 'Diminuir'} disabled={!podeDiminuir} onClick={() => mudar(valor - passo)} className={botao}>
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <input
        id={id}
        aria-label={rotulo ? `Quantidade de ${rotulo}` : id ? undefined : 'Quantidade'}
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={valor}
        inputMode="numeric"
        autoComplete="off"
        disabled={desativado}
        value={texto}
        onKeyDown={aoTeclar}
        onChange={(e) => {
          const limpo = e.target.value.replace(/\D/g, '');
          setTexto(limpo);
          const n = Number(limpo);
          if (limpo && n >= 1 && n >= min) {
            const novo = Math.min(max, n);
            if (novo !== valor) aoMudar(novo);
            if (novo !== n) setTexto(String(novo));
          }
        }}
        onBlur={() => (texto === '' ? setTexto(String(valor)) : mudar(Number(texto) || valor))}
        className={cn(
          'numeros min-w-0 bg-transparent text-center font-semibold focus-visible:outline-none disabled:cursor-not-allowed',
          compacto ? 'h-9 w-10 text-[15px]' : 'h-11 w-14 text-base',
        )}
      />
      <button type="button" aria-label={rotulo ? `Aumentar ${rotulo}` : 'Aumentar'} disabled={!podeAumentar} onClick={() => mudar(valor + passo)} className={botao}>
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
