import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { TABELA, rotuloDasQuantidades } from '@/adm/producao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { mesDe, relatorio } from '@/dominio/relatorio';
import { relogio } from '@/lib/relogio';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

function Numero({ rotulo, destaque, children }: { rotulo: string; destaque?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="sobretitulo">{rotulo}</p>
      <p className={cn('numeros mt-1 font-titulo text-[20px] font-semibold sm:text-[22px]', destaque && 'text-primary-forte')}>{children}</p>
    </div>
  );
}

/** `/adm/relatorio`: as vendas de um período (padrão: o mês de hoje), por produto, por situação e por forma de pagamento. */
export function Relatorio() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const [periodo, setPeriodo] = useState(() => mesDe(relogio.agora()));

  if (lista.isLoading) return <Carregando />;
  if (lista.isError) return <Alerta className="mt-8">Não foi possível carregar os pedidos.</Alerta>;

  const invertido = periodo.de && periodo.ate && periodo.de > periodo.ate;
  const r = relatorio(lista.data ?? [], periodo.de, periodo.ate);

  return (
    <>
      <Cabecalho titulo="Relatório" />

      <div className="cartao mb-5 flex flex-wrap items-end gap-x-6 gap-y-3 p-4 print:hidden">
        {(['de', 'ate'] as const).map((campo) => (
          <label key={campo} className="grid gap-1.5 text-sm font-medium">
            {campo === 'de' ? 'De' : 'Até'}
            <input
              type="date"
              className="campo-caixa numeros"
              value={periodo[campo]}
              onChange={(e) => setPeriodo((atual) => ({ ...atual, [campo]: e.target.value }))}
            />
          </label>
        ))}
      </div>

      {invertido ? (
        <Alerta>A data inicial precisa vir antes da final.</Alerta>
      ) : (
        <div className="grid gap-5">
          <section aria-label="Números do período" className="cartao grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4">
            <Numero rotulo="Pedidos">{r.pedidos}</Numero>
            <Numero rotulo="Total vendido" destaque>
              {formatarReais(r.totalVendido)}
            </Numero>
            <Numero rotulo="Pagamento confirmado">{formatarReais(r.totalConfirmado)}</Numero>
            <Numero rotulo="Ticket médio">{formatarReais(r.ticketMedio)}</Numero>
          </section>

          {!r.pedidos ? (
            <p className="cartao p-5 text-muted-foreground">Nenhum pedido no período.</p>
          ) : (
            <>
              <section className="cartao p-5">
                <h2 className="mb-3 font-titulo text-lg font-semibold">Por produto</h2>
                <table aria-label="Por produto" className={TABELA.tabela}>
                  <thead>
                    <tr>
                      <th className={TABELA.cabeca}>Produto</th>
                      <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                      <th className={`${TABELA.cabeca} text-right`}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porProduto.map((v) => (
                      <tr key={v.produtoId}>
                        <td className={`${TABELA.celula} pr-3 font-semibold`}>{emFrase(v.nome)}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{emFrase(rotuloDasQuantidades(v))}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero}`}>{formatarReais(v.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="cartao p-5">
                <h2 className="mb-3 font-titulo text-lg font-semibold">Por situação do pagamento</h2>
                <table aria-label="Por situação do pagamento" className={TABELA.tabela}>
                  <thead>
                    <tr>
                      <th className={TABELA.cabeca}>Situação</th>
                      <th className={`${TABELA.cabeca} text-right`}>Pedidos</th>
                      <th className={`${TABELA.cabeca} text-right`}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porSituacao.map((s) => (
                      <tr key={s.situacao} className={cn(!s.pedidos && 'text-muted-foreground')}>
                        <td className={`${TABELA.celula} pr-3`}>{emFrase(s.situacao)}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{s.pedidos}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero}`}>{formatarReais(s.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="cartao p-5">
                <h2 className="mb-3 font-titulo text-lg font-semibold">Por forma de pagamento</h2>
                <table aria-label="Por forma de pagamento" className={TABELA.tabela}>
                  <thead>
                    <tr>
                      <th className={TABELA.cabeca}>Forma</th>
                      <th className={`${TABELA.cabeca} text-right`}>Pedidos</th>
                      <th className={`${TABELA.cabeca} text-right`}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porForma.map((f) => (
                      <tr key={f.forma} className={cn(!f.pedidos && 'text-muted-foreground')}>
                        <td className={`${TABELA.celula} pr-3`}>{emFrase(f.nome)}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{f.pedidos}</td>
                        <td className={`${TABELA.celula} ${TABELA.numero}`}>{formatarReais(f.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
