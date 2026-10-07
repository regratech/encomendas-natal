import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Campo } from '@/componentes/campo';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { linhaDaPlanilha, simulacao } from '@/dominio/precificacao';
import { CATEGORIAS, estaAVenda, type Embalagem, type Produto } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { JanelaDoProduto } from './janela-do-produto';

/** Muda só `ativo` (À venda / Esgotado) no produto guardado, na hora: é um controle de estado, não de preço. */
function useMudarAVenda() {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) => {
      const guardado = (await produtos.listar()).find((x) => x.id === id);
      if (guardado) await produtos.salvar({ ...guardado, ativo });
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });
}

/** `/adm/produtos`: os produtos em lista, por categoria; um clique abre a janela com as informações da planilha do produto. */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const [aberto, setAberto] = useState<string | null>(null);
  // PAX (pessoas): só visualização; vazio = desligado.
  const [pax, setPax] = useState('');
  const pessoas = Number(pax) > 0 ? Number(pax) : null;
  const pronto = !!produtos.data && !!embalagens.data;
  const erro = produtos.isError || embalagens.isError;
  const secoes = CATEGORIAS.map((categoria) => ({ categoria, itens: (pronto ? produtos.data! : []).filter((p) => p.categoria === categoria) })).filter((s) => s.itens.length > 0);
  // O produto vem sempre da consulta: depois de salvar na janela, ela e a lista mostram o valor novo.
  const produtoAberto = pronto ? produtos.data!.find((p) => p.id === aberto) : undefined;

  return (
    <>
      <Cabecalho titulo="Produtos" />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {pronto && (
        <div className="mb-6 w-40">
          <Campo rotulo="PAX (pessoas)" inputMode="numeric" placeholder="Ex.: 30" value={pax} onChange={(e) => setPax(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </div>
      )}
      {secoes.map((s) => (
        <ListaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} pessoas={pessoas} aoAbrir={setAberto} />
      ))}
      {produtoAberto && <JanelaDoProduto produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
    </>
  );
}

function ListaDaCategoria({
  categoria,
  produtos,
  embalagens,
  pessoas,
  aoAbrir,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
  pessoas: number | null;
  aoAbrir(id: string): void;
}) {
  const mudarAVenda = useMudarAVenda();
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3">{categoria}</h2>
      <ul className="cartao overflow-hidden">
        {produtos.map((p) => {
          const embalagem = embalagens.find((e) => e.id === p.embalagemId);
          const l = linhaDaPlanilha(p, embalagem);
          const conta = pessoas ? simulacao(p, embalagem, pessoas) : null;
          const aVenda = estaAVenda(p);
          return (
            <li key={p.id} className="flex items-stretch border-t border-border/60 first:border-t-0">
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className={cn('min-w-0 flex-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>{p.nome}</span>
                <span className={cn('numeros flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight', !aVenda && 'opacity-60')}>
                  <span className="text-muted-foreground">
                    Venda <b className="font-semibold text-foreground">{formatarReais(l.valorTotalUnitario)}</b>
                  </span>
                  {conta && (
                    <>
                      <span className="text-muted-foreground">
                        Para {pessoas} pessoas: <b className="font-semibold text-primary-forte">{formatarReais(conta.precoDeVenda)}</b>
                      </span>
                      <span className="text-fraca">≈ {numeroBR(conta.quantidade, 1)} {conta.quantidade === 1 ? 'unidade' : 'unidades'}</span>
                    </>
                  )}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
              </button>
              <InterruptorAVenda nome={p.nome} aVenda={aVenda} aoMudar={(ativo) => mudarAVenda.mutate({ id: p.id, ativo })} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Interruptor "À venda / Esgotado" da linha: o trilho com a bolinha e, embaixo, o estado por escrito. */
function InterruptorAVenda({ nome, aVenda, aoMudar }: { nome: string; aVenda: boolean; aoMudar(ativo: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={aVenda}
      aria-label={`${nome}: à venda`}
      onClick={() => aoMudar(!aVenda)}
      className="flex w-[4.75rem] shrink-0 flex-col items-center justify-center gap-1 border-l border-border/60 px-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className={cn('relative h-5 w-9 rounded-full transition-colors', aVenda ? 'bg-primary' : 'bg-border')}>
        <span className={cn('absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform', aVenda && 'translate-x-4')} />
      </span>
      <span className={cn('text-[11px] font-semibold leading-none', aVenda ? 'text-primary-forte' : 'text-muted-foreground')}>{aVenda ? 'À venda' : 'Esgotado'}</span>
    </button>
  );
}
