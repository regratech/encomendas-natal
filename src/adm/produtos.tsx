import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Copy, Package, Plus, Search, Star, Store } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useEhORegra3, useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { useCategorias, useConfiguracao, useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { categoriasDaTela } from '@/dominio/categorias';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { precoDeVenda } from '@/dominio/precificacao';
import { podeAcessar } from '@/dominio/permissoes';
import {
  apareceNaLoja,
  comDisponibilidade,
  disponibilidadeDe,
  DISPONIBILIDADES,
  estaAVenda,
  temPrecoDeVenda,
  vendidoPorPeso,
  type Disponibilidade,
  type Embalagem,
  type Produto,
} from '@/dominio/produtos';
import { alternarDestaque, comoMostrarTodasDe, destaquesDe, MAXIMO_DE_DESTAQUES_POR_CATEGORIA } from '@/dominio/todas-na-vitrine';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { useSalvarConfiguracao } from './usar-salvar-configuracao';
import { JanelaDoProduto } from './janela-do-produto';
import { JanelaDasCategorias } from './janela-das-categorias';
import { JanelaDoProdutoNovo } from './novo-produto';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { semAcento, VerEmNossosModelos } from './produtos-festasalva';
import { BarraDaSelecao, BOTAO_DA_BARRA, PilulasDeCategoria } from './selecao-em-lote';
import { useNaBiblioteca } from './na-biblioteca';
import { AvisarAsLojas } from './nossos-modelos';
import { AVISO_DE_EXCLUIR_DA_BIBLIOTECA, PUBLICADO, RASCUNHO, SEM_RECEITA_NAO_APARECE } from '@/dominio/biblioteca';
import { criarCaixaDeEntrada } from '@/dados/caixa-de-entrada';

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
  { id: 'do-regra3', titulo: 'Produtos Festa salva', icone: Copy },
];

