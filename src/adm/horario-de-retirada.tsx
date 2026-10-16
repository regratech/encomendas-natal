import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Alerta } from '@/componentes/pagina';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { mascararHora } from '@/dominio/recebimento';
import {
  errosDoHorarioDeFuncionamento,
  HORARIO_VAZIO,
  horarioConfigurado,
  INTERVALOS_DA_RETIRADA,
  NOMES_DOS_DIAS,
  TEXTO_COMBINAR_O_HORARIO,
  type HorarioDeFuncionamento,
} from '@/dominio/retirada';
import { cn } from '@/lib/utils';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao-de-configuracao';

export const TITULO_DO_HORARIO_DE_RETIRADA = 'Horário de Funcionamento para Retirada';

/**
 * Configurações › Horário de Funcionamento para Retirada (16/10/2026): por dia da semana, aberto ou fechado e das tantas
 * às tantas, e o intervalo entre os horários que o cliente pode escolher. Nada vem preenchido de fábrica: enquanto
 * nenhum dia estiver aberto, a retirada fica "Combinar o Horário com o Buffet".
 */
export function SecaoHorarioDeRetirada() {
  const atual = useConfiguracao();
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const [horario, setHorario] = useState<HorarioDeFuncionamento>(HORARIO_VAZIO);
  const [erros, setErros] = useState<string[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useMutation({
    // o resto da configuração é relido na hora de gravar (outra parte pode ter acabado de ser salva)
    mutationFn: async (h: HorarioDeFuncionamento) => configuracao.salvar({ ...(await configuracao.obter()), horarioDeRetirada: h }),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });

  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    if (atual.data.horarioDeRetirada) setHorario(atual.data.horarioDeRetirada);
  }, [atual.data]);

  const guardado = atual.data?.horarioDeRetirada;
  const mudarDia = (i: number, parte: Partial<HorarioDeFuncionamento['dias'][number]>) => {
    setHorario((h) => ({ ...h, dias: h.dias.map((d, n) => (n === i ? { ...d, ...parte } : d)) }));
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // dia fechado não guarda horas
    const limpo: HorarioDeFuncionamento = { ...horario, dias: horario.dias.map((d) => (d.aberto ? d : { aberto: false, inicio: '', fim: '' })) };
    const problemas = errosDoHorarioDeFuncionamento(limpo);
    setErros(problemas);
    if (!problemas.length) salvar.mutate(limpo);
  }

  return (
    <SecaoDeConfiguracao titulo={TITULO_DO_HORARIO_DE_RETIRADA} icone={Clock} descricao="Os Dias e os Horários em que o Cliente Pode Retirar o Pedido no Local.">
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao>
            {!horarioConfigurado(guardado) && (
              <p role="note" aria-label="Sem Horário Configurado" className="rounded-md border border-dashed border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
                Nenhum Horário Configurado Ainda. Enquanto Isso, na Retirada o Cliente Vê &quot;{TEXTO_COMBINAR_O_HORARIO}&quot;. Marque os Dias Abertos e
                Informe o Início e o Fim.
              </p>
            )}
            <ul className="grid gap-2">
              {NOMES_DOS_DIAS.map((nome, i) => {
                const d = horario.dias[i];
                return (
                  <li key={nome} aria-label={nome} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md border border-border/70 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                    <CaixaDeSelecao rotulo={nome} classeDoContorno="items-center font-medium" checked={d.aberto} onChange={(e) => mudarDia(i, { aberto: e.target.checked })} />
                    {d.aberto ? (
                      <span className="col-span-2 flex items-center gap-2 sm:col-span-1">
                        <Input
                          aria-label={`${nome}: Início`}
                          inputMode="numeric"
                          placeholder="09:00"
                          className="numeros h-9 w-24"
                          value={d.inicio}
                          onChange={(e) => mudarDia(i, { inicio: mascararHora(e.target.value) })}
                        />
                        <span className="text-sm text-muted-foreground">às</span>
                        <Input
                          aria-label={`${nome}: Fim`}
                          inputMode="numeric"
                          placeholder="18:00"
                          className="numeros h-9 w-24"
                          value={d.fim}
                          onChange={(e) => mudarDia(i, { fim: mascararHora(e.target.value) })}
                        />
                      </span>
                    ) : (
                      <span className={cn('text-right text-sm text-muted-foreground sm:text-left')}>Fechado</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor={`${id}-intervalo`}>Intervalo entre os Horários</Label>
              <Seletor
                id={`${id}-intervalo`}
                value={String(horario.intervaloMinutos)}
                onChange={(e) => {
                  setHorario((h) => ({ ...h, intervaloMinutos: Number(e.target.value) }));
                  setSalvo(false);
                }}
              >
                {INTERVALOS_DA_RETIRADA.map((n) => (
                  <option key={n} value={n}>
                    {n === 60 ? 'A Cada 1 Hora' : `A Cada ${n} Minutos`}
                  </option>
                ))}
              </Seletor>
            </div>
            {erros.length > 0 && (
              <Alerta className="mb-0">
                {erros.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </Alerta>
            )}
            {salvar.isError && <Alerta className="mb-0">Não Foi Possível Salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar Horário" salvo={salvo} desabilitado={salvar.isPending || atual.isLoading} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
