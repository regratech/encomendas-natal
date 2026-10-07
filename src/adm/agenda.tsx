import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { useAgenda } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import {
  agendaDoRascunho,
  errosDoRascunho,
  mascararHorario,
  NOME_DO_TIPO,
  pedidosNaData,
  rascunhoDaAgenda,
  temErros,
  TIPOS_DE_ENTREGA,
  type ErrosDaData,
  type RascunhoDaAgenda,
  type RascunhoDaData,
} from '@/dominio/agenda';
import type { Pedido } from '@/dominio/pedidos';
import { useAvisoDeSair } from './rascunho-do-produto';

/**
 * `/adm/agenda`: o prazo final, o endereço de retirada e as datas (horários, limite e tipo). Nada vem preenchido:
 * a dona configura tudo. Grava só no Salvar; sair com mudanças pergunta antes.
 */
export function Agenda() {
  const { agenda: repositorio, pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useAgenda();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const [rascunho, setRascunho] = useState<RascunhoDaAgenda | null>(null);
  const [base, setBase] = useState('');
  const [tentou, setTentou] = useState(false);
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (!atual.data || rascunho) return;
    const inicial = rascunhoDaAgenda(atual.data);
    setRascunho(inicial);
    setBase(JSON.stringify(inicial));
  }, [atual.data, rascunho]);

  const mudou = !!rascunho && JSON.stringify(rascunho) !== base;
  const { aviso } = useAvisoDeSair(mudou);

  const salvar = useMutation({
    mutationFn: async (r: RascunhoDaAgenda) => {
      const agenda = agendaDoRascunho(r);
      await repositorio.salvar(agenda);
      return agenda;
    },
    onSuccess: (agenda) => {
      const novo = rascunhoDaAgenda(agenda);
      setRascunho(novo);
      setBase(JSON.stringify(novo));
      setTentou(false);
      setSalvo(true);
      consultas.setQueryData(['agenda'], agenda);
    },
  });

  if (atual.isLoading || !rascunho) {
    return (
      <>
        <Cabecalho titulo="Agenda" />
        {atual.isError ? <Alerta>Não foi possível carregar a agenda.</Alerta> : <Carregando />}
      </>
    );
  }

  const erros = tentou ? errosDoRascunho(rascunho) : {};
  const mudar = (novo: RascunhoDaAgenda) => {
    setRascunho(novo);
    setSalvo(false);
  };
  const mudarData = (id: string, d: RascunhoDaData) => mudar({ ...rascunho, datas: rascunho.datas.map((x) => (x.id === id ? d : x)) });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!rascunho) return;
    setTentou(true);
    setSalvo(false);
    if (temErros(errosDoRascunho(rascunho))) return;
    salvar.mutate(rascunho);
  }

  return (
    <>
      <Cabecalho titulo="Agenda" />
      <form onSubmit={enviar} noValidate className="grid max-w-2xl gap-6">
        <section className="cartao grid gap-4 p-5">
          <div className="sm:max-w-[260px]">
            <Campo rotulo="Prazo final" type="datetime-local" value={rascunho.prazoFinal} onChange={(e) => mudar({ ...rascunho, prazoFinal: e.target.value })} />
            <p className="mt-1.5 text-[13px] text-muted-foreground">Vazio: sem prazo.</p>
          </div>
          <CampoDeTexto
            rotulo="Endereço de retirada"
            valor={rascunho.enderecoRetirada}
            aoMudar={(enderecoRetirada) => mudar({ ...rascunho, enderecoRetirada })}
            dica="Vazio: sem retirada no local."
          />
        </section>

        <section aria-labelledby="titulo-datas" className="grid gap-3">
          <h2 id="titulo-datas" className="sobretitulo">
            Datas
          </h2>
          {rascunho.datas.length === 0 && <p className="cartao p-5 text-muted-foreground">Nenhuma data ainda.</p>}
          {rascunho.datas.map((d, i) => (
            <CartaoDaData
              key={d.id}
              posicao={i + 1}
              data={d}
              pedidos={lista.data ?? []}
              erros={erros[d.id]}
              aoMudar={(novo) => mudarData(d.id, novo)}
              aoRemover={() => mudar({ ...rascunho, datas: rascunho.datas.filter((x) => x.id !== d.id) })}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() =>
              mudar({ ...rascunho, datas: [...rascunho.datas, { id: globalThis.crypto.randomUUID(), data: '', horarios: [], limite: '', tipos: [...TIPOS_DE_ENTREGA] }] })
            }
          >
            <Plus aria-hidden />
            Adicionar data
          </Button>
        </section>

        {tentou && temErros(erros) && <Alerta className="mb-0">Confira os campos marcados.</Alerta>}
        {salvar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
        <div className="flex items-center gap-3">
          <Button type="submit" size="lg" disabled={salvar.isPending}>
            Salvar
          </Button>
          {salvo && (
            <span role="status" className="text-sm font-semibold text-success">
              Salvo
            </span>
          )}
        </div>
      </form>
      {aviso}
    </>
  );
}

function CampoDeTexto(props: { rotulo: string; valor: string; aoMudar(v: string): void; dica: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{props.rotulo}</Label>
      <textarea id={id} rows={2} className="campo-caixa h-auto min-h-[4.5rem] resize-y py-2.5" value={props.valor} onChange={(e) => props.aoMudar(e.target.value)} />
      <p className="text-[13px] text-muted-foreground">{props.dica}</p>
    </div>
  );
}

/** Uma data da agenda: o dia, quantos pedidos já tem, o limite, para que vale e os horários. */
function CartaoDaData(props: {
  posicao: number;
  data: RascunhoDaData;
  pedidos: Pedido[];
  erros?: ErrosDaData;
  aoMudar(d: RascunhoDaData): void;
  aoRemover(): void;
}) {
  const { posicao, data: d, pedidos, erros = {}, aoMudar, aoRemover } = props;
  const [perguntando, setPerguntando] = useState(false);
  const idTipos = useId();
  const quantos = d.data ? pedidosNaData(pedidos, d.data) : null;

  return (
    <section role="group" aria-label={`Data ${posicao}`} className="cartao grid gap-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
          <Campo rotulo="Data" type="date" value={d.data} onChange={(e) => aoMudar({ ...d, data: e.target.value })} erro={erros.data} />
          <Campo
            rotulo="Limite de pedidos"
            inputMode="numeric"
            placeholder="Sem limite"
            value={d.limite}
            onChange={(e) => aoMudar({ ...d, limite: e.target.value })}
            erro={erros.limite}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mt-6 shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={d.data ? `Remover data ${d.data.slice(8, 10)}/${d.data.slice(5, 7)}` : 'Remover data'}
          onClick={() => (quantos ? setPerguntando(true) : aoRemover())}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="group" aria-labelledby={idTipos} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span id={idTipos} className="font-medium">
            Vale para
          </span>
          {TIPOS_DE_ENTREGA.map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-primary"
                checked={d.tipos.includes(t)}
                onChange={(e) => aoMudar({ ...d, tipos: e.target.checked ? TIPOS_DE_ENTREGA.filter((x) => x === t || d.tipos.includes(x)) : d.tipos.filter((x) => x !== t) })}
              />
              {NOME_DO_TIPO[t]}
            </label>
          ))}
        </div>
        {quantos !== null && (
          <span className="numeros rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">
            {quantos === 1 ? '1 pedido' : `${quantos} pedidos`}
          </span>
        )}
      </div>
      {erros.tipos && <p className="-mt-2 text-[13px] text-destructive">{erros.tipos}</p>}

      <div className="grid gap-2">
        {d.horarios.map((h, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="min-w-0 flex-1 sm:max-w-[220px]">
              <Campo
                rotulo={`Horário ${i + 1}`}
                inputMode="numeric"
                placeholder="10:00–12:00"
                value={h}
                onChange={(e) => aoMudar({ ...d, horarios: d.horarios.map((x, j) => (j === i ? mascararHorario(e.target.value) : x)) })}
                erro={erros.horarios?.[i]}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={erros.horarios?.[i] ? 'mb-7' : undefined}
              aria-label={`Remover horário ${i + 1}`}
              onClick={() => aoMudar({ ...d, horarios: d.horarios.filter((_, j) => j !== i) })}
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <Button type="button" variant="ghost" size="sm" className="justify-self-start text-primary-forte" onClick={() => aoMudar({ ...d, horarios: [...d.horarios, ''] })}>
          <Plus aria-hidden />
          Adicionar horário
        </Button>
      </div>

      {/* Os pedidos já feitos continuam com a data deles; a data só deixa de ser oferecida. */}
      <Dialog open={perguntando} onOpenChange={(aberta) => !aberta && setPerguntando(false)}>
        <DialogContent role="alertdialog" className="max-w-sm [&>button:last-child]:hidden">
          <DialogHeader className="text-left">
            <DialogTitle className="text-xl">Remover a data?</DialogTitle>
            <DialogDescription>
              Esta data tem {quantos === 1 ? '1 pedido' : `${quantos} pedidos`}. Remover mesmo assim?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setPerguntando(false)} autoFocus>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setPerguntando(false);
                aoRemover();
              }}
            >
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
