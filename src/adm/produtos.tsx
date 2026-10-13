import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { faltaAFoto, semFoto } from '@/dominio/cadastro-de-produto';
import { arredondar, formatarReais, numeroBR } from '@/dominio/dinheiro';
import { precoDeVenda, simulacao } from '@/dominio/precificacao';
import {
  CATEGORIAS,
  comDisponibilidade,
  disponibilidadeDe,
  DISPONIBILIDADES,
  estaAVenda,
  modoDePrecoDe,
  temPrecoDeVenda,
  type Disponibilidade,
  type Embalagem,
  type Produto,
} from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { SeloSemFoto } from './cadastro-do-produto';
import { JanelaDoProduto } from './janela-do-produto';
import { JanelaDoProdutoNovo } from './novo-produto';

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
 * Visível ou Fora Da Vitrine) de cada um; um clique abre a janela do produto. "Novo Produto" cadastra um à mão.
 */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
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
      <Cabecalho
        titulo="Produtos"
        acao={
          pronto && (
            <Button onClick={() => setNovo(true)}>
              <Plus aria-hidden /> Novo Produto
            </Button>
          )
        }
      />
      {pronto ? null : erro ? <Alerta>Não Foi Possível Carregar Os Produtos.</Alerta> : <Carregando />}
      {pronto && (
        <div className="mb-6 w-40">
          <Campo rotulo="PAX (Pessoas)" inputMode="numeric" placeholder="Ex.: 30" value={pax} onChange={(e) => setPax(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </div>
      )}
      {secoes.map((s) => (
        <ListaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} pessoas={pessoas} aoAbrir={setAberto} />
      ))}
      {produtoAberto && <JanelaDoProduto key={produtoAberto.id} produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
      {novo && pronto && <JanelaDoProdutoNovo embalagens={embalagens.data!} aoFechar={() => setNovo(false)} />}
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
  const mudar = useMudarDisponibilidade();
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3">{categoria}</h2>
      <ul className="cartao overflow-hidden">
        {produtos.map((p) => {
          const embalagem = embalagens.find((e) => e.id === p.embalagemId);
          const preco = precoDeVenda(p, embalagem);
          // A conta "para N pessoas" é a da planilha: só para os produtos da planilha no Preço Calculado.
          const conta = pessoas && !p.criadoNoAdm && modoDePrecoDe(p) === 'calculado' ? simulacao(p, embalagem, pessoas) : null;
          const aVenda = estaAVenda(p);
          return (
            <li key={p.id} className="flex flex-wrap items-stretch border-t border-border/60 first:border-t-0 sm:flex-nowrap">
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:basis-0"
              >
                <span className={cn('flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>
                  <span className="min-w-0">{p.nome}</span>
                  {semFoto(p) && <SeloSemFoto />}
                </span>
                <span className={cn('numeros flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight', !aVenda && 'opacity-60')}>
                  <span className="text-muted-foreground">
                    {preco === null ? <span className="font-semibold">Sem Preço De Venda</span> : <b className="font-semibold text-foreground">{formatarReais(arredondar(preco))}</b>}
                  </span>
                  {conta && (
                    <>
                      <span className="text-muted-foreground">
                        Para {pessoas} Pessoas: <b className="font-semibold text-primary-forte">{formatarReais(conta.precoDeVenda)}</b>
                      </span>
                      <span className="text-fraca">≈ {numeroBR(conta.quantidade, 1)} {conta.quantidade === 1 ? 'Unidade' : 'Unidades'}</span>
                    </>
                  )}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
              </button>
              <div className="flex w-full shrink-0 items-center border-t border-border/60 px-3 py-2 sm:w-[11.5rem] sm:border-l sm:border-t-0">
                <Seletor
                  compacto
                  aria-label={`${p.nome}: Disponibilidade`}
                  value={disponibilidadeDe(p)}
                  onChange={(e) => mudar.mutate({ id: p.id, disponibilidade: e.target.value as Disponibilidade })}
                  className={cn('font-semibold', aVenda ? 'text-primary-forte' : 'text-muted-foreground')}
                >
                  {DISPONIBILIDADES.map((d) => (
                    // sem preço de venda (Preço Calculado ainda sem fórmula), o produto só fica Fora Da Vitrine
                    // e sem foto, quem está Fora Da Vitrine não vai para a loja (a foto é obrigatória para vender)
                    <option key={d.id} value={d.id} disabled={d.id !== 'oculto' && (!temPrecoDeVenda(p) || faltaAFoto({ ...p, disponibilidade: d.id }, p))}>
                      {d.nome}
                    </option>
                  ))}
                </Seletor>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
