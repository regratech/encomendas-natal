import { Alerta } from '@/componentes/pagina';
import { numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { EnviarComprovante } from './enviar-comprovante';
import { OutrasFormas, linkDeOutraForma } from './outra-forma';
import { PagamentoPix } from './pagamento-pix';

/**
 * Bloco "Pagamento" da encomenda recebida e do pedido do cliente, enquanto o pagamento está pendente: a situação, o PIX
 * com o comprovante e, se houver WhatsApp em Configurações, "Outras formas de pagamento". Quem escolheu combinar pelo
 * WhatsApp (forma "A combinar") vê o contato primeiro e o PIX como alternativa. Nada aqui marca o pedido como pago.
 */
export function PagamentoDoPedido(props: { pedido: Pedido; chavePix: string; whatsapp: string; aoEnviar(p: Pedido): void }) {
  const { pedido: p, chavePix, whatsapp, aoEnviar } = props;
  const pendente = p.situacaoDoPagamento === 'Aguardando pagamento' || p.situacaoDoPagamento === 'Comprovante enviado';
  if (!pendente) return null;
  const link = linkDeOutraForma(whatsapp, p.total, numeroDoPedido(p.numero));
  const contatoPrimeiro = p.formaDePagamento === 'a-combinar' && !!link;

  return (
    <section aria-labelledby="titulo-pagamento" className="grid gap-3">
      <h2 id="titulo-pagamento" className="font-titulo text-lg font-semibold">
        Pagamento
      </h2>
      {p.situacaoDoPagamento === 'Aguardando pagamento' && (
        <Alerta tipo="aviso" className="mb-0">
          Aguardamos a confirmação do pagamento.
        </Alerta>
      )}
      {p.situacaoDoPagamento === 'Comprovante enviado' && (
        <Alerta tipo="aviso" className="mb-0">
          Pagamento em análise. Recebemos seu comprovante, que será conferido. O preparo começa após a confirmação do pagamento.
        </Alerta>
      )}
      <div className="cartao divide-y divide-border">
        {contatoPrimeiro && <OutrasFormas link={link} className="p-5 sm:p-6" />}
        <div className="grid gap-5 p-5 sm:p-6">
          {contatoPrimeiro && <p className="font-semibold">Ou pague por PIX</p>}
          <PagamentoPix total={p.total} chavePix={chavePix} />
          {chavePix && <EnviarComprovante pedido={p} aoEnviar={aoEnviar} />}
        </div>
        {!contatoPrimeiro && link && <OutrasFormas link={link} className="p-5 sm:p-6" />}
      </div>
    </section>
  );
}
