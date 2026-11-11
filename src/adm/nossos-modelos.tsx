import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarHeart, Check, ChevronDown, ChevronRight, LibraryBig, Megaphone, Package, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { JanelaDeCompartilhar, resultadoDoEnvio } from '@/adm/janela-de-compartilhar';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { ContagemDaSelecao, PilulasDeCategoria } from '@/adm/selecao-em-lote';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { criarCaixaDeEntrada, type ClienteDaCaixa } from '@/dados/caixa-de-entrada';
import { criarNossosModelos, type NossosModelos as Modelos, type ProdutoDosModelos, type ReceitaDosModelos } from '@/dados/nossos-modelos';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import { TEXTO_DO_AVISO_DE_MODELO } from '@/dominio/novidades-do-regra3';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { AbrirModelo, type ItemParaAbrir } from './modelo-do-festa-salva';
import { AVISO_DE_ENCOMENDAS_EM_ABERTO, AVISO_DE_EXCLUIR, MARCA_DA_COPIA, semAcento } from './produtos-festasalva';

type Aba = 'produtos' | 'receitas' | 'eventos';
const ABAS: { id: Aba; titulo: string; icone: typeof Package }[] = [
  { id: 'produtos', titulo: 'Produtos', icone: Package },
  { id: 'receitas', titulo: 'Receitas', icone: BookOpen },
  { id: 'eventos', titulo: 'Eventos', icone: CalendarHeart },
];

/** Um item da lista: o id no Regra 3, o nome (já em frase), a categoria e se o buffet já tem. */
interface Item {
  id: string;
  nome: string;
  categoria: string;
  noBuffet: boolean;
}
const doProduto = (p: ProdutoDosModelos): Item => ({ id: p.id, nome: emFrase(p.nome), categoria: p.categoria, noBuffet: p.noBuffet });
const daReceita = (r: ReceitaDosModelos): Item => ({ id: r.id, nome: emFrase(r.titulo), categoria: r.categoria, noBuffet: r.noBuffet });

const mensagemDo = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/** As categorias na ordem em que aparecem na lista, cada uma com os seus itens. */
function porCategoria<T extends { categoria: string }>(itens: T[]): { categoria: string; itens: T[] }[] {
  const categorias = [...new Set(itens.map((i) => i.categoria))];
  return categorias.map((categoria) => ({ categoria, itens: itens.filter((i) => i.categoria === categoria) }));
}

/** A busca pelo nome e a pílula de categoria de uma aba: os itens à vista e as peças da barra. */
function useFiltro<T extends { nome: string; categoria: string }>(itens: T[], rotuloDaBusca: string) {
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const termo = semAcento(busca.trim());
  const categorias = [...new Set(itens.map((i) => i.categoria))];
  const visiveis = itens.filter((i) => (!termo || semAcento(i.nome).includes(termo)) && (categoria === null || i.categoria === categoria));
  const campoDeBusca = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
      <Input type="search" aria-label={rotuloDaBusca} placeholder={rotuloDaBusca} className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </div>
  );
  const pilulas = categorias.length > 1 && <PilulasDeCategoria className="mb-6" categorias={categorias} ativa={categoria} aoEscolher={setCategoria} />;
  return { visiveis, campoDeBusca, pilulas };
}

/**
 * `/adm/nossos-modelos` (desenho de 09/11/2026): o catálogo do Regra 3 que o buffet copia quando quiser, em três abas:
 * Produtos (cada um vem com a receita), Receitas (só a receita) e Eventos › Natal ("Adicionar todos à minha loja" ou "Escolher
 * itens"). O que o buffet já tem aparece como "Já está no seu buffet" e não duplica; o produto copiado pode sair do
 * buffet ("Excluir", com o aviso de sempre). No Regra 3 a página mostra o catálogo, a marca do Natal de cada produto, o
 * "Oferecer" de cada receita e, em cada produto e receita, "Avisar os buffets" (desenho de 09/11/2026, item 4), que abre a
 * janela "Compartilhar" da central de avisos com os buffets que têm a cópia já marcados. `?aba=receitas` (ou `eventos`)
 * abre direto na aba (o "Ver em Nossos modelos" da caixa de entrada).
 * Arrumação de 10/11/2026 (no padrão de "Produtos Festa salva"): em cada aba uma barra só (a busca pelo nome, "Marcar
 * todos", a contagem e as ações à direita) e as pílulas de categoria; a lista por categoria, com os mesmos títulos de
 * Produtos, e a marca "Já está no seu buffet" numa coluna à direita. Natal é um cartão com as duas ações e quantos itens
 * tem. No Regra 3, as marcas (Natal, Oferecer) numa coluna à direita e "Avisar os buffets" discreto na linha.
 */
