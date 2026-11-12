import { Search, ShoppingBag, User, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { BotaoDoTema } from '@/componentes/botao-do-tema';
import { paginaDeEntrar } from '@/dominio/destinos';
import { cn } from '@/lib/utils';
import { useSacola } from './sacola';

interface BuscaDaLoja {
  busca: string;
  setBusca(texto: string): void;
}

const ContextoDaBusca = createContext<BuscaDaLoja>({ busca: '', setBusca: () => undefined });

/** A busca da vitrine mora no topo (03/11/2026): o campo escreve aqui e a lista da loja filtra por ela. */
export function ProvedorDaBusca({ children }: { children: ReactNode }) {
  const [busca, setBusca] = useState('');
  const valor = useMemo(() => ({ busca, setBusca }), [busca]);
  return <ContextoDaBusca.Provider value={valor}>{children}</ContextoDaBusca.Provider>;
}

export const useBuscaDaLoja = () => useContext(ContextoDaBusca);

const botaoRedondo =
  'relative grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * A busca pelo nome: um campo no computador; no celular, um ícone que abre o campo por cima do topo (com o X para
 * fechar). Só aparece onde há vitrine para filtrar.
 */
function BuscaDoTopo() {
  const { busca, setBusca } = useBuscaDaLoja();
  const [aberta, setAberta] = useState(false);
  return (
    <>
      {!aberta && (
        <button type="button" aria-label="Abrir busca" onClick={() => setAberta(true)} className={cn(botaoRedondo, 'sm:hidden')}>
          <Search className="h-5 w-5" aria-hidden />
        </button>
      )}
      <div
        role="search"
        // no computador, no meio do topo (o desenho da dona, 12/11/2026): as margens automáticas dividem o espaço livre
        className={cn(
          aberta ? 'absolute inset-0 z-10 flex items-center gap-2 bg-card px-4' : 'hidden',
          'sm:static sm:z-auto sm:mx-auto sm:flex sm:w-60 sm:bg-transparent sm:p-0 md:w-80 lg:w-[26rem]')}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
          <input
            type="search"
            aria-label="Buscar produto"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Buscar no cardápio…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="campo-caixa h-10 rounded-full pl-10 pr-10 text-[14px] [&::-webkit-search-cancel-button]:hidden"
          />
          {busca && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => setBusca('')}
              className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        {aberta && (
          <button type="button" aria-label="Fechar busca" onClick={() => {
              // fechar também apaga o texto: sem o campo à vista, não fica um filtro invisível
              setBusca('');
              setAberta(false);
            }} className={cn(botaoRedondo, 'sm:hidden')}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>
    </>
  );
}

/** O "Entrar" e, com conta, o nome do cliente: a mesma pílula de borda na cor de destaque (o desenho da dona, 12/11/2026). */
const pilula =
  'ml-1 inline-flex h-9 items-center gap-1.5 rounded-full border border-primary text-sm font-semibold text-primary-forte transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Lado direito do topo do cliente: a busca (na vitrine), a sacola com a bolinha da quantidade de itens, o sol/lua (ao lado da sacola, pedido da dona de
 * 04/11/2026) e, sem conta, o "Entrar" ou, com conta, o primeiro nome (leva ao perfil, onde ficam Meus pedidos e Sair).
 */
export function AcoesDoTopo() {
  const { conta, carregando } = useSessaoCliente();
  const { linhas } = useSacola();
  const { pathname } = useLocation();
  const itens = linhas.reduce((soma, l) => soma + l.quantidade, 0);
  // a sacola pula (11/11/2026) a cada produto a mais: o número da vez troca a `key` e a animação recomeça
  const [pulo, setPulo] = useState(0);
  const antes = useRef(itens);
  useEffect(() => {
    if (itens > antes.current) setPulo((n) => n + 1);
    antes.current = itens;
  }, [itens]);
  return (
    <>
      {pathname === '/' && <BuscaDoTopo />}
      <Link
        to="/sacola"
        aria-label={itens > 0 ? `Sacola, ${itens} ${itens === 1 ? 'item' : 'itens'}` : 'Sacola'}
        data-pulo={pulo > 0 ? pulo : undefined}
        className={botaoRedondo}
      >
        {/* só quem não pediu menos movimento vê a sacola pular e o número estalar */}
        <ShoppingBag key={`sacola-${pulo}`} className={cn('h-5 w-5', pulo > 0 && 'motion-safe:animate-sacola-pula')} aria-hidden />
        {itens > 0 && (
          <span
            key={`bolinha-${pulo}`}
            data-bolinha-da-sacola
            className="numeros motion-safe:animate-bolinha-estala absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground"
          >
            {itens}
          </span>
        )}
      </Link>
      <BotaoDoTema />
      {!carregando &&
        (conta ? (
          <Link
            to="/perfil"
            aria-label={`Perfil de ${conta.nome}`}
            className={cn(pilula, 'px-2.5 sm:px-4')}
          >
            <User className="h-4 w-4" aria-hidden />
            <span className="hidden max-w-[120px] truncate sm:inline">{conta.nome.trim().split(/\s+/)[0]}</span>
          </Link>
        ) : (
          <Link to={paginaDeEntrar(pathname)} className={cn(pilula, 'px-3.5 sm:px-4')}>
            <User className="h-4 w-4" aria-hidden />
            Entrar
          </Link>
        ))}
    </>
  );
}
