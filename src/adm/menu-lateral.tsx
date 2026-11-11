import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  BarChart3,
  BookOpen,
  Box,
  Building2,
  ChefHat,
  ChevronDown,
  ClipboardList,
  CookingPot,
  List,
  LibraryBig,
  ListChecks,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Soup,
  Truck,
  UtensilsCrossed,
  Warehouse,
  Wheat,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { LogoDoInicio } from '@/componentes/topo';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import { AREAS, podeAcessar, type Area } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

type Ativo = (caminho: string, busca: URLSearchParams) => boolean;
interface Item {
  nome: string;
  /** A área (de `permissoes.ts`) que o item abre: é ela que diz o caminho e quem pode ver. */
  area: Area;
  para: string;
  icone: LucideIcon;
  ativo: Ativo;
}
interface Grupo {
  nome: string;
  icone: LucideIcon;
  /** Grupo com subitens; sem eles, o grupo é um link só (`para`). */
  itens?: Item[];
  area?: Area;
  para?: string;
  ativo?: Ativo;
}

const comeca =
  (raiz: string): Ativo =>
  (caminho) =>
    caminho === raiz || caminho.startsWith(`${raiz}/`);

/** Um item do menu para uma área: o caminho vem de `AREAS` (o mesmo que as rotas e as permissões usam). */
const item = (nome: string, area: Area, icone: LucideIcon): Item => ({ nome, area, para: AREAS[area], icone, ativo: comeca(AREAS[area]) });

/**
 * As áreas do ADM, só com o que existe: Pedidos, Produção, Estoque, Cardápio, Relatório e Configurações (os acessos da equipe ficam dentro de Configurações).
 * Os nomes seguem a regra dos textos desta etapa: a primeira letra de cada palavra em maiúscula.
 * A Lixeira não tem item no menu: fica só na lista "Mostrar" de Todos os pedidos (`?aba=lixeira` destaca "Todos Os Pedidos").
 * Produção é um grupo (15/10/2026), com Ordem de Produção, Lista de Compras e Cozinha, cada um abrindo a sua página: as
 * abas que havia dentro das páginas saíram (o menu é que navega). Os endereços continuam os de sempre.
 */
export const MENU_DO_ADM: Grupo[] = [
  { nome: 'Pedidos', icone: ClipboardList, itens: [item('Todos os pedidos', 'pedidos', List), item('Entregas', 'entregas', Truck)] },
  {
    nome: 'Produção',
    icone: ChefHat,
    itens: [
      // Planejar Evento saiu (16/10/2026); o PAX da lista de Produtos, que ficou no lugar dele, também saiu (pedido da dona de 04/11/2026)
      item('Ordem de produção', 'producao', ListChecks),
      item('Lista de compras', 'compras', ShoppingCart),
      item('Cozinha', 'cozinha', Soup),
    ],
  },
  {
    nome: 'Estoque',
    icone: Warehouse,
    // Movimentações saiu do menu (decisão da dona em 14/10/2026): o histórico fica dentro de cada insumo
    itens: [item('Insumos', 'insumos', Wheat), item('Preparos prontos', 'preparos', CookingPot)],
  },
  {
    nome: 'Cardápio',
    icone: UtensilsCrossed,
    // Modelos festa salva (09/11/2026, em todo buffet, no Regra 3 também) é o 1º item de Cardápio (pedido da dona de 11/11/2026)
    itens: [item(NOME_DOS_MODELOS, 'nossos-modelos', LibraryBig), item('Produtos', 'produtos', Package), item('Receitas', 'receitas', BookOpen), item('Embalagens', 'embalagens', Box)],
  },
  { nome: 'Relatório', icone: BarChart3, area: 'relatorio', para: AREAS.relatorio, ativo: comeca(AREAS.relatorio) },
  { nome: 'Configurações', icone: Settings, area: 'configuracoes', para: AREAS.configuracoes, ativo: comeca(AREAS.configuracoes) },
];

