import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useAgenda, useEmbalagens, useProdutos } from '@/dados/consultas';
import { encomendasEncerradas } from '@/dominio/agenda';
import { CATEGORIAS, estaAVenda } from '@/dominio/produtos';
import { relogio } from '@/lib/relogio';
import { CartaoDoProduto } from './cartao-do-produto';

export function Loja() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const agenda = useAgenda();
  const encerradas = !!agenda.data && encomendasEncerradas(agenda.data, relogio.agora());

  const erro = produtos.isError || embalagens.isError;
  const pronto = !!produtos.data && !!embalagens.data;
  // Esgotados ficam no fim da categoria (a ordem entre os outros não muda).
  const secoes = CATEGORIAS.map((categoria) => {
    const daCategoria = (pronto ? produtos.data : []).filter((p) => p.categoria === categoria);
    return { categoria, itens: [...daCategoria.filter(estaAVenda), ...daCategoria.filter((p) => !estaAVenda(p))] };
  }).filter((s) => s.itens.length > 0);

  return (
    <>
      <Cabecalho titulo="Encomendas de Natal" />
      {encerradas && <Alerta tipo="aviso">Encomendas encerradas.</Alerta>}
      {pronto ? null : erro ? null : <Carregando />}
      {erro && <Alerta>Não foi possível carregar os produtos.</Alerta>}
      {secoes.length > 0 && (
        <nav aria-label="Categorias" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
          {secoes.map((s) => (
            <button
              key={s.categoria}
              type="button"
              onClick={() => document.getElementById(`categoria-${s.categoria}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
              className="shrink-0 whitespace-nowrap rounded-full border bg-card px-3.5 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {s.categoria}
            </button>
          ))}
        </nav>
      )}
      {secoes.map((s) => (
        <section key={s.categoria} id={`categoria-${s.categoria}`} className="mb-8 scroll-mt-20">
          <h2 className="sobretitulo mb-3">{s.categoria}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {s.itens.map((p) => (
              <CartaoDoProduto key={p.id} produto={p} embalagem={embalagens.data!.find((e) => e.id === p.embalagemId)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
