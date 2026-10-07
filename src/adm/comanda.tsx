import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Logo } from '@/componentes/logo';
import { Button } from '@/componentes/ui/button';
import { useAgenda } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/dominio/pedidos';

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border/70 pt-3 text-sm">
      <h2 className="sobretitulo">{titulo}</h2>
      {children}
    </div>
  );
}

/**
 * `/adm/pedidos/:id/comanda`: a comanda do pedido, para imprimir (fora das abas do ADM; o topo some na impressão).
 */
export function Comanda() {
  const { id = '' } = useParams();
  const { pedidos } = useRepositorios();
  const pedido = useQuery({ queryKey: ['pedido', id], queryFn: async () => (await pedidos.obter(id)) ?? null });
  const agenda = useAgenda();

  if (pedido.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  // Observações e veículo chegam ao pedido por outras tarefas; lidos com cuidado para valer antes e depois delas.
  const { observacoes, veiculoId } = p as Pedido & { observacoes?: string; veiculoId?: string };
  const e = p.endereco;
  const retirada = p.entrega?.tipo === 'retirada';
  const enderecoRetirada = agenda.data?.enderecoRetirada.trim();

  return (
    <div className="mx-auto mt-8 grid max-w-md gap-4 print:mt-0 print:max-w-none">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link to={`/adm/pedidos/${p.id}`} className="text-sm font-medium text-primary-forte underline-offset-4 hover:underline">
          ← Pedido
        </Link>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden />
          Imprimir
        </Button>
      </div>

      <article aria-label="Comanda" className="cartao grid gap-3 p-6 print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-end justify-between gap-4">
          <Logo altura={22} />
          <h1 className="font-titulo text-xl font-semibold">
            Comanda <span className="numeros">{numeroDoPedido(p.numero)}</span>
          </h1>
        </header>
        {p.entrega && <p className="numeros text-base font-semibold">{rotuloDaEntrega(p.entrega)}</p>}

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
              <p>
                {e.logradouro}, {e.numero}
                {e.complemento ? ` - ${e.complemento}` : ''}
              </p>
              <p className="text-muted-foreground">
                {e.bairro} · {e.cidade}/{e.uf} · CEP <span className="numeros">{e.cep}</span>
              </p>
            </Parte>
          )
        )}

        <Parte titulo="Itens">
          <ul className="grid gap-1.5">
            {p.itens.map((item) => (
              <li key={item.produtoId + item.modo} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 font-semibold">{item.nome}</span>
                <span className="numeros shrink-0">{rotuloDaQuantidade(item)}</span>
              </li>
            ))}
          </ul>
        </Parte>

        {observacoes?.trim() && (
          <Parte titulo="Observações">
            <p className="whitespace-pre-line">{observacoes.trim()}</p>
          </Parte>
        )}

        <Parte titulo="Pagamento">
          <p className="flex items-baseline justify-between gap-4">
            <span>
              {p.situacaoDoPagamento} · {nomeDaForma(p.formaDePagamento)}
            </span>
            <span className="numeros text-base font-semibold">{formatarReais(p.total)}</span>
          </p>
        </Parte>

        {/* Só o id do veículo por enquanto: o nome vem quando a tarefa dos veículos ligar o cadastro. */}
        {veiculoId && (
          <Parte titulo="Veículo">
            <p>{veiculoId}</p>
          </Parte>
        )}
      </article>
    </div>
  );
}
