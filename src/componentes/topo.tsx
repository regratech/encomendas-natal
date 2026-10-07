import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/componentes/logo';
import { cn } from '@/lib/utils';

/**
 * Barra do topo das duas áreas: na loja (cliente), só a logo; na administração, o ☰ (`esquerda`), a logo e o selo
 * "Administração". A logo sempre leva ao início da área (loja → "/", ADM → "/adm/pedidos").
 */
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode; esquerda?: ReactNode }) {
  const { area, direita, esquerda } = props;
  return (
    <header className="print:hidden sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
      <div className={cn('flex h-full items-center gap-3 px-4 sm:px-6', area === 'cliente' && 'mx-auto max-w-5xl')}>
        {esquerda}
        <Link
          to={area === 'adm' ? '/adm/pedidos' : '/'}
          title="Início"
          className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Logo altura={24} />
        </Link>
        {area === 'adm' && (
          <span className="rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Administração</span>
        )}
        {direita && <div className="ml-auto">{direita}</div>}
      </div>
    </header>
  );
}
