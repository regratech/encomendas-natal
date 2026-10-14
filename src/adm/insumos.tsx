import { ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, Info, PanelLeftClose, PanelLeftOpen, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { useInsumos } from '@/dados/consultas-estoque';
import { numeroBR } from '@/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/dominio/estoque';
import {
  chaveDaCategoria,
  gruposDeInsumos,
  precoPorUnidade,
  situacaoDoEstoque,
  situacaoDoPreco,
  type Insumo,
  type SituacaoDoEstoque,
  type SituacaoDoPreco,
} from '@/dominio/insumos';
import { cn } from '@/lib/utils';
import { AvisoDeSucesso, JanelaDeMovimentacao, semAcento } from './estoque-comum';
import { DetalheDoInsumo, JanelaDoNovoInsumo, reais, ROTULO_DO_PRECO, rotuloDaCategoria } from './formulario-insumo';

/** Quantos itens a lista desenha de cada vez: com quase dois mil insumos, a tela nunca monta todos. */
export const ITENS_POR_PAGINA = 50;
/** O aviso fixo da tela: o sistema só traz uma base de preços. */
export const AVISO_DOS_PRECOS = 'Os Preços São uma Base. Ajuste o Valor de Cada Insumo Conforme a Sua Região.';

const SITUACOES: readonly SituacaoDoEstoque[] = ['Normal', 'Baixo', 'Zerado'];
const PRECOS: readonly SituacaoDoPreco[] = ['sem', 'base', 'ajustado'];

type Lancamento = { id: string; tipo: TipoDeMovimentacao };

/**
 * `/adm/insumos`: o cadastro de insumos numa lista limpa, uma linha por item com só a Descrição e o Preço De Compra
 * (o ponto pequeno marca o Preço De Base). Clicar no item abre, ali mesmo, a ficha inteira da tabela da dona (Código,
 * Unidade, Preço De Compra, Fator De Correção, Rendimento e Custo Líquido) e o Estoque (saldo, Entrada, Perda, Ajuste,
 * o aviso de quando estiver acabando e o histórico); um item aberto de cada vez. A busca e os filtros ficam numa barra
 * só; as categorias, com a contagem, numa lista ao lado no computador largo (dá para recolher) e numa lista de escolha
 * nas telas menores. A lista vem em páginas.
 */
export function Insumos() {
  const lista = useInsumos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [subcategoria, setSubcategoria] = useState('');
  const [preco, setPreco] = useState<SituacaoDoPreco | ''>('');
  const [situacao, setSituacao] = useState<SituacaoDoEstoque | ''>('');
  const [pagina, setPagina] = useState(1);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [lancamento, setLancamento] = useState<Lancamento | null>(null);
  const [lancado, setLancado] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [categoriasAbertas, setCategoriasAbertas] = useState(true);

  const insumos = useMemo(() => lista.data ?? [], [lista.data]);
  const grupos = useMemo(() => gruposDeInsumos(insumos), [insumos]);
  const semPreco = useMemo(() => insumos.filter((i) => situacaoDoPreco(i) === 'sem').length, [insumos]);
  const grupoAtual = categoria === null ? undefined : grupos.find((g) => g.chave === categoria);
  const termo = semAcento(busca.trim());
  const visiveis = useMemo(
    () =>
      insumos
        .filter(
          (i) =>
            (!termo || semAcento(`${i.nome} ${i.codigo ?? ''}`).includes(termo)) &&
            (categoria === null || chaveDaCategoria(i.categoria) === categoria) &&
            (!subcategoria || chaveDaCategoria(i.subcategoria) === subcategoria) &&
            (!preco || situacaoDoPreco(i) === preco) &&
            (!situacao || situacaoDoEstoque(i) === situacao),
        )
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [insumos, termo, categoria, subcategoria, preco, situacao],
  );
  const paginas = Math.max(1, Math.ceil(visiveis.length / ITENS_POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const daPagina = visiveis.slice((atual - 1) * ITENS_POR_PAGINA, atual * ITENS_POR_PAGINA);
  const doLancamento = lancamento ? insumos.find((i) => i.id === lancamento.id) : undefined;
  const comFiltro = !!termo || categoria !== null || !!preco || !!situacao;

  /** Qualquer filtro novo volta à primeira página. */
  function filtrar(mudar: () => void) {
    mudar();
    setPagina(1);
  }
  function escolherCategoria(chave: string | null) {
    filtrar(() => {
      setCategoria(chave);
      setSubcategoria('');
    });
  }
  function alternar(id: string) {
    setAviso('');
    setLancado(null);
    setAberto((a) => (a === id ? null : id));
  }

  return (
    <>
      <Cabecalho
        titulo="Insumos"
        acao={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/adm/insumos/importar">
                <FileSpreadsheet aria-hidden />
                Importar Planilha
              </Link>
            </Button>
            <Button
              onClick={() => {
                setAviso('');
                setNovo(true);
              }}
            >
              <Plus aria-hidden />
              Novo Insumo
            </Button>
          </div>
        }
      />
      <p role="note" className="mb-3 flex items-center gap-2 text-[12.5px] leading-snug text-muted-foreground">
        <Info className="h-3.5 w-3.5 shrink-0 text-primary-forte" aria-hidden />
        <span>{AVISO_DOS_PRECOS}</span>
      </p>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não Foi Possível Carregar os Insumos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data && (
        <>
          {/* a barra: busca e filtros alinhados numa linha só (presa no alto a partir do tablet) */}
          <div
            data-filtros
            className="z-20 -mx-4 mb-2 grid grid-cols-2 gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 md:sticky md:top-16 md:flex md:h-[3.75rem] md:items-center"
          >
            <div className="relative col-span-2 md:min-w-0 md:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input
                type="search"
                aria-label="Buscar por Nome ou Código"
                placeholder="Buscar por Nome ou Código"
                className="h-10 pl-9"
                value={busca}
                onChange={(e) => filtrar(() => setBusca(e.target.value))}
              />
            </div>
            {/* nas telas menores, as categorias são uma lista de escolha (no computador largo, a lista ao lado) */}
            <div className="col-span-2 xl:hidden md:w-[13rem] md:shrink-0">
              <Seletor compacto aria-label="Categoria" value={categoria === null ? '' : `:${categoria}`} onChange={(e) => escolherCategoria(e.target.value === '' ? null : e.target.value.slice(1))}>
                <option value="">Todas as Categorias ({numeroBR(insumos.length, 0)})</option>
                {grupos.map((g) => (
                  <option key={g.chave} value={`:${g.chave}`}>
                    {rotuloDaCategoria(g.nome)} ({numeroBR(g.quantidade, 0)})
                  </option>
                ))}
              </Seletor>
            </div>
            {grupoAtual && grupoAtual.subcategorias.length > 0 && (
              <div className="col-span-2 md:w-[11rem] md:shrink-0">
                <Seletor compacto aria-label="Subcategoria" value={subcategoria} onChange={(e) => filtrar(() => setSubcategoria(e.target.value))}>
                  <option value="">Todas as Subcategorias</option>
                  {grupoAtual.subcategorias.map((s) => (
                    <option key={s.chave} value={s.chave}>
                      {rotuloDaCategoria(s.nome)} ({s.quantidade})
                    </option>
                  ))}
                </Seletor>
              </div>
            )}
            <div className="md:w-[9.5rem] md:shrink-0">
              <Seletor compacto aria-label="Preço" value={preco} onChange={(e) => filtrar(() => setPreco(e.target.value as SituacaoDoPreco | ''))}>
                <option value="">Todos os Preços</option>
                {PRECOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_DO_PRECO[p]}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="md:w-[9.5rem] md:shrink-0">
              <Seletor compacto aria-label="Situação do Estoque" value={situacao} onChange={(e) => filtrar(() => setSituacao(e.target.value as SituacaoDoEstoque | ''))}>
                <option value="">Todo o Estoque</option>
                {SITUACOES.map((s) => (
                  <option key={s} value={s}>
                    Estoque {s}
                  </option>
                ))}
              </Seletor>
            </div>
          </div>

          <div className={cn('xl:grid xl:items-start xl:gap-5', categoriasAbertas ? 'xl:grid-cols-[13.5rem_minmax(0,1fr)]' : 'xl:grid-cols-[2.25rem_minmax(0,1fr)]')}>
            {/* no computador largo: as categorias numa lista ao lado, com a contagem; dá para recolher */}
            <aside className="hidden xl:sticky xl:top-[8.25rem] xl:block">
              <div className={cn('mb-1.5 flex items-center', categoriasAbertas ? 'justify-between' : 'justify-center')}>
                {categoriasAbertas && <p className="sobretitulo">Categorias</p>}
                <button
                  type="button"
                  aria-expanded={categoriasAbertas}
                  aria-controls="categorias-dos-insumos"
                  aria-label={categoriasAbertas ? 'Recolher Categorias' : 'Mostrar Categorias'}
                  title={categoriasAbertas ? 'Recolher Categorias' : 'Mostrar Categorias'}
                  onClick={() => setCategoriasAbertas((a) => !a)}
                  className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {categoriasAbertas ? <PanelLeftClose className="h-4 w-4" aria-hidden /> : <PanelLeftOpen className="h-4 w-4" aria-hidden />}
                </button>
              </div>
              <nav id="categorias-dos-insumos" aria-label="Categorias" hidden={!categoriasAbertas} className="max-h-[calc(100dvh-11.5rem)] overflow-y-auto pr-1 [scrollbar-width:thin]">
                <ul className="grid gap-px">
                  <li>
                    <Categoria nome="Todas" quantidade={insumos.length} ativa={categoria === null} aoEscolher={() => escolherCategoria(null)} />
                  </li>
                  {grupos.map((g) => (
                    <li key={g.chave}>
                      <Categoria nome={rotuloDaCategoria(g.nome)} quantidade={g.quantidade} ativa={categoria === g.chave} aoEscolher={() => escolherCategoria(g.chave)} />
                    </li>
                  ))}
                </ul>
              </nav>
            </aside>

            <div className="min-w-0">
              <p aria-label="Contagem" className="numeros mb-2 text-[12px] text-fraca">
                {numeroBR(insumos.length, 0)} {insumos.length === 1 ? 'Item' : 'Itens'}, {numeroBR(semPreco, 0)} sem Preço
                {comFiltro && `. Mostrando ${numeroBR(visiveis.length, 0)}`}
              </p>
              {!insumos.length ? (
                <p className="cartao p-5 text-muted-foreground">Nenhum Insumo Cadastrado.</p>
              ) : !visiveis.length ? (
                <p className="py-10 text-center text-muted-foreground">Nenhum Insumo Encontrado.</p>
              ) : (
                <>
                  <div className="cartao overflow-hidden">
                    <div aria-hidden className="sobretitulo flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-2 sm:px-5">
                      <span>Descrição</span>
                      <span className="pr-7">Preço de Compra</span>
                    </div>
                    <ul aria-label="Insumos">
                      {daPagina.map((i) => (
                        <ItemDaLista
                          key={i.id}
                          insumo={i}
                          aberto={aberto === i.id}
                          aviso={lancado === i.id ? 'Movimentação Lançada.' : undefined}
                          aoAlternar={() => alternar(i.id)}
                          aoLancar={(tipo) => {
                            setLancado(null);
                            setLancamento({ id: i.id, tipo });
                          }}
                        />
                      ))}
                    </ul>
                  </div>
                  {paginas > 1 && (
                    <nav aria-label="Páginas" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <p className="numeros text-[12.5px] text-muted-foreground">
                        Mostrando {numeroBR((atual - 1) * ITENS_POR_PAGINA + 1, 0)} A {numeroBR((atual - 1) * ITENS_POR_PAGINA + daPagina.length, 0)} de {numeroBR(visiveis.length, 0)}
                      </p>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
                          <ChevronLeft aria-hidden />
                          Anterior
                        </Button>
                        <p className="numeros min-w-[7.5rem] text-center text-[13px] font-medium">
                          Página {atual} de {paginas}
                        </p>
                        <Button variant="outline" size="sm" disabled={atual >= paginas} onClick={() => setPagina(atual + 1)}>
                          Próxima
                          <ChevronRight aria-hidden />
                        </Button>
                      </div>
                    </nav>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}

      {novo && (
        <JanelaDoNovoInsumo
          insumos={insumos}
          aoFechar={() => setNovo(false)}
          aoSalvar={() => {
            setNovo(false);
            setAviso('Insumo Salvo.');
          }}
        />
      )}
      {/* depois de lançar, o item continua aberto, já com o saldo e o histórico novos */}
      {lancamento && doLancamento && (
        <JanelaDeMovimentacao
          alvo="insumo"
          item={doLancamento}
          tipo={lancamento.tipo}
          aoFechar={() => setLancamento(null)}
          aoLancar={() => {
            setLancamento(null);
            setLancado(doLancamento.id);
          }}
        />
      )}
    </>
  );
}

/** Uma categoria na lista ao lado: o nome à esquerda e a contagem à direita. */
function Categoria({ nome, quantidade, ativa, aoEscolher }: { nome: string; quantidade: number; ativa: boolean; aoEscolher(): void }) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={aoEscolher}
      className={cn(
        'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        ativa ? 'bg-accent font-semibold text-primary-forte' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      <span className="min-w-0 truncate">{nome}</span>
      <span className={cn('numeros shrink-0 text-[11.5px]', ativa ? 'text-primary-forte' : 'text-fraca')}>{numeroBR(quantidade, 0)}</span>
    </button>
  );
}

interface PropsDoItem {
  insumo: Insumo;
  aberto: boolean;
  aviso?: string;
  aoAlternar(): void;
  aoLancar(tipo: TipoDeMovimentacao): void;
}

/**
 * Uma linha da lista: só a Descrição e o Preço De Compra (por unidade do insumo), com o ponto pequeno do Preço De
 * Base. A linha inteira é o botão que abre e fecha a ficha do item logo abaixo dela.
 */
function ItemDaLista({ insumo: i, aberto, aviso, aoAlternar, aoLancar }: PropsDoItem) {
  const situacao = situacaoDoPreco(i);
  const painel = `insumo-${i.id}`;
  return (
    <li data-insumo={i.id} className={cn('border-b border-border/60 last:border-b-0', aberto && 'bg-card')}>
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={aberto ? painel : undefined}
        onClick={aoAlternar}
        className={cn(
          'flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
          aberto && 'bg-accent/30',
        )}
      >
        <span title={i.nome} className="min-w-0 flex-1 truncate text-[14px] font-medium leading-snug">
          {i.nome}
        </span>
        <span data-preco className="numeros flex shrink-0 items-center gap-2 text-[13.5px]">
          {situacao === 'base' && (
            <span data-preco-de-base title="Preço de Base" className="h-1.5 w-1.5 rounded-full bg-primary">
              <span className="sr-only">Preço de Base</span>
            </span>
          )}
          {situacao === 'sem' ? (
            <span className="text-fraca">Sem Preço</span>
          ) : (
            <span>
              <span className="font-semibold">{reais(precoPorUnidade(i))}</span>
              <span className="text-[12px] text-fraca"> / {i.unidade}</span>
            </span>
          )}
        </span>
        <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-fraca transition-transform', aberto && 'rotate-180 text-primary-forte')} />
      </button>
      {aberto && <DetalheDoInsumo id={painel} insumo={i} aviso={aviso} aoLancar={aoLancar} />}
    </li>
  );
}
