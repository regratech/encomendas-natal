import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Copy, Package, Plus, Search, Store, X } from 'lucide-react';
import { useState } from 'react';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useEhORegra3 } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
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
import { copiaNoBuffet, PainelProdutosFestasalva, semAcento, useProdutosFestasalva } from './produtos-festasalva';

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
 * A mesma troca para os selecionados de uma vez (10/11/2026), um depois do outro. "Pôr na vitrine" pula o que não tem
 * preço de venda, como o botão da linha (que fica desativado).
 */
function useMudarDisponibilidadeEmLote() {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, disponibilidade }: { ids: string[]; disponibilidade: Disponibilidade }) => {
      for (const id of ids) {
        const guardado = (await produtos.listar()).find((x) => x.id === id);
        if (guardado && (disponibilidade === 'oculto' || temPrecoDeVenda(guardado))) await produtos.salvar(comDisponibilidade(guardado, disponibilidade));
      }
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
 * pelo buffet; a página abre nela) e "Do Regra 3" (some no próprio Regra 3, onde tudo é "meu"). Esta última "já
 * é a janela" (09/11/2026): mostra a lista do Regra 3 para importar e excluir (o botão do alto saiu), com "Já no seu
 * cardápio" abrindo a cópia do buffet; embaixo, os copiados que a lista não mostra (o original saiu da vitrine do Regra 3,
 * ou quem vê não é o administrador), para nenhum ficar sem caminho. Desde 10/11/2026: "Categorias" só na aba "Na
 * vitrine"; em todas as abas, a busca pelo nome (lupa) e uma caixinha em cada linha, com "Pôr na vitrine" e "Tirar da
 * vitrine" para os selecionados.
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
  const festasalva = useProdutosFestasalva();
  // na aba "Do Regra 3", as cópias que a lista do Regra 3 já leva até a janela não se repetem embaixo
  const naListaDoRegra3 = new Set(
    pronto ? (festasalva.data ?? []).filter((x) => x.noCardapio).flatMap((x) => copiaNoBuffet(produtos.data!, x.id)?.id ?? []) : [],
  );
  const [busca, setBusca] = useState('');
  const termo = semAcento(busca.trim());
  const lista = pronto
    ? produtos.data!.filter(
        (p) => estaNaAba(p, aba, ehRegra3) && !(aba === 'do-regra3' && naListaDoRegra3.has(p.id)) && (!termo || semAcento(p.nome).includes(termo)),
      )
    : [];
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  // só contam os que estão à vista (a aba e a busca)
  const selecionados = lista.filter((p) => marcados.has(p.id)).map((p) => p.id);
  const todosMarcados = lista.length > 0 && selecionados.length === lista.length;
  const emLote = useMudarDisponibilidadeEmLote();
  function marcar(id: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }
  function mudarEmLote(disponibilidade: Disponibilidade) {
    emLote.mutate({ ids: selecionados, disponibilidade }, { onSuccess: () => setMarcados(new Set()) });
  }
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
              {aba === 'na-vitrine' && (
                <Button variant="outline" onClick={() => setCategoriasAbertas(true)}>
                  Categorias
                </Button>
              )}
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
            <AbasDasSecoes
              rotulo="Produtos"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDosProdutos);
                setMarcados(new Set());
              }}
              partes={abas}
            />
          </div>
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            <div className="relative mb-4">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar produto" placeholder="Nome do produto" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {aba === 'do-regra3' && (
              <PainelProdutosFestasalva
                busca={busca}
                abrirACopia={(idNoRegra3) => {
                  const copia = copiaNoBuffet(produtos.data!, idNoRegra3);
                  return copia && { aoClicar: () => setAberto(copia.id) };
                }}
              />
            )}
            {lista.length > 0 && (
              // como em Pedidos: a seleção sempre à mão; as ações só com algum selecionado
              <div
                className={cn(
                  'mb-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-1.5 transition-colors',
                  selecionados.length > 0 ? 'border-primary/30 bg-accent/70 shadow-cartao' : 'border-transparent',
                )}
              >
                <CaixaDeSelecao
                  rotulo="Selecionar todos os visíveis"
                  classeDoContorno="items-center text-[13px] font-medium"
                  checked={todosMarcados}
                  indeterminado={selecionados.length > 0 && !todosMarcados}
                  disabled={emLote.isPending}
                  onChange={(e) => setMarcados(e.target.checked ? new Set(lista.map((p) => p.id)) : new Set())}
                />
                <p role="status" className={cn('numeros text-[13px]', selecionados.length > 0 ? 'font-semibold text-primary-forte' : 'text-muted-foreground')}>
                  {selecionados.length === 0 ? 'Nenhum selecionado' : selecionados.length === 1 ? '1 selecionado' : `${selecionados.length} selecionados`}
                </p>
                {selecionados.length > 0 && (
                  <div role="group" aria-label="Ações em lote" className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                    <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" disabled={emLote.isPending} onClick={() => mudarEmLote('a-venda')}>
                      Pôr na vitrine
                    </Button>
                    <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" disabled={emLote.isPending} onClick={() => mudarEmLote('oculto')}>
                      Tirar da vitrine
                    </Button>
                    <span aria-hidden className="mx-0.5 hidden h-5 w-px bg-primary/20 sm:block" />
                    <Button variant="ghost" size="sm" className="flex-1 text-primary-forte sm:flex-none" onClick={() => setMarcados(new Set())}>
                      <X aria-hidden />
                      Limpar seleção
                    </Button>
                  </div>
                )}
              </div>
            )}
            {emLote.isError && <Alerta>{emLote.error instanceof Error ? emLote.error.message : String(emLote.error)}</Alerta>}
            {secoes.map((s) => (
              <ListaDaCategoria
                key={s.categoria}
                categoria={s.categoria}
                produtos={s.itens}
                embalagens={embalagens.data!}
                aoAbrir={setAberto}
                marcados={marcados}
                aoMarcar={marcar}
              />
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
  marcados,
  aoMarcar,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
  aoAbrir(id: string): void;
  marcados: ReadonlySet<string>;
  aoMarcar(id: string, sim: boolean): void;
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
            <li
              key={p.id}
              className={cn('flex flex-wrap items-stretch border-t border-border/60 first:border-t-0 sm:flex-nowrap', marcados.has(p.id) && 'bg-accent/40')}
            >
              <div className="flex min-w-0 flex-1 basis-full items-stretch sm:basis-0">
                <div className="flex shrink-0 items-center pl-4">
                  <CaixaDeSelecao aria-label={`Selecionar ${p.nome}`} checked={marcados.has(p.id)} onChange={(e) => aoMarcar(p.id, e.target.checked)} />
                </div>
                <button
                  type="button"
                  onClick={() => aoAbrir(p.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-3 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className={cn('min-w-0 flex-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>{emFrase(p.nome)}</span>
                  <span className={cn('numeros flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight', !aVenda && 'opacity-60')}>
                    <span className="text-muted-foreground">
                      {preco === null ? <span className="font-semibold">Sem preço de venda</span> : <b className="font-semibold text-foreground">{formatarReais(arredondar(preco))}</b>}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
                </button>
              </div>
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
