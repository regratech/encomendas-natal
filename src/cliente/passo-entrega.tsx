import { Check, MapPin } from 'lucide-react';
import { useId, useState, type FormEvent, type MutableRefObject, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import type { TipoDeEntrega } from '@/dominio/agenda';
import { errosDoEndereco, mascararTelefone, type Endereco } from '@/dominio/contas';
import { NOME_DO_PERIODO, PERIODOS_DO_HORARIO, errosDoRecebimento, mascararHora, type FormularioDoRecebimento, type PeriodoDoHorario } from '@/dominio/recebimento';
import {
  diasParaRetirada,
  errosDoFormularioDaRetirada,
  horarioConfigurado,
  rotuloDoDia,
  TEXTO_COMBINAR_O_HORARIO,
  type FormularioDaRetirada,
  type HorarioDeFuncionamento,
} from '@/dominio/retirada';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { CamposDoEndereco } from './campos-do-endereco';

/** O que o cliente escolheu no passo Entrega. */
export interface EscolhaDaEntrega {
  tipo: TipoDeEntrega;
}

/**
 * Passo 2 do Finalizar: receber em casa (com o endereço e o ponto de referência) ou retirar no local. "Retirar no local"
 * só aparece quando há endereço de retirada em Configurações.
 *  - Em casa: a preferência de horário para receber (só preferência) e, se outra pessoa vai receber, o nome e o contato.
 *  - Na retirada (16/10/2026): quem vai retirar (o próprio cliente, ou outra pessoa com nome e telefone) e o dia e o
 *    horário da retirada, entre os horários do Horário de Funcionamento para Retirada; sem ele configurado, "Combinar o
 *    Horário com o Buffet". O endereço não é pedido.
 */
export function PassoEntrega(props: {
  escolha: EscolhaDaEntrega;
  aoMudarEscolha(e: EscolhaDaEntrega): void;
  endereco: Endereco;
  aoMudarEndereco(e: Endereco): void;
  /** Os campos do endereço que o cliente digitou (o CEP não escreve por cima deles); guardado pelo Finalizar entre os passos. */
  digitados?: MutableRefObject<Set<keyof Endereco>>;
  recebimento: FormularioDoRecebimento;
  aoMudarRecebimento(r: FormularioDoRecebimento): void;
  enderecoRetirada: string;
  aoContinuar(): void;
  aoVoltar?(): void;
  /** O frete do endereço (na entrega em casa), logo abaixo dele. */
  avisoDoFrete?: ReactNode;
  /** Na retirada: quem retira e o dia e o horário (guardado pelo Finalizar entre os passos). */
  retirada: FormularioDaRetirada;
  aoMudarRetirada(r: FormularioDaRetirada): void;
  /** Quem está encomendando (passo 1): é quem retira, se outra pessoa não for. */
  comprador: { nomeCompleto: string; whatsapp: string };
  /** O Horário de Funcionamento para Retirada (Configurações); sem ele, o horário é combinado com o buffet. */
  horarioDeRetirada?: HorarioDeFuncionamento;
  /** O relógio (os testes escolhem o dia). */
  agora?: () => Date;
}) {
  const { escolha, aoMudarEscolha, endereco, aoMudarEndereco, recebimento, aoMudarRecebimento, enderecoRetirada, aoContinuar, aoVoltar } = props;
  const { retirada, aoMudarRetirada, comprador, horarioDeRetirada } = props;
  const agora = props.agora ?? (() => new Date());
  const [tentou, setTentou] = useState(false);
  const idHorario = useId();
  const idOutraPessoa = useId();
  const idDia = useId();
  const idHora = useId();
  const retiradaLigada = enderecoRetirada.trim() !== '';
  const emCasa = escolha.tipo === 'entrega';
  // Na retirada, o endereço (e o ponto de referência) não entram na conta.
  const errosDoEnderecoAgora = () => (emCasa ? errosDoEndereco(endereco) : {});
  const errosDoRecebimentoAgora = () => (emCasa ? errosDoRecebimento(recebimento) : errosDoFormularioDaRetirada(retirada, horarioDeRetirada, agora()));
  const errosDoLugar = Object.fromEntries(Object.entries(tentou ? errosDoEnderecoAgora() : {}).map(([campo, texto]) => [campo, emTitulo(texto)])) as ReturnType<typeof errosDoEndereco>;
  const erros = tentou && emCasa ? errosDoRecebimento(recebimento) : {};
  const errosDaRetirada = tentou && !emCasa ? errosDoFormularioDaRetirada(retirada, horarioDeRetirada, agora()) : {};
  const mudar = (parte: Partial<FormularioDoRecebimento>) => aoMudarRecebimento({ ...recebimento, ...parte });
  const mudarRetirada = (parte: Partial<FormularioDaRetirada>) => aoMudarRetirada({ ...retirada, ...parte });
  const configurado = horarioConfigurado(horarioDeRetirada);
  const dias = configurado ? diasParaRetirada(horarioDeRetirada, agora()) : [];
  const horariosDoDia = dias.find((d) => d.data === retirada.data)?.horarios ?? [];

  function continuar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (Object.keys(errosDoEnderecoAgora()).length === 0 && Object.keys(errosDoRecebimentoAgora()).length === 0) aoContinuar();
  }

  return (
    <form onSubmit={continuar} noValidate className="cartao grid gap-5 p-5 sm:p-7">
      <div>
        <p className="sobretitulo">Passo 2 de 3</p>
        <h2 className="mt-1 text-xl font-semibold">Entrega</h2>
      </div>

      {retiradaLigada && (
        <Escolha
          rotulo="Como Receber"
          opcoes={[
            { valor: 'entrega', nome: 'Receber em Casa' },
            { valor: 'retirada', nome: 'Retirar no Local' },
          ]}
          escolhido={escolha.tipo}
          aoEscolher={(tipo) => tipo !== escolha.tipo && aoMudarEscolha({ tipo: tipo as TipoDeEntrega })}
        />
      )}

      {escolha.tipo === 'retirada' && (
        <div className="flex items-start gap-2.5 rounded-md border border-border/80 bg-muted/50 px-4 py-3 text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
          <div className="min-w-0">
            <p className="sobretitulo">Local de Retirada</p>
            <p className="mt-0.5 whitespace-pre-line">{enderecoRetirada.trim()}</p>
          </div>
        </div>
      )}

      {emCasa && (
        <div className={cn('grid gap-4', retiradaLigada && 'border-t border-border/80 pt-5')}>
          <h3 className="sobretitulo">Endereço de Entrega</h3>
          <CamposDoEndereco valor={endereco} aoMudar={aoMudarEndereco} erros={errosDoLugar} digitados={props.digitados} />
          {props.avisoDoFrete}
        </div>
      )}

      {!emCasa && (
        <div className="grid gap-4 border-t border-border/80 pt-5">
          <h3 className="sobretitulo">Responsável pela Retirada</h3>
          {!retirada.outraPessoa && (
            <p className="text-sm">
              <span className="font-semibold">{comprador.nomeCompleto.trim() || 'Você'}</span>
              {comprador.whatsapp && <span className="numeros text-muted-foreground"> · {comprador.whatsapp}</span>}
            </p>
          )}
          <CaixaDeSelecao
            id={idOutraPessoa}
            rotulo="Outra Pessoa Vai Retirar"
            classeDoContorno="w-fit items-center gap-3 font-medium"
            checked={retirada.outraPessoa}
            onChange={(e) => mudarRetirada({ outraPessoa: e.target.checked })}
          />
          {retirada.outraPessoa && (
            <>
              <Campo rotulo="Nome de Quem Vai Retirar" autoComplete="off" value={retirada.nome} onChange={(e) => mudarRetirada({ nome: e.target.value })} erro={errosDaRetirada.nome} />
              <Campo
                rotulo="Contato de Quem Vai Retirar"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="(11) 98765-4321"
                value={retirada.contato}
                onChange={(e) => mudarRetirada({ contato: mascararTelefone(e.target.value) })}
                erro={errosDaRetirada.contato}
              />
            </>
          )}
        </div>
      )}

      {!emCasa && (
        <div className="grid gap-4 border-t border-border/80 pt-5">
          <h3 className="sobretitulo">Horário da Retirada</h3>
          {!configurado ? (
            <p className="text-sm font-semibold">{TEXTO_COMBINAR_O_HORARIO}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={idDia}>Dia da Retirada</Label>
                <Seletor id={idDia} value={retirada.data} onChange={(e) => mudarRetirada({ data: e.target.value, hora: '' })} aria-invalid={errosDaRetirada.data ? true : undefined}>
                  <option value="">Escolha o Dia</option>
                  {dias.map((d) => (
                    <option key={d.data} value={d.data}>
                      {rotuloDoDia(d.data)}
                    </option>
                  ))}
                </Seletor>
                {errosDaRetirada.data && <p className="text-[13px] text-destructive">{errosDaRetirada.data}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={idHora}>Horário da Retirada</Label>
                <Seletor
                  id={idHora}
                  value={retirada.hora}
                  disabled={!retirada.data}
                  onChange={(e) => mudarRetirada({ hora: e.target.value })}
                  aria-invalid={errosDaRetirada.hora ? true : undefined}
                >
                  <option value="">Escolha o Horário</option>
                  {horariosDoDia.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Seletor>
                {errosDaRetirada.hora && <p className="text-[13px] text-destructive">{errosDaRetirada.hora}</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {emCasa && (
        <div className="grid gap-4 border-t border-border/80 pt-5">
          <div className="space-y-1.5">
            <Label htmlFor={idHorario}>Horário para Receber o Pedido</Label>
            <Seletor
              id={idHorario}
              value={recebimento.periodo}
              onChange={(e) => mudar({ periodo: e.target.value as PeriodoDoHorario | '' })}
              aria-invalid={erros.periodo ? true : undefined}
              aria-describedby={`${idHorario}-ajuda${erros.periodo ? ` ${idHorario}-erro` : ''}`}
            >
              <option value="">Escolha uma Opção</option>
              {PERIODOS_DO_HORARIO.map((p) => (
                <option key={p} value={p}>
                  {NOME_DO_PERIODO[p]}
                </option>
              ))}
            </Seletor>
            {erros.periodo && (
              <p id={`${idHorario}-erro`} className="text-[13px] text-destructive">
                {erros.periodo}
              </p>
            )}
            <p id={`${idHorario}-ajuda`} className="text-[13px] text-muted-foreground">
              É uma Preferência de Horário, Não uma Garantia.
            </p>
          </div>
          {recebimento.periodo === 'personalizado' && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <Campo rotulo="Horário Inicial" inputMode="numeric" placeholder="13:00" value={recebimento.de} onChange={(e) => mudar({ de: mascararHora(e.target.value) })} erro={erros.de} />
              <Campo rotulo="Horário Final" inputMode="numeric" placeholder="15:00" value={recebimento.ate} onChange={(e) => mudar({ ate: mascararHora(e.target.value) })} erro={erros.ate} />
            </div>
          )}
        </div>
      )}

      {emCasa && (
        <div className="grid gap-4 border-t border-border/80 pt-5">
          <h3 className="sobretitulo">Responsável pelo Recebimento</h3>
          <CaixaDeSelecao
            id={idOutraPessoa}
            rotulo="Outra Pessoa Vai Receber"
            classeDoContorno="w-fit items-center gap-3 font-medium"
            checked={recebimento.outraPessoa}
            onChange={(e) => mudar({ outraPessoa: e.target.checked })}
          />
          {recebimento.outraPessoa && (
            <>
              <Campo rotulo="Nome de Quem Vai Receber" autoComplete="off" value={recebimento.nome} onChange={(e) => mudar({ nome: e.target.value })} erro={erros.nome} />
              <Campo
                rotulo="Contato de Quem Vai Receber"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="(11) 98765-4321"
                value={recebimento.contato}
                onChange={(e) => mudar({ contato: mascararTelefone(e.target.value) })}
                erro={erros.contato}
              />
            </>
          )}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {aoVoltar ? (
          <Button variant="ghost" onClick={aoVoltar}>
            Voltar
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          Continuar
        </Button>
      </div>
    </form>
  );
}

/** Dois botões grandes, lado a lado (uma escolha só). */
function Escolha(props: { rotulo: string; opcoes: { valor: string; nome: string }[]; escolhido: string; aoEscolher(v: string): void }) {
  const { rotulo, opcoes, escolhido, aoEscolher } = props;
  const id = useId();
  return (
    <div className="grid gap-2">
      <p id={`${id}-rotulo`} className="text-sm font-medium">
        {rotulo}
      </p>
      <div role="radiogroup" aria-labelledby={`${id}-rotulo`} className="grid grid-cols-2 gap-2">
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
                'flex min-w-0 items-center justify-between gap-2 rounded-md border px-3.5 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              {o.nome}
              {ligada && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
