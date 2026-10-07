import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { numeroDoPedido } from '@/dominio/pedidos';
import { RepetirEncomenda } from './repetir-encomenda';

/** Data curta no formato dd/mm/aaaa. */
export function dataCurta(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR').format(new Date(iso));
}

/** `/meus-pedidos`: as encomendas da conta, da mais nova para a mais antiga. */
export function MeusPedidos() {
  const { conta } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const contaId = conta?.id ?? '';
  const lista = useQuery({ queryKey: ['pedidos-da-conta', contaId], queryFn: async () => (await pedidos.daConta(contaId)).filter((p) => !p.excluidoEm), enabled: !!contaId });

  return (
    <>
      <Cabecalho titulo="Meus pedidos" />
      {lista.isLoading ? (
        <Carregando />
      ) : !lista.data?.length ? (
        <div className="cartao grid justify-items-start gap-4 p-5">
          <p>Você ainda não fez encomendas.</p>
          <Button asChild>
            <Link to="/">Ver produtos</Link>
          </Button>
        </div>
      ) : (
        <ul className="grid gap-3">
          {lista.data.map((p) => (
            <li key={p.id} className="cartao overflow-hidden transition-colors hover:border-primary/50">
              <Link
                to={`/meus-pedidos/${p.id}`}
                className="grid gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <p>
                    <span className="numeros font-semibold">{numeroDoPedido(p.numero)}</span>{' '}
                    <span className="numeros text-sm text-muted-foreground">{dataCurta(p.criadoEm)}</span>
                  </p>
                  <p className="numeros font-semibold">{formatarReais(p.total)}</p>
                </div>
                {p.entrega && <p className="numeros -mt-1 text-sm text-muted-foreground">{rotuloDaEntrega(p.entrega)}</p>}
                <div className="flex flex-wrap gap-2">
                  <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
                  <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
                </div>
              </Link>
              <div className="border-t px-4 py-3">
                <RepetirEncomenda pedido={p} className="sm:justify-items-end" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
