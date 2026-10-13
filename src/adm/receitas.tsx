import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Input } from '@/componentes/ui/input';
import { usePrecos, useReceitas } from '@/dados/consultas';
import { calcularReceita, type TabelaDePrecos } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import type { Receita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const PILULA =
  'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/adm/receitas`: busca por nome ou ingrediente, atalhos de categoria e as receitas agrupadas por categoria, com o custo calculado. */
export function Receitas() {
  const receitas = useReceitas();
  const precos = usePrecos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);

  const todas = receitas.data ?? [];
  const categorias = todas.map((r) => r.categoria).filter((c, i, a) => a.indexOf(c) === i);
  const termo = semAcento(busca.trim());
  const visiveis = todas.filter(
    (r) =>
      (!categoria || r.categoria === categoria) &&
      (!termo || semAcento(r.titulo).includes(termo) || r.blocos.some((b) => b.ingredientes.some((i) => semAcento(i[0]).includes(termo)))),
  );
  const grupos = categorias
    .map((c) => ({ categoria: c, receitas: visiveis.filter((r) => r.categoria === c) }))
    .filter((g) => g.receitas.length > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo="Receitas" />
      {(receitas.isError || precos.isError) && <Alerta>Não foi possível carregar as receitas.</Alerta>}
      {(receitas.isLoading || precos.isLoading) && <Carregando />}
      {receitas.data && precos.data && (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
            <Input
              type="search"
              aria-label="Buscar receita"
              placeholder="Receita ou ingrediente"
              className="pl-10"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <nav aria-label="Categorias" className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {[null, ...categorias].map((c) => (
              <button
                key={c ?? 'todas'}
                type="button"
                aria-pressed={categoria === c}
                onClick={() => setCategoria(c)}
                className={cn(PILULA, categoria === c ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card text-muted-foreground')}
              >
                {c ?? 'Todas'}
              </button>
            ))}
          </nav>
          {grupos.length === 0 ? (
            <p className="py-10 text-center text-muted-foreground">Nenhuma receita encontrada.</p>
          ) : (
            grupos.map((g) => <Grupo key={g.categoria} categoria={g.categoria} receitas={g.receitas} precos={precos.data} />)
          )}
        </>
      )}
    </div>
  );
}

/** Uma categoria: título discreto e as receitas numa folha só, uma por linha (nome à esquerda, custo à direita). */
function Grupo({ categoria, receitas, precos }: { categoria: string; receitas: Receita[]; precos: TabelaDePrecos }) {
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3 flex items-baseline gap-2">
        {categoria}
        <span className="numeros font-medium tracking-normal">{receitas.length}</span>
      </h2>
      <ul className="cartao overflow-hidden">
        {receitas.map((r) => {
          const principal = calcularReceita(r, precos)[0];
          return (
            <li key={r.id} className="border-t border-border/60 first:border-t-0">
              <Link
                to={`/adm/receitas/${r.id}`}
                className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-snug">{r.titulo}</span>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">
                    {r.blocos.length} {r.blocos.length === 1 ? 'preparo' : 'preparos'}
                  </span>
                </span>
                <span className="numeros flex shrink-0 flex-col items-end text-right leading-tight">
                  <span className="font-semibold">{formatarReais(principal?.total ?? 0)}</span>
                  {principal && principal.custoPorKg > 0 && (
                    <span className="mt-1 text-[12px] text-fraca">{formatarReais(principal.custoPorKg)}/kg</span>
                  )}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
