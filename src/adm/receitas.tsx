import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Input } from '@/componentes/ui/input';
import { useReceitas } from '@/dados/consultas';
import { cn } from '@/lib/utils';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const PILULA = 'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/adm/receitas`: busca por nome ou ingrediente, atalhos de categoria e a lista de receitas. */
export function Receitas() {
  const receitas = useReceitas();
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
      {receitas.isError && <Alerta>Não foi possível carregar as receitas.</Alerta>}
      {receitas.isLoading && <Carregando />}
      {receitas.data && (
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
            <ul className="grid gap-3 md:grid-cols-2">
              {visiveis.map((r) => (
                <li key={r.id}>
                  <Link
                    to={`/adm/receitas/${r.id}`}
                    className="cartao flex items-center justify-between gap-4 p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.titulo}</span>
                      <span className="sobretitulo mt-1 block">{r.categoria}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                      {r.blocos.length} {r.blocos.length === 1 ? 'preparo' : 'preparos'}
                      <ChevronRight className="h-4 w-4" aria-hidden />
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
