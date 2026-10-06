import { Check, Printer } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { usePrecos, useReceitas } from '@/dados/consultas';
import { calcularReceita, type PreparoCalculado, type TabelaDePrecos } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import type { Receita as DadosDaReceita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { PassoAPasso } from './passo-a-passo';
import { TabelaDeIngredientes } from './tabela-de-ingredientes';

const ESCALAS = [
  { valor: 0.5, rotulo: '½×' },
  { valor: 1, rotulo: '1×' },
  { valor: 2, rotulo: '2×' },
  { valor: 3, rotulo: '3×' },
];
const META = ['Produção', 'Validade', 'Descongelamento', 'Regeneração'];
/** Preparos com até tantos ingredientes não se partem na impressão. */
const PEQUENO = 8;

const numero = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);

/** `/adm/receitas/:id`: a receita com a conta pela tabela de preços, a escala e o passo a passo. */
export function Receita() {
  const { id = '' } = useParams();
  const receitas = useReceitas();
  const precos = usePrecos();
  if (receitas.isLoading || precos.isLoading) return <Carregando />;
  if (receitas.isError || precos.isError) return <Alerta className="mt-8">Não foi possível carregar a receita.</Alerta>;
  const receita = receitas.data?.find((r) => r.id === id);
  if (!receita || !precos.data) return <Alerta className="mt-8">Receita não encontrada.</Alerta>;
  return <Ficha receita={receita} precos={precos.data} />;
}

function Ficha({ receita, precos }: { receita: DadosDaReceita; precos: TabelaDePrecos }) {
  const [escala, setEscala] = useState(1);
  const preparos = calcularReceita(receita, precos);
  const principal = preparos[0];
  const nomes = receita.blocos.map((b) => b.nome);

  return (
    <div className="mt-8 grid gap-5">
      <Link to="/adm/receitas" className="w-fit text-sm font-medium text-primary-forte underline-offset-4 hover:underline print:hidden">
        ← Receitas
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="sobretitulo">{receita.categoria}</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-tight sm:text-[30px]">{receita.titulo}</h1>
        </div>
        <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
          <Printer aria-hidden />
          Imprimir
        </Button>
      </div>

      {principal && (
        <section aria-label="Números da receita" className="cartao grid grid-cols-3 divide-x divide-border/70 p-5">
          <Numero rotulo="Rendimento">{numero(principal.peso * escala)} g</Numero>
          <Numero rotulo="Custo total" destaque>
            {formatarReais(principal.total * escala)}
          </Numero>
          <Numero rotulo="Custo por kg">{formatarReais(principal.custoPorKg)}</Numero>
        </section>
      )}

      <div className="grid gap-2 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <span className="sobretitulo" id="rotulo-escala">
            Escala
          </span>
          <div role="group" aria-labelledby="rotulo-escala" className="flex gap-1.5">
            {ESCALAS.map((e) => (
              <button
                key={e.valor}
                type="button"
                aria-pressed={escala === e.valor}
                onClick={() => setEscala(e.valor)}
                className={cn(
                  'numeros min-w-[3rem] rounded-full border px-3 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  escala === e.valor ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card',
                )}
              >
                {e.rotulo}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[13px] text-muted-foreground">Multiplica quantidades e custos para produzir mais. Não muda preços.</p>
        {escala !== 1 && <p className="text-[13px] font-medium text-accent-foreground">Para editar, volte à escala 1×.</p>}
      </div>

      {receita.blocos.map((b, i) => (
        <Preparo key={`${b.nome}-${i}`} receita={receita} indice={i} preparo={preparos[i]} nomes={nomes} escala={escala} />
      ))}
    </div>
  );
}

function Numero({ rotulo, destaque, children }: { rotulo: string; destaque?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 px-2 text-center first:pl-0 last:pr-0 sm:px-4">
      <p className="sobretitulo">{rotulo}</p>
      <p className={cn('numeros mt-1 font-titulo text-[17px] font-semibold sm:text-[22px]', destaque && 'text-primary-forte')}>{children}</p>
    </div>
  );
}

interface PreparoProps {
  receita: DadosDaReceita;
  indice: number;
  preparo: PreparoCalculado;
  nomes: string[];
  escala: number;
}

function Preparo({ receita, indice, preparo, nomes, escala }: PreparoProps) {
  const bloco = receita.blocos[indice];
  const [salvo, setSalvo] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(relogio.current), []);
  /** Mostra "Salvo" por 2 s (cada nova gravação recomeça a contagem). */
  function marcarSalvo() {
    setSalvo(true);
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => setSalvo(false), 2000);
  }
  const meta = META.filter((k) => bloco.meta[k]?.trim());

  return (
    <section aria-label={bloco.nome} className={cn('cartao grid gap-5 p-5 sm:p-6', bloco.ingredientes.length <= PEQUENO && 'print:break-inside-avoid')}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold leading-snug">{bloco.nome}</h2>
        {salvo && (
          <span role="status" className="flex items-center gap-1 text-[12px] text-muted-foreground print:hidden">
            <Check className="h-3.5 w-3.5 text-primary" aria-hidden />
            Salvo
          </span>
        )}
      </div>
      {meta.length > 0 && (
        <ul className="-mt-2 flex flex-wrap gap-1.5">
          {meta.map((k) => (
            <li key={k} className="rounded-full bg-muted px-3 py-1 text-[12px]">
              <span className="font-semibold">{k}</span> <span className="text-muted-foreground">{bloco.meta[k]}</span>
            </li>
          ))}
        </ul>
      )}
      <TabelaDeIngredientes preparo={preparo} nomesDosPreparos={nomes} escala={escala} aoSalvar={marcarSalvo} />
      <PassoAPasso receita={receita} indice={indice} editavel={escala === 1} />
      {bloco.observacoes.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="sobretitulo">Observações</h3>
          <ul className="grid list-disc gap-1 pl-4 text-[13px] text-muted-foreground">
            {bloco.observacoes.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
