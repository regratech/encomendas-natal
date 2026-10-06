import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { cn } from '@/lib/utils';

interface CampoProps extends ComponentProps<typeof Input> {
  rotulo: string;
  erro?: string;
  /** Elemento no canto direito do campo (por exemplo, o olho da senha). */
  acao?: ReactNode;
}

/** Campo de formulário: rótulo, entrada e a mensagem de erro logo abaixo. */
export function Campo({ rotulo, erro, acao, id, className, ...props }: CampoProps) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={idCampo}>{rotulo}</Label>
      <div className="relative">
        <Input
          id={idCampo}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${idCampo}-erro` : undefined}
          className={cn(acao && 'pr-11', className)}
          {...props}
        />
        {acao && <div className="absolute inset-y-0 right-1 flex items-center">{acao}</div>}
      </div>
      {erro && (
        <p id={`${idCampo}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
