import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { useAgenda, useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/dominio/pedidos';
import { CopiarLinkDeAcompanhamento } from './acompanhar';
import { EnviarComprovante } from './enviar-comprovante';
import { OutraForma } from './outra-forma';
import { PagamentoPix } from './pagamento-pix';
import { ResumoDosValores } from './sacola';

/** `/pedido/:id/recebido`: a encomenda foi registrada e o pagamento ainda não foi confirmado. */
export function Confirmacao() {
  const { id = '' } = useParams();
  const { conta } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const chave = ['pedido', id];
  const pedido = useQuery({ queryKey: chave, queryFn: async () => (await pedidos.obter(id)) ?? null });
  const configuracao = useConfiguracao();
  const agenda = useAgenda();

  if (pedido.isLoading || configuracao.isLoading || agenda.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p || p.contaId !== conta?.id || p.excluidoEm) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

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
      <ResumoDaCompra pedido={p} enderecoRetirada={p.entrega?.enderecoRetirada ?? agenda.data?.enderecoRetirada ?? ''} />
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
      <CopiarLinkDeAcompanhamento id={p.id} />
      <Button asChild variant="outline" className="w-full sm:w-auto sm:justify-self-center">
        <Link to="/meus-pedidos">Ver meus pedidos</Link>
      </Button>
    </div>
  );
}

/** O que o cliente comprou: itens, valores, quando e onde entregar (ou onde retirar). */
function ResumoDaCompra({ pedido, enderecoRetirada }: { pedido: Pedido; enderecoRetirada: string }) {
  const e = pedido.endereco;
  const retirada = pedido.entrega?.tipo === 'retirada';
  return (
    <section aria-labelledby="titulo-sua-encomenda" className="cartao grid gap-4 p-5">
      <h2 id="titulo-sua-encomenda" className="font-titulo text-lg font-semibold">
        Sua encomenda
      </h2>
      <ul className="grid gap-3">
        {pedido.itens.map((i) => (
          <li key={i.produtoId} className="flex items-start justify-between gap-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{i.nome}</p>
              <p className="numeros text-muted-foreground">{rotuloDaQuantidade(i)}</p>
            </div>
            <p className="numeros shrink-0 font-semibold">{formatarReais(i.valor)}</p>
          </li>
        ))}
      </ul>
      <div className="border-t pt-3">
        <ResumoDosValores itens={pedido.itens} subtotal={pedido.subtotal} total={pedido.total} />
      </div>
      <div className="grid gap-1 border-t pt-3 text-sm">
        <h3 className="sobretitulo">{retirada ? 'Local de retirada' : 'Endereço de entrega'}</h3>
        {pedido.entrega && <p className="numeros font-semibold">{rotuloDaEntrega(pedido.entrega)}</p>}
        {retirada
          ? enderecoRetirada.trim() && <p className="whitespace-pre-line">{enderecoRetirada.trim()}</p>
          : e && (
              <>
                <p>
                  {e.logradouro}, {e.numero}
                  {e.complemento ? ` - ${e.complemento}` : ''}
                </p>
                <p className="text-muted-foreground">
                  {e.bairro} · {e.cidade}/{e.uf} · CEP {e.cep}
                </p>
              </>
            )}
      </div>
      {pedido.observacoes && (
        <div className="grid gap-1 border-t pt-3 text-sm">
          <h3 className="sobretitulo">Observações</h3>
          <p className="whitespace-pre-line break-words">{pedido.observacoes}</p>
        </div>
      )}
    </section>
  );
}