/** O produto está na aba? "Produtos Festa salva" (antes "Do Regra 3") são os copiados de lá (`origemNoRegra3`); no próprio Regra 3, todos são dele. */
function estaNaAba(p: Produto, aba: AbaDosProdutos, ehRegra3: boolean, biblioteca = false): boolean {
  // na biblioteca dos modelos (12/11/2026): uma lista só, com todos
  if (biblioteca) return true;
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
 * vitrine" para os selecionados. Também desde 10/11/2026: a aba "Do Regra 3" chama-se "Produtos Festa salva", as pílulas
 * de categoria de Receitas filtram a aba (voltam a "Todas" ao trocar de aba) e, nela, a busca fica na barra do painel do
 * Regra 3; os copiados que a lista do Regra 3 não mostra ficam embaixo, com o título "Já no seu cardápio".
 * Proposta 12 (10/11/2026): copiar do Festa salva fica só em Nossos modelos. A aba "Produtos Festa salva" é a lista dos
 * que a loja já copiou, igual às outras abas (a busca, as pílulas, a seleção com "Pôr na vitrine" e "Tirar da vitrine"),
 * com "Ver em Nossos modelos" para copiar outros (o painel de importar saiu daqui).
 */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const categorias = useCategorias();
  const [aberto, setAberto] = useState<string | null>(null);
  // "Novo produto" vindo de Modelos da Administração geral (11/11/2026): `?novo=1` já abre a janela do produto novo
  const [parametros] = useSearchParams();
  const [novo, setNovo] = useState(() => parametros.get('novo') === '1');
  const [categoriasAbertas, setCategoriasAbertas] = useState(false);
  const [aba, setAba] = useState<AbaDosProdutos>('meus-produtos');
  const ehRegra3 = useEhORegra3();
  const { perfil } = useSessaoAdm();
  // na biblioteca dos modelos (12/11/2026): sem abas, vitrine nem estrelas; "Publicado para as lojas" ou "Rascunho",
  // "Avisar as lojas" e "Excluir"
  const biblioteca = useNaBiblioteca();
  const consultas = useQueryClient();
  const [excluindo, setExcluindo] = useState(false);
  const excluir = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await biblioteca!.excluir('produto', id);
    },
    onSuccess: async () => {
      setExcluindo(false);
      setMarcados(new Set());
      await consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });
  const abas = ehRegra3 ? ABAS_DOS_PRODUTOS.filter((a) => a.id !== 'do-regra3') : ABAS_DOS_PRODUTOS;
  const pronto = !!produtos.data && !!embalagens.data && !!categorias.data;
  const erro = produtos.isError || embalagens.isError || categorias.isError;
  // na ordem da lista do buffet (04/11/2026); o produto antigo de uma categoria fora da lista fica numa com o nome gravado
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const termo = semAcento(busca.trim());
  const daAba = pronto ? produtos.data!.filter((p) => estaNaAba(p, aba, ehRegra3, !!biblioteca)) : [];
  // as pílulas: as categorias que a aba tem, na ordem da lista do buffet
  const guardadas = daAba.map((p) => p.categoria);
  const categoriasDaAba = categoriasDaTela(categorias.data ?? [], guardadas).filter((c) => guardadas.includes(c));
  const lista = daAba.filter((p) => (!termo || semAcento(p.nome).includes(termo)) && (categoria === null || p.categoria === categoria));
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  // só contam os que estão à vista (a aba e a busca)
  const selecionados = lista.filter((p) => marcados.has(p.id)).map((p) => p.id);
  const emLote = useMudarDisponibilidadeEmLote();
  // os destaques de "Todas" (12/11/2026): a estrela só em "Na vitrine" e só quando a loja mostra com "Ver todas"
  const configuracao = useConfiguracao();
  const comEstrelas = !biblioteca && aba === 'na-vitrine' && !!configuracao.data && comoMostrarTodasDe(configuracao.data.comoMostrarTodas) === 'com-ver-todas';
  const destaques = destaquesDe(configuracao.data?.destaquesNaCategoria);
  const salvarDestaques = useSalvarConfiguracao(() => undefined);
  function alternar(id: string) {
    // a lista é relida na hora de gravar (outra estrela pode ter acabado de ser salva)
    salvarDestaques.mutate((guardada) => {
      const nova = alternarDestaque(destaquesDe(guardada.destaquesNaCategoria), id, produtos.data ?? []);
      return nova ? { destaquesNaCategoria: nova } : {};
    });
  }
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
  const campoDeBusca = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
      <Input type="search" aria-label="Buscar produto" placeholder="Nome do produto" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </div>
  );
  const pilulas = categoriasDaAba.length > 0 && <PilulasDeCategoria categorias={categoriasDaAba} ativa={categoria} aoEscolher={setCategoria} />;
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
              {(aba === 'na-vitrine' || biblioteca) && (
                <Button variant="outline" onClick={() => setCategoriasAbertas(true)}>
                  Categorias
                </Button>
              )}
              {/* "Novo produto" só em "Meus produtos" (pedido da dona de 11/11/2026) */}
              {(aba === 'meus-produtos' || biblioteca) && (
                <Button onClick={() => setNovo(true)}>
                  <Plus aria-hidden /> Novo produto
                </Button>
              )}
            </div>
          )
        }
      />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {pronto && (
        <>
          {!biblioteca && (
          <div className="mb-6">
            <AbasDasSecoes
              rotulo="Produtos"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDosProdutos);
                setMarcados(new Set());
                setCategoria(null);
              }}
              partes={abas}
            />
          </div>
          )}
          <div role={biblioteca ? undefined : 'tabpanel'} id={biblioteca ? undefined : `painel-${aba}`} aria-labelledby={biblioteca ? undefined : `aba-${aba}`}>
            {/* proposta 12: copiar outros produtos do Festa salva é em Nossos modelos */}
            {!biblioteca && aba === 'do-regra3' && podeAcessar(perfil, 'nossos-modelos') && <VerEmNossosModelos aba="produtos" />}
            <div className="mb-4">{campoDeBusca}</div>
            {pilulas}
            {lista.length > 0 && (
              // como em Pedidos: a seleção sempre à mão; as ações só com algum selecionado
              <BarraDaSelecao
                visiveis={lista.length}
                selecionados={selecionados.length}
                ocupado={emLote.isPending}
                aoMarcarTodos={(sim) => setMarcados(sim ? new Set(lista.map((p) => p.id)) : new Set())}
                aoLimpar={() => setMarcados(new Set())}
              >
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={emLote.isPending} onClick={() => mudarEmLote('a-venda')}>
                  {biblioteca ? 'Publicar' : 'Pôr na vitrine'}
                </Button>
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={emLote.isPending} onClick={() => mudarEmLote('oculto')}>
                  {biblioteca ? 'Voltar a rascunho' : 'Tirar da vitrine'}
                </Button>
                {biblioteca && (
                  <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={excluir.isPending || selecionados.length === 0} onClick={() => (excluir.reset(), setExcluindo(true))}>
                    Excluir
                  </Button>
                )}
              </BarraDaSelecao>
            )}
            {emLote.isError && <Alerta>{emLote.error instanceof Error ? emLote.error.message : String(emLote.error)}</Alerta>}
            {biblioteca && excluindo && selecionados.length > 0 && (
              <div role="alertdialog" aria-label="Excluir produtos" className="cartao mb-4 grid gap-3 p-4">
                <p className="text-sm">{`${selecionados.length === 1 ? '1 produto' : `${selecionados.length} produtos`}: ${AVISO_DE_EXCLUIR_DA_BIBLIOTECA}`}</p>
                {excluir.isError && <Alerta className="mb-0">{excluir.error instanceof Error ? excluir.error.message : 'Não foi possível excluir.'}</Alerta>}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" disabled={excluir.isPending} onClick={() => setExcluindo(false)}>
                    Cancelar
                  </Button>
                  <Button variant="destructive" size="sm" disabled={excluir.isPending} onClick={() => excluir.mutate(selecionados)}>
                    Excluir
                  </Button>
                </div>
              </div>
            )}
            {comEstrelas && salvarDestaques.isError && (
              <Alerta>{salvarDestaques.error instanceof Error ? salvarDestaques.error.message : 'Não foi possível salvar.'}</Alerta>
            )}
            {secoes.map((s) => (
              <ListaDaCategoria
                key={s.categoria}
                categoria={s.categoria}
                produtos={s.itens}
                embalagens={embalagens.data!}
                aoAbrir={setAberto}
                marcados={marcados}
                aoMarcar={marcar}
                biblioteca={!!biblioteca}
                estrelas={
                  comEstrelas
                    ? {
                        marcados: destaques,
                        // contam os da categoria inteira (também os que a busca escondeu)
                        naCategoria: destaques.filter((d) => produtos.data!.find((p) => p.id === d)?.categoria === s.categoria).length,
                        ocupado: salvarDestaques.isPending,
                        aoAlternar: alternar,
                      }
                    : undefined
                }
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
  estrelas,
  biblioteca = false,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
  aoAbrir(id: string): void;
  marcados: ReadonlySet<string>;
  aoMarcar(id: string, sim: boolean): void;
  /** Na biblioteca dos modelos: "Publicado para as lojas" ou "Rascunho" e "Avisar as lojas", no lugar da vitrine. */
  biblioteca?: boolean;
  /** A estrela "Destaque na categoria" (12/11/2026): os marcados, quantos a categoria já tem e o que fazer ao clicar. */
  estrelas?: { marcados: readonly string[]; naCategoria: number; ocupado: boolean; aoAlternar(id: string): void };
}) {
  const mudar = useMudarDisponibilidade();
  const [caixa] = useState(() => (biblioteca ? criarCaixaDeEntrada() : null));
  const cheia = !!estrelas && estrelas.naCategoria >= MAXIMO_DE_DESTAQUES_POR_CATEGORIA;
  return (
    <section aria-label={categoria} className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="sobretitulo">{categoria}</h2>
        {estrelas && (
          <p className="flex items-center gap-1 text-[12px] text-muted-foreground">
            <Star className="h-3.5 w-3.5 fill-primary text-primary" aria-hidden />
            <span className="numeros">{`${estrelas.naCategoria} de ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA}`}</span>
            <span aria-hidden>·</span>
            <span>{`Até ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA} por categoria.`}</span>
          </p>
        )}
      </div>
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
                      {/* o produto por peso (27/11/2026): o preço é o do kg, como a vitrine mostra */}
                      {preco !== null && vendidoPorPeso(p) && ' / kg'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
                </button>
              </div>
              {biblioteca ? (
                <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2 sm:w-auto sm:flex-nowrap sm:border-l sm:border-t-0">
                  {!p.receitaId && <span className="text-[12px] text-muted-foreground">{SEM_RECEITA_NAO_APARECE}</span>}
                  <Seletor
                    compacto
                    classeDoContorno="flex-1 sm:w-[13.5rem] sm:flex-none"
                    aria-label={`${p.nome}: publicado para as lojas`}
                    value={disponibilidadeDe(p) === 'oculto' ? 'oculto' : 'a-venda'}
                    onChange={(e) => mudar.mutate({ id: p.id, disponibilidade: e.target.value as Disponibilidade })}
                    className={cn('font-semibold', disponibilidadeDe(p) !== 'oculto' ? 'text-primary-forte' : 'text-muted-foreground')}
                  >
                    {/* publicar pede o preço de venda, como pôr na vitrine (as lojas recebem o preço) */}
                    <option value="a-venda" disabled={!temPrecoDeVenda(p)}>
                      {PUBLICADO}
                    </option>
                    <option value="oculto">{RASCUNHO}</option>
                  </Seletor>
                  {caixa && <AvisarAsLojas caixa={caixa} item="produto" id={p.id} nome={p.nome} />}
                </div>
              ) : (
              <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2 sm:w-auto sm:flex-nowrap sm:border-l sm:border-t-0">
                {estrelas &&
                  (() => {
                    const ligada = estrelas.marcados.includes(p.id);
                    const rotulo = ligada ? 'Tirar o destaque' : cheia ? `Já há ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA} destaques nesta categoria` : 'Destacar na categoria';
                    return (
                      <button
                        type="button"
                        aria-label="Destaque na categoria"
                        aria-pressed={ligada}
                        title={rotulo}
                        disabled={estrelas.ocupado || (!ligada && cheia)}
                        onClick={() => estrelas.aoAlternar(p.id)}
                        className={cn(
                          'grid h-9 w-9 shrink-0 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
                          ligada ? 'border-primary bg-accent text-primary-forte' : 'border-input text-fraca hover:border-primary/50 hover:text-foreground',
                        )}
                      >
                        <Star className={cn('h-4 w-4', ligada && 'fill-current')} aria-hidden />
                      </button>
                    );
                  })()}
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
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
