import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { formatarReais } from '@/dominio/dinheiro';
import { linhaDaPlanilha } from '@/dominio/precificacao';
import { CATEGORIAS, type Embalagem, type Produto } from '@/dominio/produtos';
import { JanelaDoProduto } from './janela-do-produto';

/** `/adm/produtos`: os produtos em lista, por categoria; um clique abre a janela com as informações da planilha do produto. */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const [aberto, setAberto] = useState<string | null>(null);
  const pronto = !!produtos.data && !!embalagens.data;
  const erro = produtos.isError || embalagens.isError;
  const secoes = CATEGORIAS.map((categoria) => ({ categoria, itens: (pronto ? produtos.data! : []).filter((p) => p.categoria === categoria) })).filter((s) => s.itens.length > 0);
  // O produto vem sempre da consulta: depois de salvar na janela, ela e a lista mostram o valor novo.
  const produtoAberto = pronto ? produtos.data!.find((p) => p.id === aberto) : undefined;

  return (
    <>
      <Cabecalho titulo="Produtos" />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {secoes.map((s) => (
        <ListaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} aoAbrir={setAberto} />
      ))}
      {produtoAberto && <JanelaDoProduto produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
    </>
  );
}

function ListaDaCategoria({ categoria, produtos, embalagens, aoAbrir }: { categoria: string; produtos: Produto[]; embalagens: Embalagem[]; aoAbrir(id: string): void }) {
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3">{categoria}</h2>
      <ul className="cartao overflow-hidden">
        {produtos.map((p) => {
          const l = linhaDaPlanilha(p, embalagens.find((e) => e.id === p.embalagemId));
          return (
            <li key={p.id} className="border-t border-border/60 first:border-t-0">
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1 font-medium leading-snug">{p.nome}</span>
                <span className="numeros flex shrink-0 flex-col items-end text-[13px] leading-tight sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="text-fraca">Custo {formatarReais(l.custo)}</span>
                  <span className="text-muted-foreground">
                    Venda <b className="font-semibold text-foreground">{formatarReais(l.valorTotalUnitario)}</b>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
