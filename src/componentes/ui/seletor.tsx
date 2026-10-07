import { ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SeletorProps extends React.ComponentProps<'select'> {
  /** Ícone opcional à esquerda (ex.: `<CalendarDays />`), só decorativo. */
  icone?: React.ReactNode;
  /** Versão mais baixa, para linhas de tabela. */
  compacto?: boolean;
  /** Classes do contorno (largura, margens); `className` vai no próprio `<select>`. */
  classeDoContorno?: string;
}

/**
 * O seletor único do sistema: um `<select>` nativo por baixo (acessível e com a lista do próprio celular), com o
 * visual do `.campo-caixa` — 44 px de altura, borda do campo, seta à direita, hover/foco ocre e borda vermelha em
 * `aria-invalid`. Recebe as mesmas props de um `<select>`.
 */
const Seletor = React.forwardRef<HTMLSelectElement, SeletorProps>(({ className, icone, compacto, classeDoContorno, children, ...props }, ref) => (
  <div className={cn('relative inline-flex w-full min-w-0', classeDoContorno)}>
    {icone && (
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground [&_svg]:size-4',
          compacto ? 'left-2.5' : 'left-3.5',
        )}
      >
        {icone}
      </span>
    )}
    <select
      ref={ref}
      className={cn(
        'w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-input bg-card text-foreground transition-[border-color,box-shadow]',
        'hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-accent',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 disabled:hover:border-input',
        'aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-0',
        compacto ? 'h-9 pl-2.5 pr-8 text-[13px]' : 'h-11 pl-3.5 pr-10 text-[15px]',
        !!icone && (compacto ? 'pl-8' : 'pl-10'),
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      aria-hidden
      className={cn('pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-muted-foreground', compacto ? 'right-2.5' : 'right-3.5')}
    />
  </div>
));
Seletor.displayName = 'Seletor';

export { Seletor };