export function NossosModelos() {
  const api = useMemo(() => criarNossosModelos(), []);
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['nossos-modelos'], queryFn: () => api.listar() });
  const [busca] = useSearchParams();
  const [aba, setAba] = useState<Aba>(() => ABAS.find((a) => a.id === busca.get('aba'))?.id ?? 'produtos');
  const [comEncomenda, setComEncomenda] = useState(false);
  // o produto ou a receita aberto ao clicar (11/11/2026)
  const [aberto, setAberto] = useState<ItemParaAbrir | null>(null);

  const mudar = useMutation({
    // devolve os que ficaram por ter encomenda em aberto (só ao excluir)
    mutationFn: async ({ acao, ids }: { acao: 'copiar-produtos' | 'excluir-produtos' | 'copiar-receitas'; ids: string[] }): Promise<string[]> => {
      if (acao === 'excluir-produtos') return (await api.excluirProdutos(ids)).mantidos;
      if (acao === 'copiar-produtos') await api.copiarProdutos(ids);
      else await api.copiarReceitas(ids);
      return [];
    },
    onSuccess: async (mantidos) => {
      setComEncomenda(mantidos.length > 0);
      // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
      await consultas.invalidateQueries();
    },
  });
  const natal = useMutation({
    mutationFn: ({ id, valor }: { id: string; valor: boolean }) => api.marcarNatal(id, valor),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });
  // as receitas oferecidas (só no Regra 3; decisão da dona de 09/11/2026)
  const oferecer = useMutation({
    mutationFn: ({ id, valor }: { id: string; valor: boolean }) => api.oferecerReceita(id, valor),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });
  // "Oferecer todas" e "Tirar todas" (proposta 10e): as receitas à vista, numa gravação só
  const oferecerVarias = useMutation({
    mutationFn: ({ ids, valor }: { ids: string[]; valor: boolean }) => api.oferecerReceitas(ids, valor),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });

  const dados = lista.data;
  const ocupado = mudar.isPending;
  const copiarProdutos = (ids: string[]) => mudar.mutateAsync({ acao: 'copiar-produtos', ids });
  const excluirProdutos = (ids: string[]) => mudar.mutateAsync({ acao: 'excluir-produtos', ids });
  const comAviso = comEncomenda || mudar.isError || natal.isError || oferecer.isError || oferecerVarias.isError;

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo={NOME_DOS_MODELOS} icone={LibraryBig} />
      <div className="mb-6">
        <AbasDasSecoes rotulo={NOME_DOS_MODELOS} deitadas ativa={aba} aoEscolher={(id) => setAba(id as Aba)} partes={ABAS} />
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
        {lista.isLoading ? (
          <Carregando />
        ) : lista.isError || !dados ? (
          <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
        ) : dados.regra3 ? (
          <NoRegra3
            key={aba}
            aba={aba}
            dados={dados}
            aoMarcar={(id, valor) => natal.mutate({ id, valor })}
            aoOferecer={(id, valor) => oferecer.mutate({ id, valor })}
            aoOferecerVarias={(ids, valor) => oferecerVarias.mutate({ ids, valor })}
            aoAbrir={(item, id) => setAberto({ item, id, noBuffet: true })}
            ocupado={natal.isPending || oferecer.isPending || oferecerVarias.isPending}
          />
        ) : aba === 'produtos' ? (
          <ListaParaCopiar
            key="produtos"
            rotulo="Produtos"
            rotuloDaBusca="Buscar produto"
            itens={dados.produtos.map(doProduto)}
            ocupado={ocupado}
            aoCopiar={copiarProdutos}
            aoExcluir={excluirProdutos}
            aoAbrir={(i) => setAberto({ item: 'produto', id: i.id, noBuffet: i.noBuffet })}
          />
        ) : aba === 'receitas' ? (
          <ListaParaCopiar
            key="receitas"
            rotulo="Receitas"
            rotuloDaBusca="Buscar receita"
            itens={dados.receitas.map(daReceita)}
            ocupado={ocupado}
            aoCopiar={(ids) => mudar.mutateAsync({ acao: 'copiar-receitas', ids })}
            aoAbrir={(i) => setAberto({ item: 'receita', id: i.id, noBuffet: i.noBuffet })}
          />
        ) : (
          <Natal
            produtos={dados.produtos.filter((p) => p.natal)}
            ocupado={ocupado}
            aoCopiar={copiarProdutos}
            aoExcluir={excluirProdutos}
            aoAbrir={(i) => setAberto({ item: 'produto', id: i.id, noBuffet: i.noBuffet })}
          />
        )}
        {comAviso && (
          <div className="mt-4 grid gap-3">
            {comEncomenda && (
              <p role="status" className="text-sm text-muted-foreground">
                {AVISO_DE_ENCOMENDAS_EM_ABERTO}
              </p>
            )}
            {mudar.isError && <Alerta className="mb-0">{mensagemDo(mudar.error)}</Alerta>}
            {natal.isError && <Alerta className="mb-0">{mensagemDo(natal.error)}</Alerta>}
            {oferecer.isError && <Alerta className="mb-0">{mensagemDo(oferecer.error)}</Alerta>}
            {oferecerVarias.isError && <Alerta className="mb-0">{mensagemDo(oferecerVarias.error)}</Alerta>}
          </div>
        )}
      </div>
      {aberto && dados && <AbrirModelo aberto={aberto} regra3={dados.regra3} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

/** O cabeçalho do cartão do Natal: o ícone, o título, quantos itens tem e as ações (`children`) à direita. */
function CabecalhoDoNatal({ quantos, children }: { quantos: number; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
        <CalendarHeart className="size-5" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h2 id="titulo-do-natal" className="font-titulo text-lg font-semibold">
          Natal
        </h2>
        <span className="numeros rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold text-muted-foreground">{quantos}</span>
      </div>
      {children}
    </div>
  );
}

/** Eventos › Natal: copiar todos os do Natal que faltam de uma vez, ou escolher na lista. */
function Natal({
  produtos,
  ocupado,
  aoCopiar,
  aoExcluir,
  aoAbrir,
}: {
  produtos: ProdutoDosModelos[];
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir(ids: string[]): Promise<unknown>;
  aoAbrir(item: Item): void;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const faltam = produtos.filter((p) => !p.noBuffet).map((p) => p.id);
  return (
    <section aria-labelledby="titulo-do-natal" className="cartao">
      <CabecalhoDoNatal quantos={produtos.length}>
        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
          <Button variant="outline" aria-pressed={escolhendo} onClick={() => setEscolhendo((e) => !e)}>
            Escolher itens
            <ChevronDown aria-hidden className={cn('transition-transform', escolhendo && 'rotate-180')} />
          </Button>
          <Button disabled={ocupado || faltam.length === 0} onClick={() => void aoCopiar(faltam).catch(() => undefined)}>
            Adicionar todos à minha loja
          </Button>
        </div>
      </CabecalhoDoNatal>
      {escolhendo && (
        <div className="rounded-b-lg border-t border-border/60 bg-muted/30 p-4 sm:p-5">
          <ListaParaCopiar rotulo="Natal" rotuloDaBusca="Buscar produto" itens={produtos.map(doProduto)} ocupado={ocupado} aoCopiar={aoCopiar} aoExcluir={aoExcluir} aoAbrir={aoAbrir} dentro />
        </div>
      )}
    </section>
  );
}

/** Os títulos de categoria e os cartões de linhas (os mesmos de Produtos), um por categoria. */
function ListaPorCategoria<T extends { id: string; categoria: string }>({
  rotulo,
  itens,
  titulo: Titulo = 'h2',
  linha,
}: {
  rotulo: string;
  itens: T[];
  titulo?: 'h2' | 'h3';
  linha(item: T): ReactNode;
}) {
  return (
    <ul aria-label={rotulo}>
      {porCategoria(itens).map((g) => (
        <li key={g.categoria}>
          <section aria-label={g.categoria} className="mb-8">
            <Titulo className="sobretitulo mb-3">{g.categoria}</Titulo>
            <ul className="cartao overflow-hidden">{g.itens.map(linha)}</ul>
          </section>
        </li>
      ))}
    </ul>
  );
}

/**
 * A lista com uma caixinha por item, "Marcar todos" e a marca "Já está no seu buffet". "Copiar para o meu buffet" leva os
 * marcados que o buffet ainda não tem; "Excluir" (só nos produtos, com o aviso antes) tira os marcados que ele já tem.
 * A busca e a pílula de categoria escondem itens: "Marcar todos" e as ações valem só para os que estão à vista.
 * `dentro` (no cartão do Natal): a barra não acompanha a rolagem.
 */
function ListaParaCopiar({
  rotulo,
  rotuloDaBusca,
  itens,
  ocupado,
  aoCopiar,
  aoExcluir,
  aoAbrir,
  dentro = false,
}: {
  rotulo: string;
  rotuloDaBusca: string;
  itens: Item[];
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir?(ids: string[]): Promise<unknown>;
  /** Abre o item (a cópia da loja ou a janela só de leitura do Festa salva). */
  aoAbrir(item: Item): void;
  dentro?: boolean;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const { visiveis, campoDeBusca, pilulas } = useFiltro(itens, rotuloDaBusca);
  const selecionados = visiveis.filter((i) => marcados.has(i.id));
  const paraCopiar = selecionados.filter((i) => !i.noBuffet).map((i) => i.id);
  const paraExcluir = selecionados.filter((i) => i.noBuffet).map((i) => i.id);
  const todos = visiveis.length > 0 && selecionados.length === visiveis.length;

  async function fazer(acao: (ids: string[]) => Promise<unknown>, ids: string[]) {
    try {
      await acao(ids);
      setMarcados(new Set());
      setConfirmando(false);
    } catch {
      // o erro aparece embaixo da lista (o estado da mudança)
    }
  }
  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <div>
      {/* a barra do alto, como a de "Produtos Festa salva": acompanha a rolagem logo abaixo do cabeçalho do ADM */}
      <div className={cn('mb-4', !dentro && 'sticky top-[calc(4rem+var(--altura-do-aviso,0px))] z-20 -mx-1 bg-background/95 px-1 py-1')}>
        <div role="toolbar" aria-label={rotulo} className="cartao grid gap-2 p-2">
          <div className="min-w-0">{campoDeBusca}</div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 pb-0.5 sm:flex-nowrap">
            <CaixaDeSelecao
              rotulo="Marcar todos"
              classeDoContorno="items-center whitespace-nowrap text-[13px] font-medium"
              checked={todos}
              indeterminado={selecionados.length > 0 && !todos}
              disabled={ocupado || visiveis.length === 0}
              onChange={(e) => setMarcados(e.target.checked ? new Set(visiveis.map((i) => i.id)) : new Set())}
            />
            <ContagemDaSelecao quantos={selecionados.length} />
            <div className="ml-auto flex gap-2">
              {aoExcluir && (
                <Button variant="outline" size="sm" disabled={ocupado || paraExcluir.length === 0 || confirmando} onClick={() => setConfirmando(true)}>
                  Excluir
                </Button>
              )}
              <Button size="sm" disabled={ocupado || paraCopiar.length === 0} onClick={() => void fazer(aoCopiar, paraCopiar)}>
                Copiar para a minha loja
              </Button>
            </div>
          </div>
        </div>
        {confirmando && aoExcluir && (
          <div className="cartao mt-2 grid gap-3 p-4" role="alertdialog" aria-label="Excluir">
            <p className="text-sm">{AVISO_DE_EXCLUIR}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button variant="destructive" size="sm" disabled={ocupado} onClick={() => void fazer(aoExcluir, paraExcluir)}>
                Excluir
              </Button>
            </div>
          </div>
        )}
      </div>
      {pilulas}
      <ListaPorCategoria
        rotulo={rotulo}
        itens={visiveis}
        titulo={dentro ? 'h3' : 'h2'}
        linha={(i) => (
          <li key={i.id} className={cn('flex flex-wrap items-center border-t border-border/60 first:border-t-0 sm:flex-nowrap', marcados.has(i.id) && 'bg-accent/40')}>
            <div className="flex min-w-0 flex-1 basis-full items-stretch sm:basis-0">
              <CaixaDeSelecao
                checked={marcados.has(i.id)}
                onChange={() => alternar(i.id)}
                disabled={ocupado}
                aria-label={`${i.nome} (${i.categoria})`}
                classeDoContorno="flex shrink-0 items-center py-3 pl-4"
              />
              {/* abrir ao clicar (11/11/2026): o nome abre o item; a caixinha só marca */}
              <BotaoDoNome nome={i.nome} aoClicar={() => aoAbrir(i)} />
            </div>
            {i.noBuffet && (
              <div className="flex w-full pb-3 pl-12 pr-4 sm:w-auto sm:shrink-0 sm:justify-end sm:py-3 sm:pl-4">
                <span className={MARCA_DA_COPIA}>
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  Já está na sua loja
                </span>
              </div>
            )}
          </li>
        )}
      />
    </div>
  );
}

/**
 * No Regra 3: o catálogo; em Produtos, a marca do Natal de cada um; em Receitas, "Oferecer" (a receita aparece para os
 * buffets copiarem). As duas marcas mudam na hora e ficam numa coluna à direita; "Avisar os buffets" vem depois delas.
 */
function NoRegra3({
  aba,
  dados,
  aoMarcar,
  aoOferecer,
  aoOferecerVarias,
  aoAbrir,
  ocupado,
}: {
  aba: Aba;
  dados: Modelos;
  aoMarcar(id: string, natal: boolean): void;
  aoOferecer(id: string, oferecida: boolean): void;
  aoOferecerVarias(ids: string[], oferecida: boolean): void;
  aoAbrir(item: 'produto' | 'receita', id: string): void;
  ocupado: boolean;
}) {
  const caixa = useMemo(() => criarCaixaDeEntrada(), []);
  // "Avisar os buffets": só a administradora da plataforma (a janela usa as rotas dela)
  const { outrosBuffets } = useSessaoAdm();
  const ehReceitas = aba === 'receitas';
  const itens = ehReceitas ? dados.receitas.map((r) => ({ ...daReceita(r), marcado: r.oferecida === true, original: r.titulo })) : dados.produtos.map((p) => ({ ...doProduto(p), marcado: p.natal, original: p.nome }));
  const { visiveis, campoDeBusca, pilulas } = useFiltro(itens, ehReceitas ? 'Buscar receita' : 'Buscar produto');

  if (aba === 'eventos')
    return (
      <section aria-labelledby="titulo-do-natal" className="cartao">
        <CabecalhoDoNatal quantos={dados.produtos.filter((p) => p.natal).length} />
        <ul className="border-t border-border/60" aria-label="Natal">
          {dados.produtos
            .filter((p) => p.natal)
            .map(doProduto)
            .map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 pr-4 first:border-t-0 sm:pr-5">
                <BotaoDoNome nome={i.nome} aoClicar={() => aoAbrir('produto', i.id)} classe="pl-4 sm:pl-5" />
                <span className="text-[13px] text-muted-foreground">{i.categoria}</span>
              </li>
            ))}
        </ul>
      </section>
    );
  const paraOferecer = visiveis.filter((i) => !i.marcado).map((i) => i.id);
  const paraTirar = visiveis.filter((i) => i.marcado).map((i) => i.id);
  return (
    <div>
      <div className="mb-4">{campoDeBusca}</div>
      {/* proposta 10e: as receitas à vista (com a busca e a pílula), de uma vez */}
      {ehReceitas && (
        <div className="mb-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" disabled={ocupado || paraOferecer.length === 0} onClick={() => aoOferecerVarias(paraOferecer, true)}>
            Oferecer todas
          </Button>
          <Button variant="outline" size="sm" disabled={ocupado || paraTirar.length === 0} onClick={() => aoOferecerVarias(paraTirar, false)}>
            Tirar todas
          </Button>
        </div>
      )}
      {pilulas}
      <ListaPorCategoria
        rotulo={ehReceitas ? 'Receitas' : 'Produtos'}
        itens={visiveis}
        linha={(i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 px-4 pb-3 first:border-t-0 sm:pb-0">
            <BotaoDoNome nome={i.nome} aoClicar={() => aoAbrir(ehReceitas ? 'receita' : 'produto', i.id)} classe="-mx-2 basis-full px-2 sm:basis-0" />
            {ehReceitas ? (
              <CaixaDeSelecao
                rotulo="Oferecer"
                aria-label={`${i.nome}: oferecer`}
                classeDoContorno="items-center sm:w-28"
                checked={i.marcado}
                disabled={ocupado}
                onChange={(e) => aoOferecer(i.id, e.target.checked)}
              />
            ) : (
              <CaixaDeSelecao
                rotulo="Natal"
                aria-label={`${i.nome}: Natal`}
                classeDoContorno="items-center sm:w-28"
                checked={i.marcado}
                disabled={ocupado}
                onChange={(e) => aoMarcar(i.id, e.target.checked)}
              />
            )}
            {outrosBuffets && <AvisarOsBuffets caixa={caixa} item={ehReceitas ? 'receita' : 'produto'} id={i.id} nome={i.original} />}
          </li>
        )}
      />
    </div>
  );
}