/** Vários buffets, F4: a aba "Outras lojas" (só a administradora da plataforma, no Regra 3). */
export const CAMINHO_DOS_OUTROS_BUFFETS = '/adm/outros-buffets';
const OUTROS_BUFFETS: Grupo = { nome: 'Outras lojas', icone: Building2, para: CAMINHO_DOS_OUTROS_BUFFETS, ativo: comeca(CAMINHO_DOS_OUTROS_BUFFETS) };

/**
 * Com `outrosBuffets` (o servidor diz, na resposta da sessão; a tela nunca adivinha), o item "Outras lojas" entra na
 * ÚLTIMA posição, depois de "Configurações" (pedido da dona de 29/10/2026; antes ficava logo antes de "Configurações").
 */
export function comOutrosBuffets(menu: Grupo[], outrosBuffets: boolean): Grupo[] {
  if (!outrosBuffets) return menu;
  return [...menu, OUTROS_BUFFETS];
}

/**
 * O menu de um perfil: só os itens das áreas que ele pode abrir (`podeAcessar`, o ponto único das permissões); grupo que
 * fica sem item nenhum some.
 */
export function menuDoPerfil(perfil: string): Grupo[] {
  return MENU_DO_ADM.flatMap((g) => {
    if (!g.itens) return g.area && podeAcessar(perfil, g.area) ? [g] : [];
    const itens = g.itens.filter((i) => podeAcessar(perfil, i.area));
    return itens.length ? [{ ...g, itens }] : [];
  });
}

const LINHA =
  'relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const ATIVO = 'bg-accent font-semibold text-primary-forte';
const INATIVO = 'text-muted-foreground hover:bg-muted hover:text-foreground';

/** O grupo da página aberta (para abrir sozinho). */
function grupoDaPagina(menu: Grupo[], caminho: string, busca: URLSearchParams): string | undefined {
  return menu.find((g) => g.itens?.some((i) => i.ativo(caminho, busca)))?.nome;
}

