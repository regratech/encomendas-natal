import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { ConectarGoogle } from '@/componentes/entrar-com-google';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { numeroDoPedido, rotuloDoPagamentoAoCliente, type Pedido } from '@/dominio/pedidos';
import { emTitulo } from '@/lib/titulo';
import { RepetirEncomenda } from './repetir-encomenda';
import { BotaoAcompanhar, StatusDoPedido } from './status-do-pedido';

/** Data curta no formato dd/mm/aaaa. */
export function dataCurta(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR').format(new Date(iso));
}

/** "Torta de Limão", "Torta de Limão E Mais 2 Itens" (o nome do produto fica como foi cadastrado). */
export function resumoDosItens(itens: Pedido['itens']): string {
  if (itens.length === 0) return '';
  const resto = itens.length - 1;
  return resto === 0 ? itens[0].nome : `${itens[0].nome} e Mais ${resto === 1 ? '1 Item' : `${resto} Itens`}`;
}

/** `/meus-pedidos`: as encomendas da conta, da mais nova para a mais antiga, numa lista só. */
export function MeusPedidos() {
  const { conta } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const contaId = conta?.id ?? '';
  const lista = useQuery({ queryKey: ['pedidos-da-conta', contaId], queryFn: async () => (await pedidos.daConta(contaId)).filter((p) => !p.excluidoEm), enabled: !!contaId });

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo="Meus Pedidos" />
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não Foi Possível Carregar Seus Pedidos. Atualize a Página para Tentar de Novo.</Alerta>
      ) : !lista.data?.length ? (
        <div className="rounded-lg border border-dashed border-input px-6 py-14 text-center">
          <ShoppingBag className="mx-auto h-8 w-8 text-fraca" aria-hidden />
          <p className="mt-3 font-titulo text-lg font-semibold">Você Ainda Não Fez Encomendas.</p>
          <Button asChild className="mt-5">
            <Link to="/">Ver Produtos</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border/80 bg-card shadow-cartao">
          {lista.data.map((p) => (
            <li key={p.id}>
              <Link
                to={`/meus-pedidos/${p.id}`}
                className="group grid gap-2.5 px-4 pb-3 pt-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 sm:pt-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="numeros font-titulo text-[17px] font-semibold">{numeroDoPedido(p.numero)}</span>
                      <span className="numeros text-[13px] text-muted-foreground">{dataCurta(p.criadoEm)}</span>
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">{resumoDosItens(p.itens)}</p>
                    {p.entrega && <p className="numeros text-[13px] text-muted-foreground">{emTitulo(rotuloDaEntrega(p.entrega))}</p>}
                  </div>
                  <p className="flex shrink-0 items-center gap-1">
                    <span className="numeros font-semibold">{formatarReais(p.total)}</span>
                    <ChevronRight className="h-4 w-4 text-fraca transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusDoPedido pedido={p} />
                  {!p.cancelamento && <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" rotulo={rotuloDoPagamentoAoCliente(p.situacaoDoPagamento)} />}
                </div>
              </Link>
              <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-6 sm:pb-5">
                {!p.cancelamento && <BotaoAcompanhar id={p.id} className="h-9 flex-1 px-3 text-[13px] sm:flex-none" />}
                <RepetirEncomenda pedido={p} tamanho="sm" className="flex-1 sm:flex-none" />
              </div>
            </li>
          ))}
        </ul>
      )}
      {/* entrar pelo Google nas próximas vezes (rodada 5): só depois de conectar aqui, com a senha */}
      <ConectarGoogle tipo="cliente" className="mt-8" />
    </div>
  );
}