/**
 * "Avisar os buffets" numa linha do Regra 3: abre a janela "Compartilhar" (central de avisos, 09/11/2026) com os buffets
 * que têm a cópia do item já marcados e o título e o texto do aviso "modelo atualizado" já escritos. Depois mostra a
 * quantos foi, numa linha embaixo.
 */
function AvisarOsBuffets({ caixa, item, id, nome }: { caixa: ClienteDaCaixa; item: 'produto' | 'receita'; id: string; nome: string }) {
  const [aberto, setAberto] = useState(false);
  const [enviado, setEnviado] = useState<number | null>(null);
  const titulo = item === 'produto' ? `Produto atualizado no Festa salva: ${emFrase(nome)}` : `Receita atualizada no Festa salva: ${emFrase(nome)}`;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto text-muted-foreground hover:text-foreground sm:ml-0"
        onClick={() => {
          setEnviado(null);
          setAberto(true);
        }}
      >
        <Megaphone aria-hidden />
        Avisar as lojas
      </Button>
      {enviado !== null && (
        <span role="status" className="basis-full text-right text-[13px] text-muted-foreground">
          {resultadoDoEnvio(enviado)}
        </span>
      )}
      {aberto && (
        <JanelaDeCompartilhar
          caixa={caixa}
          origem={{ tipo: 'modelo', item, id }}
          item={{ item, id }}
          tituloInicial={titulo}
          textoInicial={TEXTO_DO_AVISO_DE_MODELO}
          aoFechar={() => setAberto(false)}
          aoEnviar={(buffets) => {
            setEnviado(buffets);
            setAberto(false);
          }}
        />
      )}
    </>
  );
}

/** O nome do item como botão, como nas listas de Produtos: abre o item (com a seta à direita). */
function BotaoDoNome({ nome, aoClicar, classe }: { nome: string; aoClicar(): void; classe?: string }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-3 py-3 pl-3 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        classe,
      )}
    >
      <span className="min-w-0 flex-1 font-medium leading-snug">{nome}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-fraca" aria-hidden />
    </button>
  );
}
