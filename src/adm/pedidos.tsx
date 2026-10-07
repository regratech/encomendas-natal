import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dataCurta } from '@/cliente/meus-pedidos';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { GRUPOS_DE_PEDIDOS, grupoDoPedido, numeroDoPedido, type GrupoDePedidos } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

const COLUNAS = 'md:grid-cols-[5rem_minmax(0,1fr)_6rem_7rem_11rem_11rem] md:items-center md:gap-x-4';

/** `/adm/pedidos`: os pedidos em 4 grupos (pílulas com contagem), do mais novo para o mais antigo (tabela no desktop, cartões no celular). */
export function Pedidos() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const [grupo, setGrupo] = useState<GrupoDePedidos>('Aguardando pagamento');
  const todos = lista.data ?? [];
  const doGrupo = todos.filter((p) => grupoDoPedido(p) === grupo);

  return (
    <>
      <Cabecalho titulo="Pedidos" />
      {lista.isLoading ? (
        <Carregando />
      ) : !todos.length ? (
        <p className="cartao p-5">Nenhum pedido ainda.</p>
      ) : (
        <>
          <div role="group" aria-label="Grupos de pedidos" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
            {GRUPOS_DE_PEDIDOS.map((g) => {
              const escolhido = g === grupo;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={escolhido}
                  onClick={() => setGrupo(g)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    escolhido ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {g}
                  <span className={cn('numeros rounded-full px-1.5 text-[12px]', escolhido ? 'bg-primary-foreground/20' : 'bg-muted')}>
                    {todos.filter((p) => grupoDoPedido(p) === g).length}
                  </span>
                </button>
              );
            })}
          </div>
          {!doGrupo.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhum pedido aqui.</p>
          ) : (
            <div className="text-sm">
              <div aria-hidden className={cn('sobretitulo hidden border-b border-border/80 px-4 pb-2 md:grid', COLUNAS)}>
                <span>Pedido</span>
                <span>Cliente</span>
                <span>Data</span>
                <span className="text-right">Total</span>
                <span>Pagamento</span>
                <span>Entrega</span>
              </div>
              <ul className="grid gap-3 md:gap-0">
                {doGrupo.map((p) => (
                  <li key={p.id} className="md:border-b md:border-border/60">
                    <Link
                      to={`/adm/pedidos/${p.id}`}
                      className={cn(
                        'cartao grid gap-2 p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        'md:rounded-none md:border-0 md:bg-transparent md:py-3 md:shadow-none md:hover:bg-muted/60',
                        COLUNAS,
                      )}
                    >
                      <span className="numeros font-semibold">{numeroDoPedido(p.numero)}</span>
                      <span className="min-w-0 truncate">{p.dados.nomeCompleto}</span>
                      <span className="numeros text-muted-foreground">{dataCurta(p.criadoEm)}</span>
                      <span className="numeros font-semibold md:text-right">{formatarReais(p.total)}</span>
                      <span>
                        <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
                      </span>
                      <span>
                        <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
