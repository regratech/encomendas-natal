import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { invalidarCustos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { semNumeroInicial } from '@/dominio/passos';
import type { Receita } from '@/dominio/produtos';

interface Props {
  receita: Receita;
  /** Índice do preparo (bloco) na receita. */
  indice: number;
  editavel: boolean;
}

/** Passo a passo de um preparo: lista numerada e, no ADM, edição em texto (um passo por linha). */
export function PassoAPasso({ receita, indice, editavel }: Props) {
  const { receitas } = useRepositorios();
  const consultas = useQueryClient();
  const passos = receita.blocos[indice].passos.map(semNumeroInicial);
  const [texto, setTexto] = useState<string | null>(null); // null = só leitura

  const salvar = useMutation({
    mutationFn: (novos: string[]) => receitas.salvar({ ...receita, blocos: receita.blocos.map((b, i) => (i === indice ? { ...b, passos: novos } : b)) }),
    onSuccess: () => {
      invalidarCustos(consultas);
      setTexto(null);
    },
  });

  function gravar() {
    salvar.mutate((texto ?? '').split('\n').map((p) => semNumeroInicial(p)).filter(Boolean));
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="sobretitulo">Passo a passo</h3>
        {editavel && texto === null && (
          <Button variant="ghost" size="sm" className="-my-1 print:hidden" onClick={() => setTexto(passos.join('\n'))}>
            Editar passos
          </Button>
        )}
      </div>
      {texto !== null ? (
        <div className="grid gap-3">
          <textarea
            aria-label="Passo a passo, um por linha"
            className="campo-caixa h-auto min-h-[9rem] resize-y py-2.5 text-[14px] leading-relaxed"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoFocus
          />
          {salvar.isError && <Alerta>Não foi possível salvar.</Alerta>}
          <div className="flex gap-2">
            <Button size="sm" onClick={gravar} disabled={salvar.isPending}>
              Salvar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setTexto(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : passos.length === 0 ? (
        <p className="text-[14px] text-muted-foreground">Passo a passo ainda não cadastrado.</p>
      ) : (
        <ol aria-label="Passo a passo" className="grid gap-2.5">
          {passos.map((p, i) => (
            <li key={i} className="flex gap-3 text-[14px] leading-relaxed">
              <span className="numeros mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <span>{p}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
