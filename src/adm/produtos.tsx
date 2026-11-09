import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Copy, Package, Plus, Store } from 'lucide-react';
import { useState } from 'react';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useEhORegra3 } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { useCategorias, useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { categoriasDaTela } from '@/dominio/categorias';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { precoDeVenda } from '@/dominio/precificacao';
import {
  apareceNaLoja,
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
import { emFrase } from '@/lib/titulo';
import { JanelaDoProduto } from './janela-do-produto';
import { JanelaDasCategorias } from './janela-das-categorias';
import { JanelaDoProdutoNovo } from './novo-produto';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { BotaoProdutosFestasalva } from './produtos-festasalva';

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

type AbaDosProdutos = 'na-vitrine' | 'meus-produtos' | 'do-regra3';
const ABAS_DOS_PRODUTOS: { id: AbaDosProdutos; titulo: string; icone: typeof Package }[] = [
  { id: 'na-vitrine', titulo: 'Na vitrine', icone: Store },
  { id: 'meus-produtos', titulo: 'Meus produtos', icone: Package },
  { id: 'do-regra3', titulo: 'Do Regra 3', icone: Copy },
];

/** O produto está na aba? "Do Regra 3" são os copiados de lá (`origemNoRegra3`); no próprio Regra 3, todos são dele. */
function estaNaAba(p: Produto, aba: AbaDosProdutos, ehRegra3: boolean): boolean {
  if (aba === 'na-vitrine') return apareceNaLoja(p);
  const doRegra3 = !ehRegra3 && !!p.origemNoRegra3;
  return aba === 'do-regra3' ? doRegra3 : !doRegra3;
}

/**
 * `/adm/produtos`: os produtos em lista, por categoria, com o preço de venda e a disponibilidade (À Venda, Esgotado
 * Visível ou Fora Da Vitrine) de cada um; um clique abre a janela do produto. "Novo Produto" cadastra um à mão. O PAX
 * (planejar evento) saiu desta página (pedido da dona de 04/11/2026). Abas (09/11/2026): "Na vitrine" (o que o cliente
 * vê: `apareceNaLoja`, À Venda ou Esgotado Visível e com preço de venda, de todas as origens), "Meus produtos" (os criados
 * pelo buffet; a página abre nela) e "Do Regra 3" (os copiados de lá; some no próprio Regra 3, onde tudo é "meu").
 */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const categorias = useCategorias();
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [categoriasAbertas, setCategoriasAbertas] = useState(false);
  const [aba, setAba] = useState<AbaDosProdutos>('meus-produtos');
  const ehRegra3 = useEhORegra3();
  const abas = ehRegra3 ? ABAS_DOS_PRODUTOS.filter((a) => a.id !== 'do-regra3') : ABAS_DOS_PRODUTOS;
  const pronto = !!produtos.data && !!embalagens.data && !!categorias.data;
  const erro = produtos.isError || embalagens.isError || categorias.isError;
  // na ordem da lista do buffet (04/11/2026); o produto antigo de uma categoria fora da lista fica numa com o nome gravado
  const lista = pronto ? produtos.data!.filter((p) => estaNaAba(p, aba, ehRegra3)) : [];
  const secoes = categoriasDaTela(categorias.data ?? [], lista.map((p) => p.categoria))
    .map((categoria) => ({ categoria, itens: lista.filter((p) => p.categoria === categoria) }))
    .filter((s) => s.itens.length > 0);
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
              <BotaoProdutosFestasalva />
              <Button variant="outline" onClick={() => setCategoriasAbertas(true)}>
                Categorias
              </Button>
              <Button onClick={() => setNovo(true)}>
                <Plus aria-hidden /> Novo produto
              </Button>
            </div>
          )
        }
      />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {pronto && (
        <>
          <div className="mb-6">
            <AbasDasSecoes rotulo="Produtos" deitadas ativa={aba} aoEscolher={(id) => setAba(id as AbaDosProdutos)} partes={abas} />
          </div>
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            {secoes.map((s) => (
              <ListaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} aoAbrir={setAberto} />
            ))}
          </div>
        </>
      )}
      {produtoAberto && <JanelaDoProduto key={produtoAberto.id} produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
      {categoriasAbertas && pronto && <JanelaDasCategorias produtos={produtos.data!} aoFechar={() => setCategoriasAbertas(false)} />}
      {novo && pronto && <JanelaDoProdutoNovo embalagens={embalagens.data!} aoFechar={() => setNovo(false)} />}
    </>
  );
}

function ListaDaCategoria({
  categoria,
  produtos,
  embalagens,
  aoAbrir,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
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
          const aVenda = estaAVenda(p);
          return (
            <li key={p.id} className="flex flex-wrap items-stretch border-t border-border/60 first:border-t-0 sm:flex-nowrap">
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:basis-0"
              >
                <span className={cn('min-w-0 flex-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>{emFrase(p.nome)}</span>
                <span className={cn('numeros flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight', !aVenda && 'opacity-60')}>
                  <span className="text-muted-foreground">
                    {preco === null ? <span className="font-semibold">Sem preço de venda</span> : <b className="font-semibold text-foreground">{formatarReais(arredondar(preco))}</b>}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
              </button>
              <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2 sm:w-auto sm:flex-nowrap sm:border-l sm:border-t-0">
                <Seletor
                  compacto
                  classeDoContorno="flex-1 sm:w-[11.5rem] sm:flex-none"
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
                {/* tirar da vitrine não apaga: o produto fica em "Meus produtos" (09/11/2026); sem preço de venda, o cliente não o vê
                    e ele só pode ficar fora (o "Pôr na vitrine" desativado) */}
                {!apareceNaLoja(p) ? (
                  <Button variant="outline" size="sm" className="shrink-0" disabled={!temPrecoDeVenda(p)} onClick={() => mudar.mutate({ id: p.id, disponibilidade: 'a-venda' })}>
                    Pôr na vitrine
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => mudar.mutate({ id: p.id, disponibilidade: 'oculto' })}>
                    Tirar da vitrine
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