/** O menu em si: grupos que abrem e fecham (o da página atual abre sozinho) e o item da página atual destacado. */
function MenuDoAdm({ aoEscolher }: { aoEscolher?(): void }) {
  const { pathname, search } = useLocation();
  const { perfil, outrosBuffets } = useSessaoAdm();
  const menu = comOutrosBuffets(menuDoPerfil(perfil), outrosBuffets);
  const caminho = pathname.replace(/\/+$/, '');
  const busca = new URLSearchParams(search);
  const atual = grupoDaPagina(menu, caminho, busca);
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set(atual ? [atual] : []));
  const id = useId();

  // Ao mudar de página, o grupo dela abre (os que a pessoa abriu continuam abertos).
  useEffect(() => {
    if (atual) setAbertos((a) => (a.has(atual) ? a : new Set(a).add(atual)));
  }, [atual]);

  function alternar(nome: string) {
    setAbertos((a) => {
      const novo = new Set(a);
      if (novo.has(nome)) novo.delete(nome);
      else novo.add(nome);
      return novo;
    });
  }

  return (
    <nav aria-label="Áreas da administração" className="grid gap-1 p-3">
      {menu.map((g) => {
        const Icone = g.icone;
        if (!g.itens) {
          const ativo = !!g.ativo?.(caminho, busca);
          return (
            <Link
              key={g.nome}
              to={g.para!}
              onClick={aoEscolher}
              aria-current={ativo ? 'page' : undefined}
              className={cn(LINHA, 'font-semibold', ativo ? ATIVO : 'text-foreground hover:bg-muted')}
            >
              {ativo && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-primary" />}
              <Icone className="h-[18px] w-[18px] shrink-0" aria-hidden />
              {g.nome}
            </Link>
          );
        }
        const aberto = abertos.has(g.nome);
        const idDaLista = `${id}-${g.nome}`;
        return (
          <div key={g.nome}>
            <button
              type="button"
              aria-expanded={aberto}
              aria-controls={aberto ? idDaLista : undefined}
              onClick={() => alternar(g.nome)}
              className={cn(LINHA, 'font-semibold text-foreground hover:bg-muted')}
            >
              <Icone className={cn('h-[18px] w-[18px] shrink-0', atual === g.nome && 'text-primary-forte')} aria-hidden />
              <span className="flex-1">{g.nome}</span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-180')} aria-hidden />
            </button>
            {aberto && (
              <ul id={idDaLista} className="mb-1 ml-[1.3rem] mt-0.5 grid gap-0.5 border-l border-border/80 pl-2">
              {g.itens.map((i) => {
                const ativo = i.ativo(caminho, busca);
                const IconeDoItem = i.icone;
                return (
                  <li key={i.nome}>
                    <Link to={i.para} onClick={aoEscolher} aria-current={ativo ? 'page' : undefined} className={cn(LINHA, 'py-1.5', ativo ? ATIVO : INATIVO)}>
                      {ativo && <span aria-hidden className="absolute inset-y-1.5 -left-[9.5px] w-[3px] rounded-full bg-primary" />}
                      <IconeDoItem className="h-4 w-4 shrink-0" aria-hidden />
                      {i.nome}
                    </Link>
                  </li>
                );
              })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

const CHAVE_RECOLHIDO = 'encomendas:menu-recolhido';
const telaLarga = () => typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;

/**
 * Estado do menu lateral: no computador largo (≥ lg) fica fixo à esquerda e o ☰ recolhe/expande (lembrado neste
 * aparelho); nas telas menores o ☰ abre o menu como um painel por cima da página.
 */
export function useMenuLateral() {
  const [recolhido, setRecolhido] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_RECOLHIDO) === '1';
    } catch {
      return false;
    }
  });
  const [painelAberto, setPainelAberto] = useState(false);

  function alternar() {
    if (!telaLarga()) return setPainelAberto(true);
    const novo = !recolhido;
    setRecolhido(novo);
    try {
      localStorage.setItem(CHAVE_RECOLHIDO, novo ? '1' : '0');
    } catch {
      // sem armazenamento, só não lembra
    }
  }

  const expandido = painelAberto || (!recolhido && telaLarga());
  return { recolhido, painelAberto, setPainelAberto, alternar, expandido };
}

/** O ☰ do topo do ADM. */
export function BotaoDoMenu({ aoClicar, expandido }: { aoClicar(): void; expandido: boolean }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-label="Menu"
      aria-expanded={expandido}
      data-botao-menu
      className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-md text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
    >
      <Menu className="h-5 w-5" aria-hidden />
    </button>
  );
}

/** O menu fixo à esquerda, só no computador largo (≥ lg) e quando não está recolhido. */
export function MenuFixo({ recolhido }: { recolhido: boolean }) {
  return (
    <aside
      data-menu-fixo
      className={cn(
        'sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 overflow-y-auto border-r border-border/80 bg-card/60 print:hidden',
        !recolhido && 'lg:block',
      )}
    >
      <MenuDoAdm />
    </aside>
  );
}

/** O menu como painel que entra pela esquerda (telas menores); fecha com Esc, clique fora ou ao escolher. */
export function PainelDoMenu({ aberto, aoMudar }: { aberto: boolean; aoMudar(aberto: boolean): void }) {
  return (
    <DialogPrimitive.Root open={aberto} onOpenChange={aoMudar}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[hsl(222_28%_10%/0.45)] backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            // o foco volta para o ☰ (Esc, clique fora ou ao escolher um item)
            const botao = document.querySelector<HTMLElement>('[data-botao-menu]');
            if (botao) {
              e.preventDefault();
              botao.focus();
            }
          }}
          className="fixed inset-y-0 left-0 z-50 flex w-[min(18rem,calc(100vw-3rem))] flex-col border-r border-border/80 bg-card shadow-elevado focus:outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-left"
        >
          <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border/80 px-4">
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            {/* o logo leva ao início do administrador (e fecha o painel) */}
            <LogoDoInicio rotulo="Início" aoClicar={() => aoMudar(false)} />
            <DialogPrimitive.Close
              aria-label="Fechar menu"
              className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <MenuDoAdm aoEscolher={() => aoMudar(false)} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
