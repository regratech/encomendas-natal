import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { EnviarComprovante } from './enviar-comprovante';
import { OutraForma } from './outra-forma';
import { PagamentoPix } from './pagamento-pix';

/** `/pedido/:id/recebido`: a encomenda foi registrada e o pagamento ainda não foi confirmado. */
export function Confirmacao() {
  const { id = '' } = useParams();
  const { conta } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const chave = ['pedido', id];
  const pedido = useQuery({ queryKey: chave, queryFn: async () => (await pedidos.obter(id)) ?? null });
  const configuracao = useConfiguracao();

  if (pedido.isLoading || configuracao.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p || p.contaId !== conta?.id) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  const { chavePix = '', whatsapp = '' } = configuracao.data ?? {};
  const numero = numeroDoPedido(p.numero);
  const pendente = p.situacaoDoPagamento === 'Aguardando pagamento' || p.situacaoDoPagamento === 'Comprovante enviado';

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <div className="text-center">
        <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-primary" aria-hidden />
        <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">Encomenda recebida!</h1>
        <p className="mt-2 text-muted-foreground">Sua solicitação foi registrada.</p>
      </div>
      <dl className="cartao grid gap-2 p-5 text-sm">
        <div className="flex justify-between gap-4">
          <dt>Pedido</dt>
          <dd className="numeros font-semibold">{numero}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Total</dt>
          <dd className="numeros font-semibold">{formatarReais(p.total)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Forma de pagamento</dt>
          <dd className="font-semibold">{nomeDaForma(p.formaDePagamento)}</dd>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
        </div>
      </dl>
      {p.situacaoDoPagamento === 'Aguardando pagamento' && (
        <Alerta tipo="aviso" className="mb-0">
          Aguardamos a confirmação do pagamento.
        </Alerta>
      )}
      {p.situacaoDoPagamento === 'Comprovante enviado' && (
        <Alerta tipo="aviso" className="mb-0">
          Comprovante enviado. Vamos conferir e confirmar seu pedido.
        </Alerta>
      )}
      {pendente && (
        <>
          <PagamentoPix total={p.total} chavePix={chavePix} />
          {chavePix && (
            <EnviarComprovante
              pedido={p}
              aoEnviar={(novo: Pedido) => {
                consultas.setQueryData(chave, novo);
                void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
              }}
            />
          )}
          <OutraForma numeroPedido={numero} total={p.total} whatsapp={whatsapp} />
        </>
      )}
      <Button asChild variant="outline" className="w-full sm:w-auto sm:justify-self-center">
        <Link to="/meus-pedidos">Ver meus pedidos</Link>
      </Button>
    </div>
  );
}
