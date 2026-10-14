import { Check, Minus } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export interface CaixaDeSelecaoProps extends Omit<React.ComponentProps<'input'>, 'type'> {
  /** O texto ao lado da caixa (clicável). Sem ele, dê um `aria-label`. */
  rotulo?: React.ReactNode;
  /** "Alguns marcados": o traço no lugar do visto (ex.: "Selecionar Todos" com só parte da lista marcada). */
  indeterminado?: boolean;
  /** Classes do contorno (o `<label>` que junta a caixa e o texto): posição, margens, tamanho do texto. */
  classeDoContorno?: string;
}

/**
 * A caixa de marcar única do sistema: um `<input type="checkbox">` nativo por baixo (teclado, leitor de tela e
 * formulários continuam iguais), com o visual próprio por cima: um quadrado de 20 px com a borda do campo, que fica
 * ocre com o visto branco quando marcado, o traço no estado "alguns marcados", o anel de foco do sistema e o apagado
 * quando desativado. O texto ao lado também marca. Recebe as mesmas props de um `<input>`.
 */
const CaixaDeSelecao = React.forwardRef<HTMLInputElement, CaixaDeSelecaoProps>(
  ({ rotulo, indeterminado = false, classeDoContorno, className, disabled, ...props }, ref) => {
    const interna = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => interna.current as HTMLInputElement);
    React.useEffect(() => {
      if (interna.current) interna.current.indeterminate = indeterminado;
    }, [indeterminado]);

    return (
      <label
        className={cn(
          'group/caixa inline-flex min-w-0 select-none items-start gap-2.5 text-sm',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          classeDoContorno,
        )}
      >
        <span className="relative mt-px grid size-5 shrink-0 place-items-center">
          <input
            ref={interna}
            type="checkbox"
            disabled={disabled}
            className={cn(
              'peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-[6px] border-[1.5px] border-input bg-card shadow-[inset_0_1px_1px_hsl(var(--sombra)/0.05)]',
              'transition-[background-color,border-color,box-shadow] duration-150',
              'group-hover/caixa:border-primary/60',
              'checked:border-primary checked:bg-primary group-hover/caixa:checked:border-primary-forte group-hover/caixa:checked:bg-primary-forte',
              'indeterminate:border-primary indeterminate:bg-primary',
              'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-0 focus-visible:border-primary',
              'disabled:bg-muted disabled:group-hover/caixa:border-input',
              className,
            )}
            {...props}
          />
          <Check
            aria-hidden
            strokeWidth={3}
            className="pointer-events-none relative size-3.5 scale-50 text-primary-foreground opacity-0 transition-[opacity,transform] duration-150 peer-checked:scale-100 peer-checked:opacity-100 peer-indeterminate:opacity-0"
          />
          <Minus
            aria-hidden
            strokeWidth={3}
            className="pointer-events-none absolute size-3.5 text-primary-foreground opacity-0 transition-opacity duration-150 peer-indeterminate:opacity-100"
          />
        </span>
        {rotulo !== undefined && rotulo !== null && <span className="min-w-0 break-words leading-snug">{rotulo}</span>}
      </label>
    );
  },
);
CaixaDeSelecao.displayName = 'CaixaDeSelecao';

export { CaixaDeSelecao };
