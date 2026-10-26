import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useCadastro } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import type { Cadastro } from '@/dominio/fichas';
import { precoDeVenda } from '@/dominio/precificacao';
import {
  CATEGORIAS,
  comDisponibilidade,
  disponibilidadeDe,
  DISPONIBILIDADES,
  estaAVenda,
  temPrecoDeVenda,
  type Disponibilidade,
  type Embalagem,
  type Produto,
} from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { JanelaDoProduto } from './janela-do-produto';
import { JanelaDoProdutoNovo } from './novo-produto';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { BarraDoPax, calcularDoPax, JanelaDosIngredientes, LinhaDoPax, usePlanoDoPax, type PlanoDoPax } from './pax-dos-produtos';

/** Muda só a disponibilidade no produto guardado, na hora: é um controle de estado, não de preço. */
function useMudarDisponibilidade() {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disponibilidade }: { id: string; disponibilidade: Disponibilidade }) => {
      const guardado = (await produtos.listar()).find((x) => x.id === id);
      if (guardado) await produtos.salvar(comDisponibilidade(guardado, disponibilidade));
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });
}

/**
 * `/adm/produtos`: os produtos em lista, por categoria, com o preço de venda e a disponibilidade (À Venda, Esgotado
 * Visível ou Fora Da Vitrine) de cada um; um clique abre a janela do produto. "Novo Produto" cadastra um à mão. No alto,
 * o PAX (Pessoas): é por ele que a dona planeja um evento (16/10/2026, no lugar da antiga tela Planejar Evento), ver
 * `pax-dos-produtos.tsx`.
 */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const plano = usePlanoDoPax();
  const { cadastro } = useCadastro();
  const [ingredientes, setIngredientes] = useState(false);
  const calculado = useMemo(() => calcularDoPax(plano, produtos.data, cadastro), [plano, produtos.data, cadastro]);
  const pronto = !!produtos.data && !!embalagens.data;
  const erro = produtos.isError || embalagens.isError;
  const secoes = CATEGORIAS.map((categoria) => ({ categoria, itens: (pronto ? produtos.data! : []).filter((p) => p.categoria === categoria) })).filter((s) => s.itens.length > 0);
  // O produto vem sempre da consulta: depois de salvar na janela, ela e a lista mostram o valor novo.
  const produtoAberto = pronto ? produtos.data!.find((p) => p.id === aberto) : undefined;

  return (
    <>
      <Cabecalho
        titulo="Produtos"
        acao={
          pronto && (
            <div className="flex flex-wrap gap-2">
              <BotaoImportarPlanilha tipos={['produtos']} />
              <Button onClick={() => setNovo(true)}>
                <Plus aria-hidden /> Novo produto
              </Button>
            </div>
          )
        }
      />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {/* o PAX planeja o evento: consumo por pessoa, quantidades e ingredientes (16/10/2026) */}
      {pronto && <BarraDoPax plano={plano} aoVerIngredientes={() => setIngredientes(true)} />}
      {secoes.map((s) => (
        <ListaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} aoAbrir={setAberto} plano={plano} cadastro={cadastro} />
      ))}
      {ingredientes && plano.pessoas && <JanelaDosIngredientes plano={plano} calculado={calculado} aoFechar={() => setIngredientes(false)} />}
      {produtoAberto && <JanelaDoProduto key={produtoAberto.id} produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
      {novo && pronto && <JanelaDoProdutoNovo embalagens={embalagens.data!} aoFechar={() => setNovo(false)} />}
    </>
  );
}

function ListaDaCategoria({
  categoria,
  produtos,
  embalagens,
  aoAbrir,
  plano,
  cadastro,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
  aoAbrir(id: string): void;
  plano: PlanoDoPax;
  cadastro: Cadastro | undefined;
}) {
  const mudar = useMudarDisponibilidade();
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3">{categoria}</h2>
      <ul className="cartao overflow-hidden">
        {produtos.map((p) => {
          const embalagem = embalagens.find((e) => e.id === p.embalagemId);
          const preco = precoDeVenda(p, embalagem);
          const aVenda = estaAVenda(p);
          return (
            <li key={p.id} className={cn('flex flex-wrap items-stretch border-t border-border/60 first:border-t-0', plano.pessoas === null && 'sm:flex-nowrap')}>
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:basis-0"
              >
                <span className={cn('min-w-0 flex-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>{p.nome}</span>
                <span className={cn('numeros flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight', !aVenda && 'opacity-60')}>
                  <span className="text-muted-foreground">
                    {preco === null ? <span className="font-semibold">Sem preço de venda</span> : <b className="font-semibold text-foreground">{formatarReais(arredondar(preco))}</b>}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
              </button>
              <div className="flex w-full shrink-0 items-center border-t border-border/60 px-3 py-2 sm:w-[11.5rem] sm:border-l sm:border-t-0">
                <Seletor
                  compacto
                  aria-label={`${p.nome}: disponibilidade`}
                  value={disponibilidadeDe(p)}
                  onChange={(e) => mudar.mutate({ id: p.id, disponibilidade: e.target.value as Disponibilidade })}
                  className={cn('font-semibold', aVenda ? 'text-primary-forte' : 'text-muted-foreground')}
                >
                  {DISPONIBILIDADES.map((d) => (
                    // sem preço de venda (Preço Calculado ainda sem fórmula), o produto só fica Fora Da Vitrine
                    <option key={d.id} value={d.id} disabled={d.id !== 'oculto' && !temPrecoDeVenda(p)}>
                      {d.nome}
                    </option>
                  ))}
                </Seletor>
              </div>
              {plano.pessoas !== null && <LinhaDoPax produto={p} plano={plano} cadastro={cadastro} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
