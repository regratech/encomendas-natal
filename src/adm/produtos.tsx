import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import { CATEGORIAS } from '@/dominio/produtos';

/** `/adm/produtos`: os produtos por categoria, com o valor unitário que o cliente vê. */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const pronto = !!produtos.data && !!embalagens.data;
  const erro = produtos.isError || embalagens.isError;
  const secoes = CATEGORIAS.map((categoria) => ({ categoria, itens: (pronto ? produtos.data! : []).filter((p) => p.categoria === categoria) })).filter((s) => s.itens.length > 0);

  return (
    <>
      <Cabecalho titulo="Produtos" />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {secoes.map((s) => (
        <section key={s.categoria} aria-label={s.categoria} className="mb-8">
          <h2 className="sobretitulo mb-3">{s.categoria}</h2>
          <ul className="grid gap-3">
            {s.itens.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/adm/produtos/${p.id}`}
                  className="cartao flex items-center justify-between gap-4 p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 font-semibold">{p.nome}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="numeros">{formatarReais(valorUnitario(p, embalagens.data!.find((e) => e.id === p.embalagemId)))}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
