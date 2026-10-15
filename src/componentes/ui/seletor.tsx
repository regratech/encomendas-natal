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
/** O texto da opção escolhida (o que o seletor mostra). */
const rotuloEscolhido = (s: HTMLSelectElement | null) => (s ? (s.options[s.selectedIndex]?.text ?? '') : '');

const Seletor = React.forwardRef<HTMLSelectElement, SeletorProps>(({ className, icone, compacto, classeDoContorno, children, onChange, ...props }, ref) => {
  const interno = React.useRef<HTMLSelectElement | null>(null);
  const [rotulo, setRotulo] = React.useState('');
  const ligar = React.useCallback(
    (no: HTMLSelectElement | null) => {
      interno.current = no;
      if (typeof ref === 'function') ref(no);
      else if (ref) ref.current = no;
    },
    [ref],
  );
  // o valor pode mudar por fora (seletor controlado, opções que chegam depois): relê a cada desenho, sem custo
  React.useLayoutEffect(() => {
    const atual = rotuloEscolhido(interno.current);
    setRotulo((r) => (r === atual ? r : atual));
  });
  return (
    <div
      data-seletor
      data-rotulo={rotulo}
      className={cn(
        'group/seletor relative inline-flex w-full min-w-0',
        // O TEXTO ESCOLHIDO (15/10/2026): desenhado no contorno, entre o recuo da esquerda e a seta, cortado com
        // reticências. O <select> com a lista desenhada pelo app (`appearance: base-select`) ignora o recuo da direita e
        // deixava o texto comprido passar por baixo da seta; por isso o texto dele fica transparente e este o mostra.
        'after:pointer-events-none after:absolute after:top-1/2 after:z-[1] after:block after:-translate-y-1/2 after:overflow-hidden after:text-ellipsis after:whitespace-nowrap after:font-medium after:leading-normal after:text-foreground after:content-[attr(data-rotulo)]',
        'has-[:disabled]:after:opacity-60',
        compacto ? 'after:right-9 after:text-[13px]' : 'after:right-12 after:text-[15px]',
        icone ? (compacto ? 'after:left-8' : 'after:left-10') : compacto ? 'after:left-2.5' : 'after:left-3.5',
        classeDoContorno,
      )}
    >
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
        ref={ligar}
        onChange={(e) => {
          setRotulo(rotuloEscolhido(e.currentTarget));
          onChange?.(e);
        }}
        className={cn(
          'seletor w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-input bg-card font-medium text-foreground shadow-[0_1px_2px_hsl(var(--sombra)/0.06)]',
          'transition-[border-color,box-shadow] duration-150',
          'hover:border-primary/60 hover:shadow-[0_1px_3px_hsl(var(--sombra)/0.10)] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-accent',
          // a lista aberta, onde o navegador não deixa desenhá-la: ao menos as cores do app (também no escuro)
          '[&_optgroup]:bg-card [&_optgroup]:text-muted-foreground [&_option:disabled]:text-fraca [&_option]:bg-card [&_option]:font-normal [&_option]:text-foreground',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 disabled:hover:border-input disabled:hover:shadow-none',
          'aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-0',
          compacto ? 'h-9 text-[13px]' : 'h-11 text-[15px]',
          className,
          // depois de `className`: o recuo da seta é sempre reservado e o texto do próprio <select> fica transparente
          // (quem o mostra é o contorno, cortado com reticências antes da seta)
          compacto ? 'pr-9' : 'pr-12',
          icone ? (compacto ? 'pl-8' : 'pl-10') : compacto ? 'pl-2.5' : 'pl-3.5',
          'text-transparent',
        )}
        {...props}
      >
        {children}
      </select>
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 z-[2] grid -translate-y-1/2 place-items-center rounded-full bg-accent transition-colors duration-150',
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
  );
});
Seletor.displayName = 'Seletor';

export { Seletor };
