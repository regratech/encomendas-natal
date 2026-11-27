import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { LinhasDoEndereco, RecebimentoDoPedido } from '@/componentes/recebimento-do-pedido';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, rotuloDaQuantidade, rotuloDoPagamentoAoCliente, type Pedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { useCompraDeTeste } from './compra-de-teste';
import { linkDeOutraForma } from './outra-forma';
import { PagamentoDoPedido } from './pagamento-do-pedido';
import { ResumoDosValores } from './sacola';
import { BotaoAcompanhar } from './status-do-pedido';

/** `/pedido/:id/recebido`: a encomenda foi registrada e o pagamento ainda não foi confirmado. */
export function Confirmacao() {
  const { id = '' } = useParams();
  const { conta } = useSessaoCliente();
  // o pedido de teste (12/11/2026): a administradora da plataforma vê o dela (o servidor só devolve inteiro o de teste dela)
  const deTeste = !!useCompraDeTeste();
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const chave = ['pedido', id];
  const pedido = useQuery({ queryKey: chave, queryFn: async () => (await pedidos.obter(id)) ?? null });
  const configuracao = useConfiguracao();

  if (pedido.isLoading || configuracao.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p || (p.contaId !== conta?.id && !(deTeste && p.teste && p.itens)) || p.excluidoEm) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  const { chavePix = '', whatsapp = '' } = configuracao.data ?? {};
  // O cliente escolheu "Outras formas de pagamento" no Finalizar: vem do pedido guardado (vale também ao recarregar).
  const outraForma = p.formaDePagamento === 'a-combinar' && !!linkDeOutraForma(whatsapp, p.total);

  return (
    <div className="mx-auto mt-8 grid max-w-2xl gap-8 sm:mt-12">
      <header className="text-center">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-success-suave text-success" aria-hidden>
          <Check className="h-7 w-7" strokeWidth={2.5} />
        </span>
        <h1 className="text-[28px] font-semibold leading-tight sm:text-[32px]">Encomenda recebida</h1>
        {p.teste && <SeloDeTeste className="mt-2" />}
        <p className="mt-2 text-muted-foreground">
          {outraForma ? 'Sua solicitação foi registrada. Entre em contato conosco para combinar o pagamento.' : 'Sua solicitação foi registrada.'}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-lg border border-border/80 bg-card p-5 text-sm shadow-cartao sm:grid-cols-3 sm:p-6">
        <div>
          <dt className="sobretitulo">Pedido</dt>
          <dd className="numeros mt-1 font-titulo text-lg font-semibold">{numeroDoPedido(p.numero)}</dd>
        </div>
        <div>
          <dt className="sobretitulo">Total</dt>
          <dd className="numeros mt-1 font-titulo text-lg font-semibold">{formatarReais(p.total)}</dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="sobretitulo">Forma de pagamento</dt>
          <dd className="mt-1 font-semibold">{emFrase(nomeDaForma(p.formaDePagamento))}</dd>
        </div>
        <div className="col-span-2 flex flex-wrap gap-2 border-t border-border pt-4 sm:col-span-3">
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" rotulo={rotuloDoPagamentoAoCliente(p.situacaoDoPagamento)} />
          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada={p.entrega?.tipo === 'retirada'} />
        </div>
      </dl>

      <PagamentoDoPedido
        pedido={p}
        chavePix={chavePix}
        whatsapp={whatsapp}
        aoEnviar={(novo: Pedido) => {
          consultas.setQueryData(chave, novo);
          void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
        }}
      />

      <ResumoDaCompra pedido={p} enderecoRetirada={p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? ''} />

      <div className="grid gap-2 border-t border-border pt-6 sm:grid-cols-2 sm:items-start">
        <BotaoAcompanhar id={p.id} className="w-full" />
        <Button asChild variant="ghost" className="w-full">
          <Link to="/meus-pedidos">Ver meus pedidos</Link>
        </Button>
      </div>
    </div>
  );
}

/** O que o cliente comprou: itens, valores, onde entregar (ou onde retirar), a preferência de horário e quem recebe. */
export function ResumoDaCompra({ pedido, enderecoRetirada }: { pedido: Pedido; enderecoRetirada: string }) {
  const e = pedido.endereco;
  const retirada = pedido.entrega?.tipo === 'retirada';
  return (
    <section aria-labelledby="titulo-sua-encomenda" className="grid gap-3">
      <h2 id="titulo-sua-encomenda" className="font-titulo text-lg font-semibold">
        Sua encomenda
      </h2>
      <div className="cartao grid gap-5 p-5 sm:p-6">
        <ul className="divide-y divide-border">
          {pedido.itens.map((i) => (
            <li key={`${i.produtoId}:${i.modo}:${i.pesoEscolhido ?? ''}`} className="flex items-start justify-between gap-3 py-3 text-sm first:pt-0">
              <div className="min-w-0">
                <p className="font-semibold">{emFrase(i.nome)}</p>
                <p className="numeros text-muted-foreground">{emFrase(rotuloDaQuantidade(i))}</p>
              </div>
              <p className="numeros shrink-0 font-semibold">{formatarReais(i.valor)}</p>
            </li>
          ))}
        </ul>
        <div className="rounded-md bg-muted/60 p-4">
          <ResumoDosValores itens={pedido.itens} subtotal={pedido.subtotal} total={pedido.total} frete={pedido.frete} retirada={retirada} cupom={pedido.cupom} />
        </div>
        <div className="grid gap-1 text-sm">
          <h3 className="sobretitulo">{retirada ? 'Local de retirada' : 'Endereço de entrega'}</h3>
          {pedido.entrega && <p className="numeros font-semibold">{emFrase(rotuloDaEntrega(pedido.entrega))}</p>}
          {retirada
            ? enderecoRetirada.trim() && <p className="whitespace-pre-line">{enderecoRetirada.trim()}</p>
            : e && <LinhasDoEndereco endereco={e} />}
        </div>
        <RecebimentoDoPedido pedido={pedido} />
      </div>
    </section>
  );
}
