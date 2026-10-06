import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useReceitas } from '@/dados/consultas';
import { formatarReais } from '@/dominio/dinheiro';
import type { BlocoDaReceita, Receita as DadosDaReceita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';

const ESCALAS = [
  { valor: 0.5, rotulo: '½×' },
  { valor: 1, rotulo: '1×' },
  { valor: 2, rotulo: '2×' },
  { valor: 3, rotulo: '3×' },
];
const META = ['Produção', 'Validade', 'Descongelamento', 'Regeneração'];
const COLUNAS = ['Ingrediente', 'Qtd líquida', 'Un.', 'FC', 'Qtd bruta', 'Preço/kg', 'Custo'];

const numero = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
const celula = (v: string | number) => (typeof v === 'number' ? numero(v) : v);

/** `/adm/receitas/:id`: a receita da planilha com a escala escolhida. */
export function Receita() {
  const { id = '' } = useParams();
  const receitas = useReceitas();
  if (receitas.isLoading) return <Carregando />;
  const receita = receitas.data?.find((r) => r.id === id);
  if (!receita) return <Alerta className="mt-8">Receita não encontrada.</Alerta>;
  return <Ficha receita={receita} />;
}

function Ficha({ receita }: { receita: DadosDaReceita }) {
  const [escala, setEscala] = useState(1);
  return (
    <div className="mt-8 grid gap-4">
      <Link to="/adm/receitas" className="text-sm font-medium text-primary-forte underline-offset-4 hover:underline print:hidden">
        ← Receitas
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{receita.titulo}</h1>
          <p className="sobretitulo mt-1">{receita.categoria}</p>
        </div>
        <Button type="button" variant="ghost" className="print:hidden" onClick={() => window.print()}>
          Imprimir
        </Button>
      </div>
      <div role="group" aria-label="Escala da receita" className="flex gap-2 print:hidden">
        {ESCALAS.map((e) => (
          <button
            key={e.valor}
            type="button"
            aria-pressed={escala === e.valor}
            onClick={() => setEscala(e.valor)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              escala === e.valor ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card',
            )}
          >
            {e.rotulo}
          </button>
        ))}
      </div>
      {receita.blocos.map((b, i) => (
        <Bloco key={`${b.nome}-${i}`} bloco={b} escala={escala} />
      ))}
    </div>
  );
}

function Bloco({ bloco, escala }: { bloco: BlocoDaReceita; escala: number }) {
  const meta = META.filter((k) => bloco.meta[k]?.trim());
  return (
    <section aria-label={bloco.nome} className="cartao grid gap-4 p-5 print:break-inside-avoid">
      <h2 className="text-lg font-semibold">{bloco.nome}</h2>
      {meta.length > 0 && (
        <dl className="grid gap-1 text-sm">
          {meta.map((k) => (
            <div key={k} className="flex flex-wrap gap-x-2">
              <dt className="sobretitulo">{k}</dt>
              <dd>{bloco.meta[k]}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border/80 text-left">
              {COLUNAS.map((c, i) => (
                <th key={c} scope="col" className={cn('sobretitulo whitespace-nowrap py-2 pr-3 font-semibold', i > 0 && i !== 2 && 'text-right')}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bloco.ingredientes.map(([nome, liquida, un, fc, bruta, precoKg, custo], i) => (
              <tr key={i} className="border-b border-border/50 last:border-0">
                <td className="py-2 pr-3">{nome}</td>
                <td className="numeros py-2 pr-3 text-right">{numero(liquida * escala)}</td>
                <td className="py-2 pr-3">{un}</td>
                <td className="numeros py-2 pr-3 text-right">{numero(fc)}</td>
                <td className="numeros py-2 pr-3 text-right">{numero(bruta * escala)}</td>
                <td className="numeros py-2 pr-3 text-right">{formatarReais(precoKg)}</td>
                <td className="numeros py-2 text-right">{formatarReais(custo * escala)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex items-baseline justify-between gap-4 font-semibold">
        <span>Total</span>
        <span className="numeros">{formatarReais(bloco.total * escala)}</span>
      </p>
      {escala === 1 && bloco.resumo.length > 0 && (
        <dl className="grid gap-1 border-t border-border/80 pt-3 text-sm">
          {bloco.resumo.map((linha, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{celula(linha[0])}</dt>
              <dd className="numeros">{linha.slice(1).map(celula).join(' · ')}</dd>
            </div>
          ))}
        </dl>
      )}
      {bloco.passos.length > 0 && (
        <div>
          <h3 className="sobretitulo mb-2">Modo de preparo</h3>
          <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
            {bloco.passos.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        </div>
      )}
      {bloco.observacoes.length > 0 && (
        <div>
          <h3 className="sobretitulo mb-2">Observações</h3>
          <ul className="grid list-disc gap-1.5 pl-5 text-sm">
            {bloco.observacoes.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
