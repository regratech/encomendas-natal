import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { dataCurta } from '@/cliente/meus-pedidos';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { numeroDoPedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

const COLUNAS = 'md:grid-cols-[5rem_minmax(0,1fr)_6rem_7rem_11rem_11rem] md:items-center md:gap-x-4';

/** `/adm/pedidos`: todos os pedidos, do mais novo para o mais antigo (tabela no desktop, cartões no celular). */
export function Pedidos() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });

  return (
    <>
      <Cabecalho titulo="Pedidos" />
      {lista.isLoading ? (
        <Carregando />
      ) : !lista.data?.length ? (
        <p className="cartao p-5">Nenhum pedido ainda.</p>
      ) : (
        <div className="text-sm">
          <div aria-hidden className={cn('sobretitulo hidden border-b border-border/80 px-4 pb-2 md:grid', COLUNAS)}>
            <span>Pedido</span>
            <span>Cliente</span>
            <span>Data</span>
            <span className="text-right">Total</span>
            <span>Pagamento</span>
            <span>Pedido</span>
          </div>
          <ul className="grid gap-3 md:gap-0">
            {lista.data.map((p) => (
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
  );
}
