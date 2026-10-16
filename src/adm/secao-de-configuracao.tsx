import { Check, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button } from '@/componentes/ui/button';
import { cn } from '@/lib/utils';

/** O id da parte na página ("Endereço de Retirada" → "parte-endereco-de-retirada"), usado pelas abas. */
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
      <div data-cabecalho-da-secao className="flex items-start gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-primary-forte">
          <Icone className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="font-titulo text-lg font-semibold leading-tight">
            {titulo}
          </h2>
        </div>
      </div>
      {children(id)}
    </section>
  );
}

/**
 * As abas das Configurações (pedido da dona de 16/10/2026, no lugar da página comprida com o índice): as mesmas
 * pílulas da Ordem de Produção (Por Pedido · Por Item). A aba escolhida fica no endereço (`?aba=frete`), para voltar
 * nela ao recarregar.
 */
export function AbasDasSecoes({ partes, ativa, aoEscolher }: { partes: { titulo: string; icone: LucideIcon }[]; ativa: string; aoEscolher(titulo: string): void }) {
  return (
    <div role="tablist" aria-label="Partes das Configurações" className="mb-5 flex flex-wrap gap-1.5">
      {partes.map(({ titulo, icone: Icone }) => {
        const escolhida = titulo === ativa;
        return (
          <button
            key={titulo}
            type="button"
            role="tab"
            id={`aba-${ancoraDaSecao(titulo)}`}
            aria-selected={escolhida}
            aria-controls={`painel-${ancoraDaSecao(titulo)}`}
            onClick={() => aoEscolher(titulo)}
            className={cn(
              'flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              escolhida ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50',
            )}
          >
            <Icone className="h-4 w-4 shrink-0" aria-hidden />
            {titulo}
          </button>
        );
      })}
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
