import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { invalidarCustos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { precoPeloCusto, type LinhaCalculada, type PreparoCalculado } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import { cn } from '@/lib/utils';

const COLUNAS = ['Ingrediente', 'Qtd líquida', 'Un.', 'FC', 'Qtd bruta', 'Preço/kg', 'Custo'];

const quantidade = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
/** Dinheiro para dentro do campo: duas casas, vírgula e sem separador de milhar (para ler de volta sem erro). */
const dinheiroNoCampo = (n: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(n);

/** Número digitado (aceita vírgula); texto vazio ou inválido vira `null`. */
function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!t || Number.isNaN(Number(t))) return null;
  return Number(t);
}

/** Campo de dinheiro discreto na tabela: só salva ao sair, se o texto mudou e o valor é válido (≥ 0). */
function CampoDeDinheiro({ rotulo, valor, aoSalvar }: { rotulo: string; valor: number; aoSalvar(n: number): void }) {
  const inicial = dinheiroNoCampo(valor);
  const [texto, setTexto] = useState(inicial);
  const [invalido, setInvalido] = useState(false);

  function sair() {
    if (texto.trim() === inicial) return setInvalido(false);
    const n = lerNumero(texto);
    if (n === null || n < 0) return setInvalido(true);
    setInvalido(false);
    aoSalvar(n);
  }

  return (
    <span className="relative inline-flex">
      <span aria-hidden className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-fraca print:hidden">
        R$
      </span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={rotulo}
        aria-invalid={invalido || undefined}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={sair}
        className="campo-caixa numeros h-8 w-[6.5rem] pl-7 pr-2 text-right text-[13px] print:h-auto print:border-0 print:p-0 print:shadow-none"
      />
    </span>
  );
}

interface Props {
  preparo: PreparoCalculado;
  /** Nome de cada preparo da receita, pelo índice (para as linhas ligadas). */
  nomesDosPreparos: string[];
  escala: number;
  aoSalvar(): void;
}

/** Ingredientes de um preparo; na escala 1×, Preço/kg e Custo das linhas próprias são editáveis (tabela de preços global). */
export function TabelaDeIngredientes({ preparo, nomesDosPreparos, escala, aoSalvar }: Props) {
  const { precos } = useRepositorios();
  const consultas = useQueryClient();
  const definir = useMutation({
    mutationFn: ({ nome, precoKg }: { nome: string; precoKg: number }) => precos.definir(nome, precoKg),
    onSuccess: () => {
      invalidarCustos(consultas);
      aoSalvar();
    },
  });
  const editavel = (l: LinhaCalculada) => escala === 1 && l.preparo === null;

  return (
    <div className="grid gap-4">
      <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
        <table className="w-full min-w-[42rem] text-[13.5px]">
          <thead>
            <tr className="border-b border-border/80 text-left">
              {COLUNAS.map((c, i) => (
                <th key={c} scope="col" className={cn('sobretitulo whitespace-nowrap px-2 pb-2 font-semibold first:pl-0 last:pr-0', i > 0 && i !== 2 && 'text-right')}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preparo.linhas.map((l, i) => (
              <tr key={i} className="even:bg-muted/40">
                <td className="px-2 py-2 first:pl-0">
                  <span className="block">{l.nome}</span>
                  {l.preparo !== null && <span className="block text-[12px] text-muted-foreground">do preparo {nomesDosPreparos[l.preparo]}</span>}
                </td>
                <td className="numeros px-2 py-2 text-right">{quantidade(l.qtdLiquida * escala)}</td>
                <td className="px-2 py-2 text-muted-foreground">{l.unidade}</td>
                <td className="numeros px-2 py-2 text-right text-muted-foreground">{quantidade(l.fc)}</td>
                <td className="numeros px-2 py-2 text-right">{quantidade(l.qtdBruta * escala)}</td>
                <td className="numeros whitespace-nowrap px-2 py-1.5 text-right">
                  {editavel(l) ? (
                    <CampoDeDinheiro
                      key={`kg-${l.precoKg}`}
                      rotulo={`Preço/kg de ${l.nome}`}
                      valor={l.precoKg}
                      aoSalvar={(n) => definir.mutate({ nome: l.nome, precoKg: n })}
                    />
                  ) : (
                    formatarReais(l.precoKg)
                  )}
                </td>
                <td className="numeros whitespace-nowrap py-1.5 pl-2 text-right">
                  {editavel(l) && l.qtdBruta > 0 ? (
                    <CampoDeDinheiro
                      key={`custo-${l.custo}`}
                      rotulo={`Custo de ${l.nome}`}
                      valor={l.custo}
                      aoSalvar={(n) => definir.mutate({ nome: l.nome, precoKg: precoPeloCusto(n, l.qtdBruta) })}
                    />
                  ) : (
                    formatarReais(l.custo * escala)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {definir.isError && <Alerta>Não foi possível salvar.</Alerta>}
      <dl className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-border/80 pt-4">
        <div>
          <dt className="sobretitulo">Custo por kg</dt>
          <dd className="numeros mt-0.5 text-muted-foreground">{formatarReais(preparo.custoPorKg)}</dd>
        </div>
        <div className="text-right">
          <dt className="sobretitulo">Total do preparo</dt>
          <dd className="numeros font-titulo text-xl font-semibold text-primary-forte">{formatarReais(preparo.total * escala)}</dd>
        </div>
      </dl>
    </div>
  );
}
