import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { cn } from '@/lib/utils';

interface CampoProps extends ComponentProps<typeof Input> {
  rotulo: string;
  erro?: string;
  /** Elemento no canto direito do campo (por exemplo, o olho da senha). */
  acao?: ReactNode;
  /** Ícone pequeno no canto esquerdo do campo (decorativo). */
  icone?: ReactNode;
  /** Texto curto de ajuda abaixo do campo (ex.: "Mínimo de 6 Caracteres"), lido junto com o campo. */
  dica?: string;
}

/** Campo de formulário: rótulo, entrada e a mensagem de erro logo abaixo. */
export function Campo({ rotulo, erro, acao, icone, dica, id, className, ...props }: CampoProps) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const descricao = [dica && `${idCampo}-dica`, erro && `${idCampo}-erro`].filter(Boolean).join(' ');
  return (
    <div className="space-y-1.5">
      <Label htmlFor={idCampo}>{rotulo}</Label>
      <div className="relative">
        {icone && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-fraca [&_svg]:size-[18px]">
            {icone}
          </span>
        )}
        <Input
          id={idCampo}
          aria-invalid={erro ? true : undefined}
          aria-describedby={descricao || undefined}
          className={cn(icone && 'pl-11', acao && 'pr-11', className)}
          {...props}
        />
        {acao && <div className="absolute inset-y-0 right-1 flex items-center">{acao}</div>}
      </div>
      {dica && (
        <p id={`${idCampo}-dica`} className="text-[13px] text-muted-foreground">
          {dica}
        </p>
      )}
      {erro && (
        <p id={`${idCampo}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
