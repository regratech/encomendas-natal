import { Power } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSalvarConfiguracao } from '@/adm/usar-salvar-configuracao';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { useConfiguracao } from '@/dados/consultas';
import { mascararHora } from '@/dominio/recebimento';
import { NOMES_DOS_DIAS, type DiaDeFuncionamento } from '@/dominio/retirada';
import { errosDaVitrineAberta, ORDEM_DOS_DIAS_DA_SEMANA, VITRINE_ABERTA_PADRAO, vitrineAbertaDe, type VitrineAberta } from '@/dominio/vitrine-aberta';
import { cn } from '@/lib/utils';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao-de-configuracao';

export const TITULO_DA_VITRINE_ABERTA = 'Vitrine aberta';

/**
 * Configurações › Informações do buffet › Vitrine aberta (06/11/2026): a chave manual (a vitrine ligada ou desligada a
 * qualquer hora) e o horário automático, ligado ou não: por dia da semana (a semana começa na segunda), aberta ou
 * fechada e das tantas às tantas, no horário de São Paulo. Os dias seguem o mesmo jeito do horário de retirada.
 */
export function SecaoVitrineAberta() {
  const atual = useConfiguracao();
  const [vitrine, setVitrine] = useState<VitrineAberta>(VITRINE_ABERTA_PADRAO);
  const [erros, setErros] = useState<string[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo mudado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setVitrine(vitrineAbertaDe(atual.data.vitrineAberta));
  }, [atual.data]);

  const mudar = (parte: Partial<VitrineAberta>) => {
    setVitrine((v) => ({ ...v, ...parte }));
    setErros([]);
    setSalvo(false);
  };
  const mudarDia = (i: number, parte: Partial<DiaDeFuncionamento>) => {
    setVitrine((v) => ({ ...v, dias: v.dias.map((d, n) => (n === i ? { ...d, ...parte } : d)) }));
    setErros([]);
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // dia fechado não guarda horas
    const limpa: VitrineAberta = { ...vitrine, dias: vitrine.dias.map((d) => (d.aberto ? d : { aberto: false, inicio: '', fim: '' })) };
    const problemas = errosDaVitrineAberta(limpa);
    setErros(problemas);
    if (!problemas.length) salvar.mutate({ vitrineAberta: limpa });
  }

  // o botão liga e desliga na hora (09/11/2026): grava só `ligada` sobre o que está guardado (o horário sendo mudado
  // aqui fica para o Salvar); se não gravar, o botão volta
  const ligar = useSalvarConfiguracao(() => undefined);
  function alternar() {
    const ligada = !vitrine.ligada;
    setVitrine((v) => ({ ...v, ligada }));
    ligar.mutate((guardada) => ({ vitrineAberta: { ...vitrineAbertaDe(guardada.vitrineAberta), ligada } }), {
      onError: () => setVitrine((v) => ({ ...v, ligada: !ligada })),
    });
  }

  return (
    <SecaoDeConfiguracao titulo={TITULO_DA_VITRINE_ABERTA} icone={Power}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao>
            <Button
              type="button"
              variant="outline"
              aria-pressed={vitrine.ligada}
              data-vitrine-ligada={vitrine.ligada}
              disabled={ligar.isPending || !atual.data}
              onClick={alternar}
              className={cn('w-fit', vitrine.ligada ? 'border-success/40 bg-success-suave text-success hover:bg-success-suave' : 'text-muted-foreground')}
            >
              <Power aria-hidden />
              <span className="sr-only">Vitrine </span>
              {vitrine.ligada ? 'Ligada' : 'Desligada'}
            </Button>
            <CaixaDeSelecao
              rotulo="Abrir e fechar sozinha pelo horário"
              classeDoContorno="font-medium"
              checked={vitrine.automatico}
              onChange={(e) => mudar({ automatico: e.target.checked })}
            />
            {vitrine.automatico && (
              <ul className="grid gap-2" aria-label="Horário da vitrine">
                {ORDEM_DOS_DIAS_DA_SEMANA.map((i) => {
                  const nome = NOMES_DOS_DIAS[i];
                  const d = vitrine.dias[i];
                  return (
                    <li key={nome} aria-label={nome} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md border border-border/70 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                      <CaixaDeSelecao rotulo={nome} classeDoContorno="items-center font-medium" checked={d.aberto} onChange={(e) => mudarDia(i, { aberto: e.target.checked })} />
                      {d.aberto ? (
                        <span className="col-span-2 flex items-center gap-2 sm:col-span-1">
                          <Input
                            aria-label={`${nome}: início`}
                            inputMode="numeric"
                            placeholder="09:00"
                            className="numeros h-9 w-24"
                            value={d.inicio}
                            onChange={(e) => mudarDia(i, { inicio: mascararHora(e.target.value) })}
                          />
                          <span className="text-sm text-muted-foreground">às</span>
                          <Input
                            aria-label={`${nome}: fim`}
                            inputMode="numeric"
                            placeholder="18:00"
                            className="numeros h-9 w-24"
                            value={d.fim}
                            onChange={(e) => mudarDia(i, { fim: mascararHora(e.target.value) })}
                          />
                        </span>
                      ) : (
                        <span className="text-right text-sm text-muted-foreground sm:text-left">Fechado</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {erros.length > 0 && (
              <Alerta className="mb-0">
                {erros.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </Alerta>
            )}
            {(salvar.isError || ligar.isError) && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar vitrine" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
