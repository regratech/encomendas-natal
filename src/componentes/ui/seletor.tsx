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
 * O seletor único do sistema: um `<select>` nativo por baixo (acessível, com o teclado de sempre e a lista do próprio
 * celular), com o visual da identidade (rodada visual de 14/10): folha clara com borda fina e sombra leve, texto na
 * tinta do app, a seta na cor de destaque dentro de uma pastilha suave (que escurece no hover e gira no foco), borda e
 * anel de foco na cor de destaque e borda vermelha em `aria-invalid`.
 *
 * A LISTA ABERTA: nos navegadores que permitem desenhá-la (Chrome e Edge recentes, `appearance: base-select`), a
 * classe `seletor` de `index.css` a deixa como uma folha do app (cantos arredondados, borda, sombra, item com o mouse em
 * cima no fundo suave do destaque e o escolhido em destaque com a marca de escolhido). Nos outros, a lista é a do
 * sistema, com as cores do app nas opções. Recebe as mesmas props de um `<select>`.
 */
const Seletor = React.forwardRef<HTMLSelectElement, SeletorProps>(({ className, icone, compacto, classeDoContorno, children, ...props }, ref) => (
  <div data-seletor className={cn('group/seletor relative inline-flex w-full min-w-0', classeDoContorno)}>
    {icone && (
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 z-[1] -translate-y-1/2 text-muted-foreground transition-colors group-focus-within/seletor:text-primary-forte [&_svg]:size-4',
          compacto ? 'left-2.5' : 'left-3.5',
        )}
      >
        {icone}
      </span>
    )}
    <select
      ref={ref}
      className={cn(
        'seletor w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-input bg-card font-medium text-foreground shadow-[0_1px_2px_hsl(var(--sombra)/0.06)]',
        'transition-[border-color,box-shadow] duration-150',
        'hover:border-primary/60 hover:shadow-[0_1px_3px_hsl(var(--sombra)/0.10)] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-accent',
        // a lista aberta, onde o navegador não deixa desenhá-la: ao menos as cores do app (também no escuro)
        '[&_optgroup]:bg-card [&_optgroup]:text-muted-foreground [&_option:disabled]:text-fraca [&_option]:bg-card [&_option]:font-normal [&_option]:text-foreground',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 disabled:hover:border-input disabled:hover:shadow-none',
        'aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-0',
        compacto ? 'h-9 pl-2.5 pr-9 text-[13px]' : 'h-11 pl-3.5 pr-12 text-[15px]',
        !!icone && (compacto ? 'pl-8' : 'pl-10'),
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute top-1/2 grid -translate-y-1/2 place-items-center rounded-full bg-accent transition-colors duration-150',
        'group-hover/seletor:bg-primary/15 group-has-[:disabled]/seletor:bg-muted',
        compacto ? 'right-2 size-5' : 'right-3 size-6',
      )}
    >
      <ChevronDown
        aria-hidden
        className={cn(
          'text-primary-forte transition-transform duration-150 group-focus-within/seletor:rotate-180 group-has-[:disabled]/seletor:text-fraca',
          compacto ? 'size-3.5' : 'size-4',
        )}
        strokeWidth={2.25}
      />
    </span>
  </div>
));
Seletor.displayName = 'Seletor';

export { Seletor };
