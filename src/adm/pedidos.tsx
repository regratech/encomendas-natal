import { useQuery } from '@tanstack/react-query';
import { Bell, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLixeira } from '@/adm/usar-lixeira';
import { useAvisoDePedidoNovo } from '@/adm/usar-aviso-de-pedido';
import { dataCurta } from '@/cliente/meus-pedidos';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import { GRUPOS_DE_PEDIDOS, grupoDoPedido, numeroDoPedido, type GrupoDePedidos, type Pedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

/**
 * A lista é uma tabela com rolagem lateral própria (em qualquer largura): as seis colunas cabem em 51rem; no celular
 * desliza-se a lista com o dedo, e a página nunca rola para o lado. O número do pedido fica preso à esquerda.
 */
const COLUNAS = 'grid grid-cols-[4.5rem_minmax(9rem,1fr)_5.5rem_6.5rem_11rem_8.5rem] items-center gap-x-3';
const LARGURA_MINIMA = 'min-w-[51rem]';
/** Rolagem lateral discreta: barra fina e uma sombra suave na borda direita enquanto há mais colunas para ver. */
const ROLAGEM =
  'max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:thin] [scrollbar-color:hsl(var(--borda-forte))_transparent] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border ' +
  '[background:linear-gradient(to_left,hsl(var(--fundo)),hsl(var(--fundo)/0))_right/2rem_100%_no-repeat_local,radial-gradient(farthest-side_at_100%_50%,hsl(var(--sombra)/0.14),transparent)_right/0.75rem_100%_no-repeat_scroll]';
const PRESA = 'sticky left-0 z-[1] -ml-3 bg-background pl-3 group-hover:bg-muted';

type Aba = 'Todos' | GrupoDePedidos | 'Lixeira';
const ABAS: Aba[] = ['Todos', ...GRUPOS_DE_PEDIDOS, 'Lixeira'];

/** Quais pedidos cada pílula mostra: Todos = os que não estão na lixeira; Lixeira = só os excluídos. */
function daAba(aba: Aba, lista: Pedido[]): Pedido[] {
  if (aba === 'Lixeira') return lista.filter((p) => p.excluidoEm);
  const ativos = lista.filter((p) => !p.excluidoEm);
  return aba === 'Todos' ? ativos : ativos.filter((p) => grupoDoPedido(p) === aba);
}

/** A pílula no endereço (`?aba=aguardando-pagamento`, `?aba=lixeira`…); Todos fica sem `aba`. */
const abaNoEndereco = (a: Aba) =>
  a
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-');

/**
 * `/adm/pedidos`: pílulas Todos, os 4 grupos e Lixeira (com contagem), do mais novo para o mais antigo, numa tabela com
 * rolagem lateral própria (no celular, todas as colunas ficam a um deslizar). A Lixeira só existe aqui, como pílula.
 * Cada pílula tem endereço próprio (`?aba=…`): ao voltar de um pedido, o filtro continua o mesmo.
 */
export function Pedidos() {
  const { pedidos } = useRepositorios();
const lista = useQuery({
  queryKey: ['pedidos-adm'],
  queryFn: () => pedidos.listar(),
  refetchInterval: 10_000, // consulta de novo a cada 10 segundos
  refetchIntervalInBackground: true, // continua mesmo com a aba em segundo plano
});
const { ativar, permissao } = useAvisoDePedidoNovo(lista.data);
  const [busca, setBusca] = useSearchParams();
  const aba: Aba = ABAS.find((a) => a !== 'Todos' && abaNoEndereco(a) === busca.get('aba')) ?? 'Todos';
  function setAba(a: Aba) {
    if (a !== aba) setBusca(a === 'Todos' ? {} : { aba: abaNoEndereco(a) }, { replace: true });
  }
  const todos = lista.data ?? [];
  const daVez = daAba(aba, todos);

  return (
    <>
      <Cabecalho titulo="Pedidos" />
      {permissao !== 'granted' && permissao !== 'indisponivel' && (
  <Button variant="outline" size="sm" className="mb-4" onClick={ativar}>
    <Bell aria-hidden />
    Ativar aviso de novo pedido
  </Button>
)}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não foi possível carregar os pedidos.</Alerta>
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
            <div role="region" aria-label="Lista de pedidos" tabIndex={0} data-rolagem-lateral className={cn('rounded-md text-sm focus-visible:ring-2 focus-visible:ring-ring', ROLAGEM)}>
              <div className={LARGURA_MINIMA}>
                <div aria-hidden className={cn('sobretitulo border-b border-border/80 px-3 pb-2', COLUNAS)}>
                  <span className={PRESA}>Pedido</span>
                  <span>Cliente</span>
                  <span>Data</span>
                  <span className="text-right">Total</span>
                  <span>Pagamento</span>
                  <span>Entrega</span>
                </div>
                <ul>
                  {daVez.map((p) => (
                    <li key={p.id} className="border-b border-border/60">
                      <Link
                        to={`/adm/pedidos/${p.id}`}
                        className={cn(
                          'group px-3 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                          COLUNAS,
                        )}
                      >
                        <span className={cn('numeros flex items-center self-stretch font-semibold', PRESA)}>{numeroDoPedido(p.numero)}</span>
                        <span className="min-w-0">
                          <span className="block truncate">{p.dados.nomeCompleto}</span>
                          {p.entrega && <span className="numeros block truncate text-[12px] text-muted-foreground">{rotuloDaEntrega(p.entrega)}</span>}
                        </span>
                        <span className="numeros text-muted-foreground">{dataCurta(p.criadoEm)}</span>
                        <span className="numeros text-right font-semibold">{formatarReais(p.total)}</span>
                        <span className="grid justify-items-start gap-0.5">
                          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
                          <span className="pl-1 text-[12px] text-muted-foreground">{nomeDaForma(p.formaDePagamento)}</span>
                        </span>
                        <span>
                          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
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
