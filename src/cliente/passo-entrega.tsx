import { Check, MapPin } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { datasDisponiveis, formatarDataCurta, mensagemSemDatas, situacaoDasDatas, type Agenda, type DataDaAgenda, type TipoDeEntrega } from '@/dominio/agenda';
import { errosDoEndereco, type Endereco } from '@/dominio/contas';
import { cn } from '@/lib/utils';
import { CamposDoEndereco } from './campos-do-endereco';

/** O que o cliente escolheu no passo Entrega; data e horário vazios = não escolhidos. */
export interface EscolhaDaEntrega {
  tipo: TipoDeEntrega;
  data: string;
  horario: string;
}

type Ocupacao = Parameters<typeof datasDisponiveis>[1];

/** Erros do passo: endereço só para "Receber em casa"; data e horário só quando a agenda tem datas para o tipo. */
function errosDaEntrega(escolha: EscolhaDaEntrega, endereco: Endereco, disponiveis: DataDaAgenda[]) {
  const daData = disponiveis.find((d) => d.data === escolha.data);
  return {
    endereco: escolha.tipo === 'entrega' ? errosDoEndereco(endereco) : {},
    data: disponiveis.length > 0 && !daData ? 'Escolha a data' : undefined,
    horario: daData && daData.horarios.length > 0 && !daData.horarios.includes(escolha.horario) ? 'Escolha o horário' : undefined,
  };
}

/** Passo 2 do Finalizar: receber em casa ou retirar no local, com a data e o horário da agenda. */
export function PassoEntrega(props: {
  escolha: EscolhaDaEntrega;
  aoMudarEscolha(e: EscolhaDaEntrega): void;
  endereco: Endereco;
  aoMudarEndereco(e: Endereco): void;
  agenda: Agenda;
  ocupacao: Ocupacao;
  agora: Date;
  aoContinuar(): void;
}) {
  const { escolha, aoMudarEscolha, endereco, aoMudarEndereco, agenda, ocupacao, agora, aoContinuar } = props;
  const [tentou, setTentou] = useState(false);
  const retiradaLigada = agenda.enderecoRetirada.trim() !== '';
  const disponiveis = datasDisponiveis(agenda, ocupacao, escolha.tipo, agora);
  // Há datas para o tipo, mas todas lotaram ou passaram: o pedido não segue (dá para trocar de tipo, se o outro tiver vaga).
  const esgotadas = situacaoDasDatas(agenda, ocupacao, escolha.tipo, agora) === 'esgotadas';
  const daData = disponiveis.find((d) => d.data === escolha.data);
  const erros = tentou ? errosDaEntrega(escolha, endereco, disponiveis) : { endereco: {}, data: undefined, horario: undefined };

  function continuar(e: FormEvent) {
    e.preventDefault();
    if (esgotadas) return;
    setTentou(true);
    const novos = errosDaEntrega(escolha, endereco, disponiveis);
    if (Object.keys(novos.endereco).length === 0 && !novos.data && !novos.horario) aoContinuar();
  }

  return (
    <form onSubmit={continuar} noValidate className="cartao grid gap-5 p-5">
      <h2 className="text-lg font-semibold">Entrega</h2>

      {retiradaLigada && (
        <Escolha
          rotulo="Como receber"
          largo
          opcoes={[
            { valor: 'entrega', nome: 'Receber em casa' },
            { valor: 'retirada', nome: 'Retirar no local' },
          ]}
          escolhido={escolha.tipo}
          aoEscolher={(tipo) => tipo !== escolha.tipo && aoMudarEscolha({ tipo: tipo as TipoDeEntrega, data: '', horario: '' })}
        />
      )}

      {escolha.tipo === 'retirada' && (
        <div className="flex items-start gap-2.5 rounded-md border border-border/80 bg-muted/50 px-4 py-3 text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
          <div className="min-w-0">
            <p className="sobretitulo">Local de retirada</p>
            <p className="mt-0.5 whitespace-pre-line">{agenda.enderecoRetirada.trim()}</p>
          </div>
        </div>
      )}

      {esgotadas ? (
        <Alerta tipo="aviso" className="mb-0">
          {mensagemSemDatas(escolha.tipo)}
        </Alerta>
      ) : disponiveis.length === 0 ? (
        <Alerta tipo="info" className="mb-0">
          As datas serão informadas em breve.
        </Alerta>
      ) : (
        <>
          <Escolha
            rotulo="Data"
            opcoes={disponiveis.map((d) => ({ valor: d.data, nome: formatarDataCurta(d.data) }))}
            escolhido={daData?.data ?? ''}
            aoEscolher={(data) => data !== escolha.data && aoMudarEscolha({ ...escolha, data, horario: '' })}
            erro={erros.data}
          />
          {daData && daData.horarios.length > 0 && (
            <Escolha
              rotulo="Horário"
              opcoes={daData.horarios.map((h) => ({ valor: h, nome: h }))}
              escolhido={escolha.horario}
              aoEscolher={(horario) => aoMudarEscolha({ ...escolha, horario })}
              erro={erros.horario}
            />
          )}
        </>
      )}

      {escolha.tipo === 'entrega' && (
        <div className="grid gap-4 border-t border-border/80 pt-5">
          <h3 className="sobretitulo">Endereço de entrega</h3>
          <CamposDoEndereco valor={endereco} aoMudar={aoMudarEndereco} erros={erros.endereco} />
        </div>
      )}

      <Button type="submit" size="lg" disabled={esgotadas} className="w-full sm:w-auto sm:justify-self-end">
        Continuar
      </Button>
    </form>
  );
}

/** Um grupo de opções em botões (uma escolha só). `largo`: dois botões grandes, lado a lado; senão, pílulas. */
function Escolha(props: { rotulo: string; opcoes: { valor: string; nome: string }[]; escolhido: string; aoEscolher(v: string): void; erro?: string; largo?: boolean }) {
  const { rotulo, opcoes, escolhido, aoEscolher, erro, largo } = props;
  const id = useId();
  return (
    <div className="grid gap-2">
      <p id={`${id}-rotulo`} className="text-sm font-medium">
        {rotulo}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-rotulo`}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className={cn(largo ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap gap-2')}
      >
        {opcoes.map((o) => {
          const ligada = o.valor === escolhido;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={ligada}
              onClick={() => aoEscolher(o.valor)}
              className={cn(
                'border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                largo ? 'flex min-w-0 items-center justify-between gap-2 rounded-md px-3.5 py-3 text-left text-sm' : 'numeros rounded-full px-3.5 py-1.5 text-[13px]',
                ligada ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              {o.nome}
              {largo && ligada && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
      {erro && (
        <p id={`${id}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
