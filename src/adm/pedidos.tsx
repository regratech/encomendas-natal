import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLixeira } from '@/adm/usar-lixeira';
import { dataCurta } from '@/cliente/meus-pedidos';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { GRUPOS_DE_PEDIDOS, grupoDoPedido, numeroDoPedido, type GrupoDePedidos, type Pedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

const COLUNAS = 'md:grid-cols-[5rem_minmax(0,1fr)_6rem_7rem_11rem_11rem] md:items-center md:gap-x-4';

type Aba = 'Todos' | GrupoDePedidos | 'Lixeira';
const ABAS: Aba[] = ['Todos', ...GRUPOS_DE_PEDIDOS, 'Lixeira'];

/** Quais pedidos cada pílula mostra: Todos = os que não estão na lixeira; Lixeira = só os excluídos. */
function daAba(aba: Aba, lista: Pedido[]): Pedido[] {
  if (aba === 'Lixeira') return lista.filter((p) => p.excluidoEm);
  const ativos = lista.filter((p) => !p.excluidoEm);
  return aba === 'Todos' ? ativos : ativos.filter((p) => grupoDoPedido(p) === aba);
}

/**
 * `/adm/pedidos`: pílulas Todos, os 4 grupos e Lixeira (com contagem), do mais novo para o mais antigo (tabela no desktop,
 * cartões no celular). A Lixeira tem endereço próprio (`?aba=lixeira`), para o menu lateral levar direto a ela.
 */
export function Pedidos() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const [busca, setBusca] = useSearchParams();
  const naLixeira = busca.get('aba') === 'lixeira';
  const [grupo, setGrupo] = useState<Exclude<Aba, 'Lixeira'>>('Todos');
  const aba: Aba = naLixeira ? 'Lixeira' : grupo;
  function setAba(a: Aba) {
    if (a !== 'Lixeira') setGrupo(a);
    if ((a === 'Lixeira') !== naLixeira) setBusca(a === 'Lixeira' ? { aba: 'lixeira' } : {}, { replace: true });
  }
  const todos = lista.data ?? [];
  const daVez = daAba(aba, todos);

  return (
    <>
      <Cabecalho titulo="Pedidos" />
      {lista.isLoading ? (
        <Carregando />
      ) : !todos.length ? (
        <p className="cartao p-5">Nenhum pedido ainda.</p>
      ) : (
        <>
          <div role="group" aria-label="Grupos de pedidos" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
            {ABAS.map((a) => {
              const escolhido = a === aba;
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={escolhido}
                  onClick={() => setAba(a)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    a === 'Lixeira' && 'ml-auto',
                    escolhido ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {a === 'Lixeira' && <Trash2 className="h-3.5 w-3.5" aria-hidden />}
                  {a}
                  <span className={cn('numeros rounded-full px-1.5 text-[12px]', escolhido ? 'bg-primary-foreground/20' : 'bg-muted')}>{daAba(a, todos).length}</span>
                </button>
              );
            })}
          </div>
          {!daVez.length ? (
            <p className="cartao p-5 text-muted-foreground">{aba === 'Lixeira' ? 'A lixeira está vazia.' : 'Nenhum pedido aqui.'}</p>
          ) : aba === 'Lixeira' ? (
            <Lixeira pedidos={daVez} />
          ) : (
            <div className="text-sm">
              <div aria-hidden className={cn('sobretitulo hidden border-b border-border/80 px-4 pb-2 md:grid', COLUNAS)}>
                <span>Pedido</span>
                <span>Cliente</span>
                <span>Data</span>
                <span className="text-right">Total</span>
                <span>Pagamento</span>
                <span>Entrega</span>
              </div>
              <ul className="grid gap-3 md:gap-0">
                {daVez.map((p) => (
                  <li key={p.id} className="md:border-b md:border-border/60">
                    <Link
                      to={`/adm/pedidos/${p.id}`}
                      className={cn(
                        'cartao grid gap-2 p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        'md:rounded-none md:border-0 md:bg-transparent md:py-3 md:shadow-none md:hover:bg-muted/60',
                        COLUNAS,
                      )}
                    >
                      <span className="numeros font-semibold">{numeroDoPedido(p.numero)}</span>
                      <span className="min-w-0">
                        <span className="block truncate">{p.dados.nomeCompleto}</span>
                        {p.entrega && <span className="numeros block truncate text-[12px] text-muted-foreground">{rotuloDaEntrega(p.entrega)}</span>}
                      </span>
                      <span className="numeros text-muted-foreground">{dataCurta(p.criadoEm)}</span>
                      <span className="numeros font-semibold md:text-right">{formatarReais(p.total)}</span>
                      <span>
                        <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
                      </span>
                      <span>
                        <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Os pedidos excluídos: cada um com Restaurar e Apagar de vez (este pergunta antes). */
function Lixeira({ pedidos }: { pedidos: Pedido[] }) {
  const { restaurar, apagar } = useLixeira();
  const [aApagar, setAApagar] = useState<Pedido | null>(null);
  const ocupado = restaurar.isPending || apagar.isPending;

  return (
    <>
      {(restaurar.isError || apagar.isError) && <Alerta>Não foi possível salvar.</Alerta>}
      <ul className="grid gap-3 text-sm">
        {pedidos.map((p) => (
          <li key={p.id} className="cartao flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4">
            <Link
              to={`/adm/pedidos/${p.id}`}
              className="grid min-w-0 gap-0.5 rounded-sm transition-colors hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-baseline gap-3">
                <span className="numeros font-semibold">{numeroDoPedido(p.numero)}</span>
                <span className="min-w-0 truncate">{p.dados.nomeCompleto}</span>
                <span className="numeros font-semibold">{formatarReais(p.total)}</span>
              </span>
              <span className="numeros text-[12px] text-muted-foreground">Excluído em {dataCurta(p.excluidoEm!)}</span>
            </Link>
            <span className="ml-auto flex shrink-0 gap-2">
              <Button variant="outline" size="sm" disabled={ocupado} onClick={() => restaurar.mutate(p)}>
                <RotateCcw aria-hidden />
                Restaurar
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={ocupado} onClick={() => setAApagar(p)}>
                <Trash2 aria-hidden />
                Apagar de vez
              </Button>
            </span>
          </li>
        ))}
      </ul>

      <Dialog open={!!aApagar} onOpenChange={(aberta) => !aberta && setAApagar(null)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Apagar o pedido {aApagar ? numeroDoPedido(aApagar.numero) : ''} para sempre?</DialogTitle>
            <DialogDescription>O pedido e o comprovante somem e não dá para desfazer.</DialogDescription>
          </DialogHeader>
          {apagar.isError && <Alerta className="mb-0">Não foi possível apagar. Tente de novo.</Alerta>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAApagar(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={apagar.isPending}
              onClick={() => {
                if (!aApagar) return;
                apagar.mutate(aApagar, { onSuccess: () => setAApagar(null) });
              }}
            >
              Apagar de vez
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
