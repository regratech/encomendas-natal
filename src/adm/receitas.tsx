import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Input } from '@/componentes/ui/input';
import { usePrecos, useReceitas } from '@/dados/consultas';
import { calcularReceita } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import { cn } from '@/lib/utils';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const PILULA = 'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/adm/receitas`: busca por nome ou ingrediente, atalhos de categoria e as receitas em cartões com o custo calculado. */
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

  return (
    <>
      <Cabecalho titulo="Receitas" />
      {(receitas.isError || precos.isError) && <Alerta>Não foi possível carregar as receitas.</Alerta>}
      {(receitas.isLoading || precos.isLoading) && <Carregando />}
      {receitas.data && precos.data && (
        <>
          <div className="relative mb-4 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label="Buscar receita" placeholder="Receita ou ingrediente" className="pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <nav aria-label="Categorias" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {[null, ...categorias].map((c) => (
              <button
                key={c ?? 'todas'}
                type="button"
                aria-pressed={categoria === c}
                onClick={() => setCategoria(c)}
                className={cn(PILULA, categoria === c ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card')}
              >
                {c ?? 'Todas'}
              </button>
            ))}
          </nav>
          {visiveis.length === 0 ? (
            <p className="py-8 text-muted-foreground">Nenhuma receita encontrada.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {visiveis.map((r) => (
                <li key={r.id}>
                  <Link
                    to={`/adm/receitas/${r.id}`}
                    className="cartao group flex h-full flex-col gap-1 p-5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="sobretitulo">{r.categoria}</span>
                    <span className="font-titulo text-[17px] font-semibold leading-snug">{r.titulo}</span>
                    <span className="min-h-3 flex-1" aria-hidden />
                    <span className="flex items-center justify-between gap-3 border-t border-border/60 pt-3 text-[13px] text-muted-foreground">
                      <span>
                        {r.blocos.length} {r.blocos.length === 1 ? 'preparo' : 'preparos'}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="numeros font-semibold text-foreground">{formatarReais(calcularReceita(r, precos.data)[0]?.total ?? 0)}</span>
                        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
