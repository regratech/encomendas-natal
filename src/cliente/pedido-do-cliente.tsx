import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/dominio/pedidos';
import { CopiarLinkDeAcompanhamento } from './acompanhar';
import { EnviarComprovante } from './enviar-comprovante';
import { dataCurta } from './meus-pedidos';
import { OutraForma } from './outra-forma';
import { PagamentoPix } from './pagamento-pix';
import { RepetirEncomenda } from './repetir-encomenda';
import { ResumoDosValores } from './sacola';

/** `/meus-pedidos/:id`: um pedido da conta, com a situação e, se o pagamento está pendente, o PIX e o comprovante. */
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
  const numero = numeroDoPedido(p.numero);
  const pendente = p.situacaoDoPagamento === 'Aguardando pagamento' || p.situacaoDoPagamento === 'Comprovante enviado';

  function aoEnviar(novo: Pedido) {
    consultas.setQueryData(chave, novo);
    void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
  }

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <Link to="/meus-pedidos" className="text-sm font-medium text-primary-forte underline-offset-4 hover:underline">
        Voltar aos pedidos
      </Link>
      <div>
        <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{numero}</h1>
        <p className="numeros mt-1 text-sm text-muted-foreground">{dataCurta(p.criadoEm)}</p>
        {p.entrega && <p className="numeros mt-1 text-sm font-semibold">{rotuloDaEntrega(p.entrega)}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
        </div>
      </div>
      <section className="cartao grid gap-4 p-5">
        <ul className="grid gap-3 text-sm">
          {p.itens.map((item) => (
            <li key={item.produtoId + item.modo} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-semibold">{item.nome}</span>
                <span className="text-muted-foreground">{rotuloDaQuantidade(item)}</span>
              </span>
              <span className="numeros font-semibold">{formatarReais(item.valor)}</span>
            </li>
          ))}
        </ul>
        <ResumoDosValores itens={p.itens} subtotal={p.subtotal} total={p.total} />
        {p.observacoes && (
          <div className="grid gap-1 border-t pt-3 text-sm">
            <h2 className="sobretitulo">Observações</h2>
            <p className="whitespace-pre-line break-words">{p.observacoes}</p>
          </div>
        )}
      </section>
      {pendente && (
        <>
          <PagamentoPix total={p.total} chavePix={chavePix} />
          {chavePix && <EnviarComprovante pedido={p} aoEnviar={aoEnviar} />}
          <OutraForma numeroPedido={numero} total={p.total} whatsapp={whatsapp} />
        </>
      )}
      <div className="grid gap-2 sm:grid-cols-2 sm:items-start">
        <RepetirEncomenda pedido={p} />
        <CopiarLinkDeAcompanhamento id={p.id} className="sm:w-full" />
      </div>
    </div>
  );
}
