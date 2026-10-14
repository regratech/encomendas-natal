import { Check, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button } from '@/componentes/ui/button';
import { cn } from '@/lib/utils';

/**
 * Uma parte da página de Configurações: o mesmo cartão para todas, com o ícone, o título, a explicação curta e, embaixo,
 * o conteúdo. `children` recebe o id do título, para o formulário de dentro ter o mesmo nome da parte.
 */
export function SecaoDeConfiguracao({
  titulo,
  descricao,
  icone: Icone,
  className,
  children,
}: {
  titulo: string;
  descricao: ReactNode;
  icone: LucideIcon;
  className?: string;
  children: (idDoTitulo: string) => ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('cartao min-w-0 overflow-hidden', className)}>
      <div data-cabecalho-da-secao className="flex items-start gap-3 border-b border-border/70 px-4 py-4 sm:px-5">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-primary-forte">
          <Icone className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="font-titulo text-lg font-semibold leading-tight">
            {titulo}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>
        </div>
      </div>
      {children(id)}
    </section>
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
