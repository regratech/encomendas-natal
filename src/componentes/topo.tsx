import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/componentes/logo';
import { cn } from '@/lib/utils';

/**
 * Barra do topo das duas áreas: na loja (cliente), só a logo; na administração, o ☰ (`esquerda`), a logo e o selo
 * "Administração". A logo sempre leva ao início da área (loja → "/", ADM → "/adm/pedidos").
 * No cliente, a logo fica colada à esquerda e as ações (`direita`) coladas à direita, em qualquer largura, nas mesmas
 * bordas do conteúdo da página (mesmo recuo lateral e mesma largura máxima do `main`).
 */
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode; esquerda?: ReactNode }) {
  const { area, direita, esquerda } = props;
  return (
    <header className="print:hidden sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
      <div className={cn('flex h-full w-full min-w-0 items-center gap-2 px-4 sm:gap-3 sm:px-6', area === 'cliente' && 'mx-auto max-w-5xl justify-between')}>
        {esquerda}
        <Link
          to={area === 'adm' ? '/adm/pedidos' : '/'}
          title="Início"
          className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {/* um pouco menor no celular, para ☰ + logo + selo + Sair caberem em 360 px */}
          <Logo altura={22} className="sm:!h-6" />
        </Link>
        {area === 'adm' && (
          <span className="min-w-0 truncate rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Administração</span>
        )}
        {(direita || area === 'cliente') && (
          <div data-acoes-do-topo className="ml-auto flex shrink-0 items-center justify-end">
            {direita}
          </div>
        )}
      </div>
    </header>
  );
}
