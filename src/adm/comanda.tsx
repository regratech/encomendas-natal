import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Logo } from '@/componentes/logo';
import { Button } from '@/componentes/ui/button';
import { LinhasDoEndereco } from '@/componentes/recebimento-do-pedido';
import { Voltar } from '@/componentes/voltar';
import { nomeDoVeiculo } from '@/adm/escolher-veiculo';
import { useConfiguracao, useVeiculos } from '@/dados/consultas';
import { useEntregadores } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { textoDoFrete } from '@/dominio/frete';
import { rotuloDaAtribuicao } from '@/dominio/atribuicao';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, rotuloDaQuantidade } from '@/dominio/pedidos';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { rotuloDoHorarioDaRetirada } from '@/dominio/retirada';
import { emFrase } from '@/lib/titulo';

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border/70 pt-3 text-sm">
      <h2 className="sobretitulo">{titulo}</h2>
      {children}
    </div>
  );
}

/**
 * `/adm/pedidos/:id/comanda`: a comanda do pedido, para imprimir (o topo e o menu somem na impressão).
 */
export function Comanda() {
  const { id = '' } = useParams();
  const { pedidos } = useRepositorios();
  const pedido = useQuery({ queryKey: ['pedido', id], queryFn: async () => (await pedidos.obter(id)) ?? null });
  const configuracao = useConfiguracao();
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();

  if (pedido.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  // Com a entrega atribuída, "Quem Leva" já diz o veículo; o pedido de antes (só com veículo) continua como era.
  const quemLeva = rotuloDaAtribuicao(p, veiculos.data, entregadores.data);
  const veiculo = quemLeva ? null : nomeDoVeiculo(p.veiculoId, veiculos.data);
  const e = p.endereco;
  const retirada = p.entrega?.tipo === 'retirada';
  // Pedidos novos guardam a cópia do endereço de retirada; os antigos usam o de Configurações.
  const enderecoRetirada = (p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? '').trim();

  return (
    <div className="mx-auto mt-8 grid max-w-md gap-4 print:mt-0 print:max-w-none">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Voltar destino={`/adm/pedidos/${p.id}`} />
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden />
          Imprimir
        </Button>
      </div>

      <article aria-label="Comanda" className="cartao grid gap-3 p-6 print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-end justify-between gap-4">
          <Logo altura={22} semLogo="nome" />
          <h1 className="font-titulo text-xl font-semibold">
            Comanda <span className="numeros">{numeroDoPedido(p.numero)}</span>
          </h1>
        </header>
        {p.entrega && <p className="numeros text-base font-semibold">{emFrase(rotuloDaEntrega(p.entrega))}</p>}

        <Parte titulo="Cliente">
          <p className="font-semibold">{p.dados.nomeCompleto}</p>
          <p className="numeros">{p.dados.whatsapp}</p>
        </Parte>

        {retirada ? (
          enderecoRetirada && (
            <Parte titulo="Retirar em">
              <p className="whitespace-pre-line">{enderecoRetirada}</p>
            </Parte>
          )
        ) : (
          e && (
            <Parte titulo="Endereço">
              <LinhasDoEndereco endereco={e} />
            </Parte>
          )
        )}

        {/* a retirada (16/10/2026): o horário escolhido (ou a combinar) e quem retira */}
        {retirada && p.responsavelPelaRetirada && (
          <>
            <Parte titulo="Horário da retirada">
              <p className="numeros font-semibold">{rotuloDoHorarioDaRetirada(p.horarioDaRetirada)}</p>
            </Parte>
            <Parte titulo="Responsável pela retirada">
              <p className="font-semibold">{p.responsavelPelaRetirada.nome}</p>
              <p className="numeros">{p.responsavelPelaRetirada.contato}</p>
            </Parte>
          </>
        )}

        {/* é a preferência que o cliente informou, não um horário confirmado */}
        {p.horarioParaReceber && (
          <Parte titulo="Horário para receber o pedido">
            <p className="numeros">
              Preferência: <span className="font-semibold">{rotuloDoHorario(p.horarioParaReceber)}</span>
            </p>
          </Parte>
        )}
        {p.responsavelPeloRecebimento && (
          <Parte titulo="Responsável pelo recebimento">
            <p className="font-semibold">{p.responsavelPeloRecebimento.nome}</p>
            <p className="numeros">{p.responsavelPeloRecebimento.contato}</p>
          </Parte>
        )}

        <Parte titulo="Itens">
          <ul className="grid gap-1.5">
            {p.itens.map((item) => (
              <li key={`${item.produtoId}:${item.modo}:${item.pesoEscolhido ?? ''}`} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 font-semibold">{emFrase(item.nome)}</span>
                <span className="numeros shrink-0">{emFrase(rotuloDaQuantidade(item))}</span>
              </li>
            ))}
          </ul>
        </Parte>

        {/* a observação do cliente (voltou em 10/11/2026) */}
        {p.observacoes && (
          <Parte titulo="Observação">
            <p className="whitespace-pre-line break-words">{p.observacoes}</p>
          </Parte>
        )}

        <Parte titulo="Pagamento">
          <p className="flex items-baseline justify-between gap-4">
            <span>
              {emFrase(p.situacaoDoPagamento)} · {emFrase(nomeDaForma(p.formaDePagamento))}
            </span>
            <span className="numeros text-base font-semibold">{formatarReais(p.total)}</span>
          </p>
          {/* o cupom de desconto (04/11/2026): o desconto da hora do pedido, antes do frete */}
          {p.cupom && (
            <p className="numeros mt-1 text-sm">
              Desconto ({p.cupom.codigo}): {formatarReais(-p.cupom.desconto)}
            </p>
          )}
          {p.entrega?.tipo !== 'retirada' && <p className="numeros mt-1 text-sm">Frete: {textoDoFrete(p.frete, false, formatarReais)}</p>}
        </Parte>

        {quemLeva && (
          <Parte titulo="Quem leva">
            <p>{quemLeva}</p>
          </Parte>
        )}
        {veiculo && (
          <Parte titulo="Veículo">
            <p>{veiculo}</p>
          </Parte>
        )}
      </article>
    </div>
  );
}
