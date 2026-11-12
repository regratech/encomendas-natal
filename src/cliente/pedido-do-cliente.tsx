import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Voltar } from '@/componentes/voltar';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, rotuloDoPagamentoAoCliente, type Pedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { AvaliacaoDoPedidoNaTela } from './avaliacoes';
import { ResumoDaCompra } from './confirmacao';
import { dataCurta } from './meus-pedidos';
import { PagamentoDoPedido } from './pagamento-do-pedido';
import { RepetirEncomenda } from './repetir-encomenda';
import { BotaoAcompanhar, StatusDoPedido } from './status-do-pedido';

/** `/meus-pedidos/:id`: um pedido da conta, com o status claro e, se o pagamento está pendente, o PIX e o comprovante. */
export function PedidoDoCliente() {
  const { id = '' } = useParams();
  const { conta } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const chave = ['pedido', id];
  const pedido = useQuery({ queryKey: chave, queryFn: async () => (await pedidos.obter(id)) ?? null });
  const configuracao = useConfiguracao();

  if (pedido.isLoading || configuracao.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p || p.contaId !== conta?.id || p.excluidoEm) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  const { chavePix = '', whatsapp = '' } = configuracao.data ?? {};

  function aoEnviar(novo: Pedido) {
    consultas.setQueryData(chave, novo);
    void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
  }

  return (
    <div className="mx-auto mt-6 grid max-w-2xl gap-8 sm:mt-8">
      <div className="grid gap-4">
        <Voltar destino="/meus-pedidos" />
        <header className="grid gap-3">
          <div>
            <p className="sobretitulo">
              Pedido de <span className="numeros">{dataCurta(p.criadoEm)}</span>
            </p>
            <h1 className="numeros mt-1 text-[28px] font-semibold leading-tight sm:text-[32px]">{numeroDoPedido(p.numero)}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusDoPedido pedido={p} />
            {!p.cancelamento && <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" rotulo={rotuloDoPagamentoAoCliente(p.situacaoDoPagamento)} />}
            <span className="text-sm text-muted-foreground">Pagamento: {emFrase(nomeDaForma(p.formaDePagamento))}</span>
          </div>
          {!p.cancelamento && <BotaoAcompanhar id={p.id} className="w-full sm:w-auto sm:justify-self-start" />}
          {/* as avaliações (12/11/2026): "Avaliar pedido" depois de entregue ou retirado; já avaliado, a avaliação feita */}
          <AvaliacaoDoPedidoNaTela pedido={p} className="sm:justify-self-start" aoAvaliar={(avaliacao) => aoEnviar({ ...p, avaliacao })} />
        </header>
      </div>

      {/* cancelado: nada de chave PIX nem de envio de comprovante */}
      {p.cancelamento ? <Alerta className="mb-0">Este pedido foi cancelado.</Alerta> : <PagamentoDoPedido pedido={p} chavePix={chavePix} whatsapp={whatsapp} aoEnviar={aoEnviar} />}

      <ResumoDaCompra pedido={p} enderecoRetirada={p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? ''} />

      <div className="grid gap-2 border-t border-border pt-6 sm:items-start">
        <RepetirEncomenda pedido={p} />
      </div>
    </div>
  );
}
