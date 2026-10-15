import { ListChecks, PartyPopper, ShoppingCart, Soup, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { AREAS } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

const ABAS: { nome: string; para: string; icone: LucideIcon }[] = [
  { nome: 'Ordem de Produção', para: AREAS.producao, icone: ListChecks },
  { nome: 'Cozinha', para: AREAS.cozinha, icone: Soup },
  { nome: 'Lista de Compras', para: AREAS.compras, icone: ShoppingCart },
  { nome: 'Planejar Evento', para: `${AREAS.producao}/evento`, icone: PartyPopper },
];

/**
 * As abas da área Produção (pedido da dona de 14/10/2026): Ordem de Produção, Cozinha e Lista de Compras, uma área só
 * no menu. Cada aba continua com o seu endereço (`/adm/producao`, `/adm/cozinha`, `/adm/compras`), então os links e
 * favoritos antigos seguem abrindo; o título da página é o da aba aberta.
 */
export function AbasDaProducao() {
  const caminho = useLocation().pathname.replace(/\/+$/, '');
  return (
    <nav aria-label="Produção" className="mt-6 print:hidden">
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border/80 bg-card p-1">
        {ABAS.map((a) => {
          // a aba de caminho mais comprido ganha (Planejar Evento fica dentro do endereço da Ordem de Produção)
          const comeca = (para: string) => caminho === para || caminho.startsWith(`${para}/`);
          const ativa = comeca(a.para) && !ABAS.some((b) => b.para.length > a.para.length && comeca(b.para));
          const Icone = a.icone;
          return (
            <Link
              key={a.para}
              to={a.para}
              aria-current={ativa ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-10 items-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ativa ? 'bg-accent text-primary-forte' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icone className="h-4 w-4 shrink-0" aria-hidden />
              {a.nome}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
