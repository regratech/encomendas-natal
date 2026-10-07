import type { ReactNode } from 'react';
import { Logo } from '@/componentes/logo';

/** Barra do topo das duas áreas: a da loja (cliente) e a da administração (adm, com o selo "Administração"). */
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode }) {
  const { area, direita } = props;
  return (
    <header className="print:hidden sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-full max-w-5xl items-center gap-3 px-4 sm:px-6">
        <Logo altura={24} />
        <span className="hidden min-w-0 truncate whitespace-nowrap font-titulo font-semibold sm:inline">Encomendas de Natal</span>
        {area === 'adm' && (
          <span className="rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Administração</span>
        )}
        {direita && <div className="ml-auto">{direita}</div>}
      </div>
    </header>
  );
}
