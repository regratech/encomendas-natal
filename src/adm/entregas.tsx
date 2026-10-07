import { useQuery } from '@tanstack/react-query';
import { Car, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AvisarCliente, EscolherVeiculo, nomeDoVeiculo } from '@/adm/escolher-veiculo';
import { useMudarEntrega } from '@/adm/usar-mudar-entrega';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { useVeiculos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { SITUACOES_DA_ENTREGA, numeroDoPedido, type Pedido, type SituacaoDaEntrega } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

const BOTAO_SETA =
  'grid h-7 w-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

function CartaoDaEntrega(props: {
  pedido: Pedido;
  indice: number;
  ocupado: boolean;
  veiculo: string | null;
  aoMover(s: SituacaoDaEntrega): void;
  aoArrastar(id: string | null): void;
}) {
  const { pedido: p, indice, ocupado, veiculo, aoMover, aoArrastar } = props;
  const anterior = SITUACOES_DA_ENTREGA[indice - 1];
  const proxima = SITUACOES_DA_ENTREGA[indice + 1];
  return (
    <li
      draggable
      onDragStart={(e) => {
        if (ocupado) return e.preventDefault(); // um movimento está sendo salvo
        e.dataTransfer.setData('text/plain', p.id);
        e.dataTransfer.effectAllowed = 'move';
        aoArrastar(p.id);
      }}
      onDragEnd={() => aoArrastar(null)}
      // nunca mais largo que a coluna: a largura é a da coluna e o conteúdo encolhe por dentro
      className="cartao grid w-full min-w-0 cursor-grab grid-cols-[minmax(0,1fr)] gap-2 p-3 text-sm active:cursor-grabbing"
    >
      <div className="flex items-baseline justify-between gap-2">
        <Link to={`/adm/pedidos/${p.id}`} className="numeros shrink-0 font-semibold text-primary-forte underline-offset-4 hover:underline">
          {numeroDoPedido(p.numero)}
        </Link>
        <span className="numeros whitespace-nowrap text-[13px] font-semibold">{formatarReais(p.total)}</span>
      </div>
      <p className="truncate">{p.dados.nomeCompleto}</p>
      {p.entrega && <p className="numeros -mt-1 truncate text-[12px] text-muted-foreground">{rotuloDaEntrega(p.entrega)}</p>}
      {veiculo && (
        <p className="-mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
          <Car className="h-3.5 w-3.5 shrink-0 text-primary-forte" aria-hidden />
          <span className="numeros truncate">{veiculo}</span>
        </p>
      )}
      {/* se o selo e as setas não couberem lado a lado, as setas descem e ficam à direita */}
      <div className="flex flex-wrap items-center gap-1">
        <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" compacto />
        <span className="ml-auto flex shrink-0">
          <AvisarCliente pedido={p} icone />
          {anterior && (
            <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={`Voltar para ${anterior}`} onClick={() => aoMover(anterior)}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
          {proxima && (
            <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={`Avançar para ${proxima}`} onClick={() => aoMover(proxima)}>
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/** `/adm/entregas`: um quadro com uma coluna por situação da entrega; o pedido anda pelas setas ou arrastando. */
export function Entregas() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const mover = useMudarEntrega();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<SituacaoDaEntrega | null>(null);
  const veiculos = useVeiculos();
  // Pedido que vai para "Em transporte" esperando a escolha do veículo.
  const [indoParaTransporte, setIndoParaTransporte] = useState<Pedido | null>(null);

  function moverPara(id: string, situacao: SituacaoDaEntrega) {
    const p = lista.data?.find((x) => x.id === id);
    if (!p || p.situacaoDaEntrega === situacao) return;
    if (situacao === 'Em transporte') return setIndoParaTransporte(p);
    mover.mutate({ id, situacao });
  }

  return (
    <>
      <Cabecalho titulo="Entregas" />
      {mover.isError && <Alerta>Não foi possível salvar.</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : (
        // O quadro tem contêiner próprio: no computador vai de ponta a ponta da tela e rola para o lado só aqui dentro.
        <div data-quadro className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-[calc(50%-50vw)] lg:px-8">
          <div className="mx-auto flex w-max gap-3">
            {SITUACOES_DA_ENTREGA.map((situacao, indice) => {
              const daColuna = (lista.data ?? []).filter((p) => !p.excluidoEm && p.situacaoDaEntrega === situacao);
              return (
                <section
                  key={situacao}
                  aria-labelledby={`coluna-${indice}`}
                  onDragOver={(e) => {
                    if (!arrastando) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setAlvo(situacao);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAlvo((a) => (a === situacao ? null : a));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/plain') || arrastando;
                    setAlvo(null);
                    setArrastando(null);
                    if (id && !mover.isPending) moverPara(id, situacao);
                  }}
                  className={cn(
                    'flex min-h-48 w-[256px] shrink-0 flex-col gap-3 rounded-xl border border-border/70 bg-muted/50 p-2.5 transition-colors',
                    alvo === situacao && 'border-primary bg-accent/60',
                  )}
                >
                  <header className="flex items-center justify-between gap-2 px-1">
                    <h2 id={`coluna-${indice}`} className="sobretitulo">
                      {situacao}
                    </h2>
                    <span className="numeros rounded-full bg-background px-2 text-[12px] font-semibold text-muted-foreground">{daColuna.length}</span>
                  </header>
                  <ul className="grid gap-2">
                    {daColuna.map((p) => (
                      <CartaoDaEntrega
                        key={p.id}
                        pedido={p}
                        indice={indice}
                        ocupado={mover.isPending}
                        veiculo={nomeDoVeiculo(p.veiculoId, veiculos.data)}
                        aoMover={(s) => moverPara(p.id, s)}
                        aoArrastar={setArrastando}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
      <EscolherVeiculo
        aberta={!!indoParaTransporte}
        atual={indoParaTransporte?.veiculoId}
        aoCancelar={() => setIndoParaTransporte(null)}
        aoEscolher={(veiculoId) => {
          if (indoParaTransporte) mover.mutate({ id: indoParaTransporte.id, situacao: 'Em transporte', veiculoId });
          setIndoParaTransporte(null);
        }}
      />
    </>
  );
}
