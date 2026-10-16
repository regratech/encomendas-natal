import { Check, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button } from '@/componentes/ui/button';
import { cn } from '@/lib/utils';

/** O id da parte na página ("Endereço de Retirada" → "parte-endereco-de-retirada"), para o índice levar até ela. */
export const ancoraDaSecao = (titulo: string) =>
  'parte-' +
  titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Uma parte da página de Configurações: o mesmo cartão para todas, com o ícone, o título, a explicação curta e, embaixo,
 * o conteúdo. `children` recebe o id do título, para o formulário de dentro ter o mesmo nome da parte. A parte tem o id
 * `ancoraDaSecao(titulo)`, que o índice da página usa.
 */
export function SecaoDeConfiguracao({
  titulo,
  descricao,
  icone: Icone,
  className,
  children,
}: {
  titulo: string;
  /** A explicação curta (opcional: a parte pode ter só o título). */
  descricao?: ReactNode;
  icone: LucideIcon;
  className?: string;
  children: (idDoTitulo: string) => ReactNode;
}) {
  const id = useId();
  return (
    <section id={ancoraDaSecao(titulo)} aria-labelledby={id} className={cn('cartao min-w-0 scroll-mt-6 overflow-hidden', className)}>
      <div data-cabecalho-da-secao className="flex items-start gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-primary-forte">
          <Icone className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="font-titulo text-lg font-semibold leading-tight">
            {titulo}
          </h2>
          {descricao && <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>}
        </div>
      </div>
      {children(id)}
    </section>
  );
}

/**
 * O índice curto das partes: no computador, uma coluna à esquerda que acompanha a rolagem; no celular, pílulas em
 * linhas, logo abaixo do título (sem rolar para o lado). Um toque leva à parte; a parte à vista fica marcada.
 */
export function IndiceDasSecoes({ partes }: { partes: { titulo: string; icone: LucideIcon }[] }) {
  const [ativa, setAtiva] = useState(partes[0]?.titulo);
  // enquanto rola, marca a parte que está no alto da tela (onde o navegador sabe dizer)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver(
      (vistas) => {
        const primeira = vistas.filter((v) => v.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const titulo = primeira && partes.find((p) => ancoraDaSecao(p.titulo) === primeira.target.id)?.titulo;
        if (titulo) setAtiva(titulo);
      },
      { rootMargin: '0px 0px -60% 0px' },
    );
    for (const p of partes) {
      const el = document.getElementById(ancoraDaSecao(p.titulo));
      if (el) observador.observe(el);
    }
    return () => observador.disconnect();
  }, [partes]);

  return (
    <nav aria-label="Partes das Configurações" className="mb-5 lg:mb-0">
      <ul className="flex flex-wrap gap-1.5 lg:sticky lg:top-6 lg:flex-col lg:gap-0.5">
        {partes.map(({ titulo, icone: Icone }) => {
          const marcada = titulo === ativa;
          return (
            <li key={titulo}>
              <a
                href={`#${ancoraDaSecao(titulo)}`}
                aria-current={marcada ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setAtiva(titulo);
                  document.getElementById(ancoraDaSecao(titulo))?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                }}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  'lg:rounded-md lg:border-transparent lg:px-2.5 lg:py-2 lg:text-sm',
                  marcada
                    ? 'border-primary/40 bg-accent text-primary-forte lg:border-transparent'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground lg:bg-transparent lg:hover:bg-muted/60',
                )}
              >
                <Icone className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden />
                {titulo}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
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
