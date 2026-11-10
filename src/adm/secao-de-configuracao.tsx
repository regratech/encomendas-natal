import { Check, type LucideIcon } from 'lucide-react';
import { useId, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/componentes/ui/button';
import { cn } from '@/lib/utils';

/** O id da parte na página ("Endereço de retirada" → "parte-endereco-de-retirada"). */
export const ancoraDaSecao = (titulo: string) =>
  'parte-' +
  titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Uma parte da página de Configurações: o mesmo cartão para todas, com o ícone, o título (as explicações curtas saíram a
 * pedido da dona em 16/10/2026) e, embaixo, o conteúdo. `children` recebe o id do título, para o formulário de dentro
 * ter o mesmo nome da parte. A parte tem o id `ancoraDaSecao(titulo)`.
 */
export function SecaoDeConfiguracao({
  titulo,
  icone: Icone,
  className,
  children,
}: {
  titulo: string;
  icone: LucideIcon;
  className?: string;
  children: (idDoTitulo: string) => ReactNode;
}) {
  const id = useId();
  return (
    <section id={ancoraDaSecao(titulo)} aria-labelledby={id} className={cn('cartao min-w-0 scroll-mt-6 overflow-hidden', className)}>
      {/* o título no meio da altura do ícone; o longo quebra a linha sem sair do cartão (10/11/2026) */}
      <div data-cabecalho-da-secao className="flex min-h-[4.25rem] items-center gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-primary-forte">
          <Icone className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <h2 id={id} className="min-w-0 break-words font-titulo text-lg font-semibold leading-snug">
          {titulo}
        </h2>
      </div>
      {children(id)}
    </section>
  );
}

/** A partir daqui a lista das páginas vira a coluna da esquerda (xl: com o menu do ADM aberto, sobra largura para os campos). */
const TELA_LARGA = '(min-width: 1280px)';

/** A tela é larga (≥ xl)? Acompanha a mudança de tamanho; sem `matchMedia` (testes), vale a tela larga. */
function useTelaLarga() {
  return useSyncExternalStore(
    (avisar) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const consulta = window.matchMedia(TELA_LARGA);
      consulta.addEventListener?.('change', avisar);
      return () => consulta.removeEventListener?.('change', avisar);
    },
    () => typeof window.matchMedia !== 'function' || window.matchMedia(TELA_LARGA).matches,
    () => true,
  );
}

/**
 * As páginas das Configurações (pedido da dona de 16/10/2026): a lista fica na vertical, à esquerda, presa logo abaixo da
 * barra do topo ao rolar (a coluna de ~14rem, a partir de xl; 10/11/2026: no lg, com o menu do ADM aberto, a coluna
 * apertava os campos); abaixo disso, a mesma lista vira um bloco compacto em cima, em duas ou três colunas,
 * sem rolar a página para o lado. `deitadas`: as abas lado a lado em qualquer largura, sem a coluna do lg. A página escolhida fica no endereço (`?aba=frete`). As setas do teclado, Home e End
 * andam entre as páginas e já abrem a página escolhida.
 */
export function AbasDasSecoes({
  partes,
  ativa,
  aoEscolher,
  rotulo = 'Páginas das configurações',
  deitadas = false,
}: {
  partes: { id: string; titulo: string; icone: LucideIcon }[];
  ativa: string;
  aoEscolher(id: string): void;
  rotulo?: string;
  deitadas?: boolean;
}) {
  const larga = useTelaLarga();
  const lista = useRef<HTMLDivElement>(null);

  function teclar(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const ultimo = partes.length - 1;
    let destino: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') destino = indice === ultimo ? 0 : indice + 1;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') destino = indice === 0 ? ultimo : indice - 1;
    else if (e.key === 'Home') destino = 0;
    else if (e.key === 'End') destino = ultimo;
    if (destino === null) return;
    e.preventDefault();
    aoEscolher(partes[destino].id);
    lista.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[destino]?.focus();
  }

  return (
    <div
      ref={lista}
      role="tablist"
      aria-label={rotulo}
      aria-orientation={larga && !deitadas ? 'vertical' : 'horizontal'}
      className={cn('min-w-0', deitadas ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:sticky xl:top-[calc(4rem+1.5rem+var(--altura-do-aviso,0px))] xl:grid-cols-1 xl:gap-1')}
    >
      {partes.map(({ id, titulo, icone: Icone }, indice) => {
        const escolhida = id === ativa;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={escolhida}
            aria-controls={`painel-${id}`}
            tabIndex={escolhida ? 0 : -1}
            onClick={() => aoEscolher(id)}
            onKeyDown={(e) => teclar(e, indice)}
            className={cn(
              'flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-left text-[13px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              !deitadas && 'xl:min-h-10 xl:text-sm',
              escolhida
                ? cn('border-primary bg-primary text-primary-foreground', !deitadas && 'xl:border-transparent xl:bg-accent xl:text-foreground xl:shadow-[inset_3px_0_0_hsl(var(--destaque))]')
                : cn('border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50', !deitadas && 'xl:border-transparent xl:bg-transparent xl:text-muted-foreground xl:hover:text-foreground'),
            )}
          >
            <Icone className={cn('h-4 w-4 shrink-0', escolhida && !deitadas && 'xl:text-primary-forte')} aria-hidden />
            <span className="min-w-0 break-words">{titulo}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Um grupo dentro de uma parte (10/11/2026, a Identidade visual reorganizada): o título pequeno, uma frase de uma linha
 * embaixo e o conteúdo. Os grupos seguidos ficam separados por um fio, com o mesmo espaço em todos.
 */
export function GrupoDaSecao({ titulo, descricao, className, children }: { titulo: string; descricao?: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div data-grupo-da-secao className={cn('grid min-w-0 content-start gap-3 border-t border-border/70 pt-5 first:border-t-0 first:pt-0', className)}>
      <div className="grid gap-0.5">
        <h3 id={id} className="font-titulo text-[15px] font-semibold leading-snug">
          {titulo}
        </h3>
        {descricao && <p className="text-[13px] text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </div>
  );
}

/** O miolo de uma parte: os campos, com o mesmo espaçamento em todas. */
export function CorpoDaSecao({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('grid min-w-0 gap-4 px-4 py-5 sm:px-5', className)}>{children}</div>;
}

/** O rodapé de uma parte: o Salvar dela e, ao lado, o aviso de que salvou. */
export function RodapeDaSecao({
  rotulo,
  salvo,
  textoSalvo = 'Salvo',
  desabilitado,
  aoClicar,
}: {
  rotulo: string;
  salvo: boolean;
  textoSalvo?: string;
  desabilitado?: boolean;
  /** Sem `aoClicar`, o botão envia o formulário em que está. */
  aoClicar?(): void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border/70 bg-muted/30 px-4 py-3 sm:px-5">
      <Button type={aoClicar ? 'button' : 'submit'} disabled={desabilitado} onClick={aoClicar}>
        {rotulo}
      </Button>
      {salvo && (
        <span role="status" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Check className="h-4 w-4 text-primary-forte" aria-hidden />
          {textoSalvo}
        </span>
      )}
    </div>
  );
}
