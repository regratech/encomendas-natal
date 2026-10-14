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
 * visual dos campos: 44 px de altura (36 px no compacto), borda do campo com sombra leve, seta à direita que fica ocre
 * no hover e gira no foco, anel de foco ocre, a lista aberta com as cores do sistema (também no escuro) e borda vermelha
 * em `aria-invalid`. Recebe as mesmas props de um `<select>`.
 */
const Seletor = React.forwardRef<HTMLSelectElement, SeletorProps>(({ className, icone, compacto, classeDoContorno, children, ...props }, ref) => (
  <div data-seletor className={cn('group/seletor relative inline-flex w-full min-w-0', classeDoContorno)}>
    {icone && (
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within/seletor:text-primary-forte [&_svg]:size-4',
          compacto ? 'left-2.5' : 'left-3.5',
        )}
      >
        {icone}
      </span>
    )}
    <select
      ref={ref}
      className={cn(
        'w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-input bg-card font-medium text-foreground shadow-[0_1px_2px_hsl(var(--sombra)/0.05)]',
        'transition-[border-color,box-shadow,background-color] duration-150',
        'hover:border-primary/50 hover:bg-accent/20 focus:border-primary focus:bg-card focus:outline-none focus:ring-[3px] focus:ring-accent',
        // a lista aberta (no computador) com as cores do sistema
        '[&_optgroup]:bg-card [&_optgroup]:text-muted-foreground [&_option:disabled]:text-fraca [&_option]:bg-card [&_option]:font-normal [&_option]:text-foreground',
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
      className={cn(
        'pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-muted-foreground transition-[color,transform] duration-150',
        'group-hover/seletor:text-primary-forte group-focus-within/seletor:rotate-180 group-focus-within/seletor:text-primary-forte',
        compacto ? 'right-2.5' : 'right-3.5',
      )}
    />
  </div>
));
Seletor.displayName = 'Seletor';

export { Seletor };
