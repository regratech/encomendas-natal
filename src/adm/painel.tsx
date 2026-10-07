import { BarChart3, BookOpen, Box, CalendarDays, Car, ChefHat, ClipboardList, Package, ShoppingCart, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { cn } from '@/lib/utils';

const ABAS: { rota: string; nome: string; icone: LucideIcon }[] = [
  { rota: 'pedidos', nome: 'Pedidos', icone: ClipboardList },
  { rota: 'entregas', nome: 'Entregas', icone: Truck },
  { rota: 'agenda', nome: 'Agenda', icone: CalendarDays },
  { rota: 'producao', nome: 'Produção', icone: ChefHat },
  { rota: 'compras', nome: 'Lista de compras', icone: ShoppingCart },
  { rota: 'produtos', nome: 'Produtos', icone: Package },
  { rota: 'embalagens', nome: 'Embalagens', icone: Box },
  { rota: 'veiculos', nome: 'Veículos', icone: Car },
  { rota: 'receitas', nome: 'Receitas', icone: BookOpen },
  { rota: 'relatorio', nome: 'Relatório', icone: BarChart3 },
  { rota: 'pagamento', nome: 'Pagamento', icone: Wallet },
];

/** Painel do ADM: as abas por rota (rolam para o lado no celular) e, embaixo, a tela da aba. */
export function Painel() {
  return (
    <>
      <nav aria-label="Áreas da administração" className="mt-6 flex gap-1 print:hidden overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-border/80">
        {ABAS.map(({ rota, nome, icone: Icone }) => (
          <NavLink
            key={rota}
            to={`/adm/${rota}`}
            className={({ isActive }) =>
              cn(
                'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-md border-b-[3px] px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isActive ? 'border-primary bg-accent/60 text-primary-forte' : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icone className="h-4 w-4" aria-hidden />
            {nome}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
