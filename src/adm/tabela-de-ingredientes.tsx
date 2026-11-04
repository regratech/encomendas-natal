import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { invalidarCustos } from '@/dados/consultas';
import { invalidarEstoque, useInsumos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { precoPeloCusto, type LinhaCalculada, type PreparoCalculado } from '@/dominio/custos';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { insumoSemUso } from '@/dominio/insumos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';

const COLUNAS = ['Ingrediente', 'Qtd líquida', 'Un.', 'FC', 'Qtd bruta', 'Preço/kg', 'Custo'];

/**
 * Célula da tabela. No celular cada linha vira um bloco (nome em cima, números embaixo) e cada célula mostra o nome da
 * coluna (`data-rotulo`) por cima do valor; da largura média em diante (e na impressão) volta a ser tabela.
 */
const CELULA =
  'min-w-0 align-middle before:mb-1 before:block before:text-[10.5px] before:font-semibold before:uppercase before:tracking-[0.08em] before:text-fraca before:content-[attr(data-rotulo)] md:px-2 md:py-2.5 md:before:content-none print:before:content-none';
const NUMERO = 'numeros md:text-right';

const quantidade = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
/** Dinheiro para dentro do campo: duas casas, vírgula e sem separador de milhar (para ler de volta sem erro). */
const dinheiroNoCampo = (n: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(n);

/** Campo de dinheiro na tabela: só salva ao sair, se o texto mudou e o valor é válido (≥ 0). */
function CampoDeDinheiro({ rotulo, valor, aoSalvar }: { rotulo: string; valor: number; aoSalvar(n: number): void }) {
  const inicial = dinheiroNoCampo(valor);
  const [texto, setTexto] = useState(inicial);
  const [invalido, setInvalido] = useState(false);

  function sair() {
    if (texto.trim() === inicial) return setInvalido(false);
    const n = lerNumero(texto);
    if (n === null || n < 0) return setInvalido(true);
    setInvalido(false);
    if (Math.abs(n - valor) < 0.005) return; // mesmo valor digitado de novo: não grava preço novo
    aoSalvar(n);
  }

  return (
    <span className="relative inline-flex">
      <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-fraca print:hidden">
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
        className="campo-caixa numeros h-9 w-[7rem] pl-8 pr-2.5 text-right text-[13.5px] md:h-8 md:w-[6.5rem] md:pl-7 md:pr-2 md:text-[13px] print:h-auto print:border-0 print:p-0 print:shadow-none"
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
  // o aviso do ingrediente marcado como "Não uso" (pedido da dona de 03/11/2026): ele não entra na lista de compras
  const insumos = useInsumos();
  const cadastro = insumos.data ?? [];
  const definir = useMutation({
    mutationFn: ({ nome, precoKg }: { nome: string; precoKg: number }) => precos.definir(nome, precoKg),
    onSuccess: () => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas); // o preço editado aqui é o do insumo
      aoSalvar();
    },
  });
  const editavel = (l: LinhaCalculada) => escala === 1 && l.preparo === null;

  return (
    <div className="grid gap-4">
      <div className="md:-mx-7 md:overflow-x-auto md:px-7 print:mx-0 print:overflow-visible print:px-0">
        <table className="block w-full text-[13.5px] md:table md:min-w-[40rem] print:table">
          <thead className="sr-only md:not-sr-only print:not-sr-only">
            <tr className="border-b border-border text-left">
              {COLUNAS.map((c, i) => (
                <th
                  key={c}
                  scope="col"
                  className={cn('sobretitulo whitespace-nowrap px-2 pb-2.5 font-semibold first:pl-0 last:pr-0', i > 0 && i !== 2 && 'text-right')}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="block md:table-row-group print:table-row-group">
            {preparo.linhas.map((l, i) => (
              <tr
                key={i}
                className="grid grid-cols-4 gap-x-3 gap-y-2.5 border-b border-border/60 py-3.5 first:pt-0 last:border-b-0 md:table-row md:py-0 md:first:pt-0 md:last:border-b-0 print:table-row"
              >
                <td className="col-span-4 font-medium md:px-2 md:py-2.5 md:pl-0 md:font-normal">
                  <span className="block leading-snug">{emFrase(l.nome)}</span>
                  {l.preparo !== null && (
                    <span className="block text-[12px] font-normal text-muted-foreground">Do preparo {emFrase(nomesDosPreparos[l.preparo])}</span>
                  )}
                  {insumoSemUso(cadastro, l.nome) && (
                    <span className="block text-[12px] font-normal text-destructive">Este insumo está marcado como "Não uso" e não entra na lista de compras.</span>
                  )}
                </td>
                <td data-rotulo="Líquida" className={cn(CELULA, NUMERO)}>
                  {l.qtdLiquida === null ? '' : quantidade(l.qtdLiquida * escala)}
                </td>
                <td data-rotulo="Un." className={cn(CELULA, 'text-muted-foreground')}>
                  {l.unidade}
                </td>
                <td data-rotulo="FC" className={cn(CELULA, NUMERO, 'text-muted-foreground')}>
                  {quantidade(l.fc)}
                </td>
                <td data-rotulo="Bruta" className={cn(CELULA, NUMERO)}>
                  {quantidade(l.qtdBruta * escala)}
                </td>
                <td data-rotulo="Preço/kg" className={cn(CELULA, NUMERO, 'col-span-2 whitespace-nowrap md:py-1.5')}>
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
                <td
                  data-rotulo="Custo"
                  className={cn(CELULA, NUMERO, 'col-span-2 whitespace-nowrap text-right font-semibold md:py-1.5 md:pr-0 md:font-normal')}
                >
                  {editavel(l) && l.qtdBruta > 0 ? (
                    <CampoDeDinheiro
                      key={`custo-${l.custo}`}
                      rotulo={`Custo de ${l.nome}`}
                      valor={l.custo}
                      aoSalvar={(n) => definir.mutate({ nome: l.nome, precoKg: precoPeloCusto(n, l.qtdBruta, l.unidade) })}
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
      <dl className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-md bg-accent/60 px-4 py-3">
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
