import { AlertTriangle, Info, Loader2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** `icone`: o ícone ao lado do título (o mesmo do menu, como em Modelos festa salva). */
export function Cabecalho({ titulo, texto, acao, icone: Icone }: { titulo: string; texto?: ReactNode; acao?: ReactNode; icone?: LucideIcon }) {
  return (
    <div className="mb-6 mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className={cn('text-[26px] font-semibold leading-tight sm:text-[30px]', Icone && 'flex items-center gap-3')}>
          {Icone && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-primary">
              <Icone className="size-5" aria-hidden />
            </span>
          )}
          {titulo}
        </h1>
        {texto && <p className="mt-2 max-w-[62ch] text-muted-foreground">{texto}</p>}
      </div>
      {acao}
    </div>
  );
}

export function Alerta({ children, tipo = 'erro', className }: { children: ReactNode; tipo?: 'erro' | 'aviso' | 'info'; className?: string }) {
  const Icone = tipo === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={tipo === 'erro' ? 'alert' : 'status'}
      className={cn(
        'mb-3 flex items-start gap-2.5 rounded-md border px-4 py-3 text-sm',
        tipo === 'erro' && 'border-destructive/20 bg-destructive/[0.07] text-destructive',
        tipo === 'aviso' && 'border-primary/20 bg-accent text-accent-foreground',
        tipo === 'info' && 'border-border bg-muted/70 text-muted-foreground',
        className,
      )}
    >
      <Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <p className="flex items-center gap-2 py-8 text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {texto}
    </p>
  );
}

/**
 * Linha discreta de orientação dentro de uma parte ("Falta escolher 1"). Neutra (pedido de 29/09/2026): é uma
 * informação, não um erro.
 */
export function LinhaDeAviso({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 pt-2 text-[13px] text-muted-foreground">
      <Info className="h-3.5 w-3.5 shrink-0 text-fraca" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
