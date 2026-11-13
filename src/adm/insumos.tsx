import { AlertTriangle, ChevronLeft, ClipboardList, ChevronRight, Info, Plus, Search, X } from 'lucide-react';
import { useDeferredValue, useId, useMemo, useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { useInsumos } from '@/dados/consultas-estoque';
import { numeroBR } from '@/dominio/dinheiro';
import {
  buscarInsumos,
  chaveDaCategoria,
  dataDaReferencia,
  grupoPrincipal,
  gruposDeInsumos,
  gruposPrincipais,
  insumoAtivo,
  precoPorUnidade,
  referenciaAntiga,
  situacaoDoEstoque,
  situacaoDoPreco,
  type GrupoPrincipal,
  type Insumo,
  type SituacaoDoEstoque,
  type SituacaoDoPreco,
} from '@/dominio/insumos';
import { cn } from '@/lib/utils';
import { AvisoDeSucesso, SeloNaoUso } from './estoque-comum';
import { JanelaDoInventario } from './inventario';
import { INVENTARIO_NA_TELA } from './inventario-na-tela';
import { dataBR, JanelaDoNovoInsumo, reais, ROTULO_DO_PRECO, rotuloDaCategoria } from './formulario-insumo';
import { JanelaDoInsumo } from './janela-do-insumo';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { useNaBiblioteca } from './na-biblioteca';
import { emFrase, rotuloDoValor } from '@/lib/titulo';

/** Quantos itens a lista desenha de cada vez: com quase dois mil insumos, a tela nunca monta todos. */
export const ITENS_POR_PAGINA = 50;
/** O aviso fixo da tela: o sistema só traz uma base de preços. */
export const AVISO_DOS_PRECOS = 'Os preços são uma base. Ajuste o valor de cada insumo conforme a sua região.';
/** O aviso de quando a referência passou de 30 dias (texto da dona). */
const CHAVE_DO_AVISO_FECHADO = 'encomendas:aviso-dos-precos-fechado';

export const AVISO_DA_REFERENCIA_ANTIGA = 'Referência com mais de 30 dias. Confira os valores da sua região.';

const SITUACOES: readonly SituacaoDoEstoque[] = ['Normal', 'Baixo', 'Zerado'];
const PRECOS: readonly SituacaoDoPreco[] = ['sem', 'base', 'ajustado'];

/**
 * `/adm/insumos`: o cadastro de insumos numa lista limpa, uma linha por item com só a Descrição e o Preço De Compra
 * (sem ponto colorido: o Preço De Referência fica dito na janela). Clicar no item abre a janela própria dele (`JanelaDoInsumo`).
 *
 * No alto, o cartão do aviso dos preços, com a data da referência. A navegação é em dois níveis: os grupos principais
 * (Hortifruti, Carnes e Peixes…) numa faixa de botões com a contagem, que cabe numa linha no computador e corre de lado
 * no celular, e a categoria exata num campo com busca (as sugestões são as categorias do grupo escolhido). Os
 * desativados ficam de fora até ligar "Mostrar Inativos". A lista vem em páginas.
 */
export function Insumos({ hoje = new Date() }: { hoje?: Date } = {}) {
  const lista = useInsumos();
  const id = useId();
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<GrupoPrincipal | null>(null);
  const [textoDaCategoria, setTextoDaCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [preco, setPreco] = useState<SituacaoDoPreco | ''>('');
  const [situacao, setSituacao] = useState<SituacaoDoEstoque | ''>('');
  const [inativos, setInativos] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [inventario, setInventario] = useState(false);
  // na biblioteca dos modelos (12/11/2026): sem estoque, inventário nem "Não uso"; a lista mostra a compra inteira
  const biblioteca = !!useNaBiblioteca();

  const todos = useMemo(() => lista.data ?? [], [lista.data]);
  const quantosInativos = useMemo(() => todos.filter((i) => !insumoAtivo(i)).length, [todos]);
  const insumos = useMemo(() => (inativos ? todos : todos.filter(insumoAtivo)), [todos, inativos]);
  const principais = useMemo(() => gruposPrincipais(insumos), [insumos]);
  const categorias = useMemo(() => gruposDeInsumos(insumos).filter((g) => grupo === null || grupoPrincipal(g.nome) === grupo), [insumos, grupo]);
  const semPreco = useMemo(() => insumos.filter((i) => situacaoDoPreco(i) === 'sem').length, [insumos]);
  const referencia = useMemo(() => dataDaReferencia(todos), [todos]);
  const antiga = referenciaAntiga(referencia, hoje);

  // a categoria exata vale quando o texto é o nome de uma delas (maiúsculas e acentos não contam)
  const categoriaAtual = textoDaCategoria.trim() ? categorias.find((g) => chaveDaCategoria(g.nome) === chaveDaCategoria(textoDaCategoria)) : undefined;
  const categoriaInvalida = textoDaCategoria.trim() !== '' && !categoriaAtual;
  // a lista filtra quase dois mil itens: o campo de busca responde na hora e a lista acompanha logo depois (no celular,
  // digitar não espera a lista)
  const buscaDaLista = useDeferredValue(busca);
  const visiveis = useMemo(
    () =>
      buscarInsumos(insumos, buscaDaLista).filter(
        (i) =>
          (grupo === null || grupoPrincipal(i.categoria) === grupo) &&
          (!categoriaAtual || chaveDaCategoria(i.categoria) === categoriaAtual.chave) &&
          (!subcategoria || chaveDaCategoria(i.subcategoria) === subcategoria) &&
          (!preco || situacaoDoPreco(i) === preco) &&
          // o item "Não uso" (pedido da dona de 03/11/2026) mostra o selo "Não uso", não a situação do estoque
          (!situacao || (!i.naoUso && situacaoDoEstoque(i) === situacao)),
      ),
    [insumos, buscaDaLista, grupo, categoriaAtual, subcategoria, preco, situacao],
  );
  const paginas = Math.max(1, Math.ceil(visiveis.length / ITENS_POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const daPagina = visiveis.slice((atual - 1) * ITENS_POR_PAGINA, atual * ITENS_POR_PAGINA);
  const doAberto = aberto ? todos.find((i) => i.id === aberto) : undefined;
  const comFiltro = !!busca.trim() || grupo !== null || !!categoriaAtual || !!preco || !!situacao;

  /** Qualquer filtro novo volta à primeira página. */
  function filtrar(mudar: () => void) {
    mudar();
    setPagina(1);
  }
  function escolherGrupo(g: GrupoPrincipal | null) {
    filtrar(() => {
      setGrupo(g);
      setTextoDaCategoria('');
      setSubcategoria('');
    });
  }
  function escreverCategoria(texto: string) {
    filtrar(() => {
      setTextoDaCategoria(texto);
      setSubcategoria('');
      // escolher uma categoria de outro grupo (com "Todos" marcado) já marca o grupo dela
      const achada = gruposDeInsumos(insumos).find((g) => chaveDaCategoria(g.nome) === chaveDaCategoria(texto));
      if (achada && grupo !== null && grupoPrincipal(achada.nome) !== grupo) setGrupo(grupoPrincipal(achada.nome));
    });
  }

  return (
    <>
      <Cabecalho
        titulo="Insumos"
        acao={
          <div className="flex flex-wrap gap-2">
            {/* a planilha de insumos e a contagem do estoque (o saldo dos insumos vive nesta página) */}
            <BotaoImportarPlanilha tipos={biblioteca ? ['insumos'] : ['insumos', 'estoque']} />
            {/* a contagem do estoque na tela (pedido da dona de 03/11/2026); a página só abre para o administrador. Botão
                escondido em 04/11/2026 a pedido da dona (ela tem ajustes para depois): nada do inventário foi apagado. */}
            {INVENTARIO_NA_TELA && !biblioteca && (
              <Button variant="outline" onClick={() => setInventario(true)}>
                <ClipboardList aria-hidden />
                Inventário
              </Button>
            )}
            <Button
              onClick={() => {
                setAviso('');
                setNovo(true);
              }}
            >
              <Plus aria-hidden />
              Novo insumo
            </Button>
          </div>
        }
      />
      {/* na biblioteca (pedido da dona de 13/11/2026), sem o aviso dos preços: ele é para as lojas, que continuam vendo */}
      {!biblioteca && <AvisoDosPrecos referencia={referencia} antiga={antiga} />}
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não foi possível carregar os insumos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data && (
        <>
          {/* os grupos principais: a navegação de primeiro nível, com a contagem */}
          <nav aria-label="Grupos" className="-mx-4 mb-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
            <ul className="flex w-max gap-1.5 lg:w-auto lg:flex-wrap">
              <li>
                <BotaoDoGrupo nome="Todos" quantidade={insumos.length} ativo={grupo === null} aoEscolher={() => escolherGrupo(null)} />
              </li>
              {principais.map((g) => (
                <li key={g.nome}>
                  <BotaoDoGrupo nome={g.nome} quantidade={g.quantidade} ativo={grupo === g.nome} aoEscolher={() => escolherGrupo(grupo === g.nome ? null : g.nome)} />
                </li>
              ))}
            </ul>
          </nav>

          {/* a barra: busca, categoria exata e filtros */}
          <div data-filtros className="mb-2 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
            <div className="relative col-span-2 md:min-w-[14rem] md:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input
                type="search"
                aria-label="Buscar por nome ou código"
                placeholder="Buscar por nome ou código"
                className="h-10 pl-9"
                value={busca}
                onChange={(e) => filtrar(() => setBusca(e.target.value))}
              />
            </div>
            <div className="relative col-span-2 md:w-[14rem] md:shrink-0">
              <Input
                aria-label="Categoria"
                list={`${id}-categorias`}
                autoComplete="off"
                placeholder={grupo ? `Categorias de ${rotuloDoValor(grupo).toLocaleLowerCase('pt-BR')}` : 'Todas as categorias'}
                aria-invalid={categoriaInvalida || undefined}
                className={cn('h-10 pr-9', categoriaAtual && 'border-primary/60 font-medium text-primary-forte')}
                value={textoDaCategoria}
                onChange={(e) => escreverCategoria(e.target.value)}
              />
              <datalist id={`${id}-categorias`}>
                {categorias.map((g) => (
                  <option key={g.chave} value={rotuloDaCategoria(g.nome)}>
                    {numeroBR(g.quantidade, 0)} {g.quantidade === 1 ? 'item' : 'itens'}
                  </option>
                ))}
              </datalist>
              {textoDaCategoria && (
                <button
                  type="button"
                  aria-label="Limpar categoria"
                  title="Limpar categoria"
                  onClick={() => escreverCategoria('')}
                  className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-fraca hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            {categoriaAtual && categoriaAtual.subcategorias.length > 0 && (
              <div className="col-span-2 md:w-[11rem] md:shrink-0">
                <Seletor compacto aria-label="Subcategoria" value={subcategoria} onChange={(e) => filtrar(() => setSubcategoria(e.target.value))}>
                  <option value="">Todas as subcategorias</option>
                  {categoriaAtual.subcategorias.map((s) => (
                    <option key={s.chave} value={s.chave}>
                      {rotuloDaCategoria(s.nome)} ({s.quantidade})
                    </option>
                  ))}
                </Seletor>
              </div>
            )}
            <div className="md:w-[10rem] md:shrink-0">
              <Seletor compacto aria-label="Preço" value={preco} onChange={(e) => filtrar(() => setPreco(e.target.value as SituacaoDoPreco | ''))}>
                <option value="">Todos os preços</option>
                {PRECOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_DO_PRECO[p]}
                  </option>
                ))}
              </Seletor>
            </div>
            {!biblioteca && (
            <div className="md:w-[9.5rem] md:shrink-0">
              <Seletor compacto aria-label="Situação do estoque" value={situacao} onChange={(e) => filtrar(() => setSituacao(e.target.value as SituacaoDoEstoque | ''))}>
                <option value="">Todo o estoque</option>
                {SITUACOES.map((s) => (
                  <option key={s} value={s}>
                    Estoque {s.toLocaleLowerCase('pt-BR')}
                  </option>
                ))}
              </Seletor>
            </div>
            )}
          </div>
          {categoriaInvalida && <p className="mb-2 text-[12.5px] text-muted-foreground">Escolha uma categoria da lista.</p>}

          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p aria-label="Contagem" className="numeros text-[12px] text-fraca">
              {numeroBR(insumos.length, 0)} {insumos.length === 1 ? 'item' : 'itens'}, {numeroBR(semPreco, 0)} sem preço
              {comFiltro && `. Mostrando ${numeroBR(visiveis.length, 0)}`}
            </p>
            {quantosInativos > 0 && (
              <CaixaDeSelecao
                rotulo={`Mostrar inativos (${numeroBR(quantosInativos, 0)})`}
                classeDoContorno="items-center text-[12.5px] text-muted-foreground"
                checked={inativos}
                onChange={(e) => filtrar(() => setInativos(e.target.checked))}
              />
            )}
          </div>
          {!insumos.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhum insumo cadastrado.</p>
          ) : !visiveis.length ? (
            <p className="py-10 text-center text-muted-foreground">Nenhum insumo encontrado.</p>
          ) : (
            <>
              <div className="cartao overflow-hidden">
                <div aria-hidden className="sobretitulo flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-2 sm:px-5">
                  <span>Descrição</span>
                  <span>{biblioteca ? 'Compra' : 'Preço de compra'}</span>
                </div>
                <ul aria-label="Insumos">
                  {daPagina.map((i) => (
                    <ItemDaLista
                      key={i.id}
                      insumo={i}
                      aberto={aberto === i.id}
                      comACompra={biblioteca}
                      aoAbrir={() => {
                        setAviso('');
                        setAberto(i.id);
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
        </>
      )}

      {inventario && <JanelaDoInventario insumos={todos} aoFechar={() => setInventario(false)} />}
      {novo && (
        <JanelaDoNovoInsumo
          insumos={todos}
          comQuantidade={biblioteca}
          aoFechar={() => setNovo(false)}
          aoSalvar={() => {
            setNovo(false);
            setAviso('Insumo salvo.');
          }}
        />
      )}
      {doAberto && (
        <JanelaDoInsumo
          key={doAberto.id}
          insumo={doAberto}
          insumos={todos}
          aoFechar={() => setAberto(null)}
          aoExcluir={() => {
            setAberto(null);
            setAviso('Insumo excluído.');
          }}
        />
      )}
    </>
  );
}

/**
 * O cartão do aviso dos preços: o ícone, o aviso da dona em destaque e, embaixo, a data da referência ("Atualizado em
 * …"). Passados 30 dias, o cartão muda para o tom de atenção e pede para conferir os valores.
 */
function AvisoDosPrecos({ referencia, antiga }: { referencia: string | null; antiga: boolean }) {
  const Icone = antiga ? AlertTriangle : Info;
  // O OK esconde o aviso até fechar a aba do navegador (a dona pediu um OK dentro do cartão).
  const [fechado, setFechado] = useState(() => {
    try {
      return sessionStorage.getItem(CHAVE_DO_AVISO_FECHADO) === '1';
    } catch {
      return false;
    }
  });
  if (fechado) return null;
  const fechar = () => {
    setFechado(true);
    try {
      sessionStorage.setItem(CHAVE_DO_AVISO_FECHADO, '1');
    } catch {
      // sem armazenamento: some só nesta tela
    }
  };
  return (
    <section
      role="note"
      aria-label="Aviso dos preços"
      data-antiga={antiga || undefined}
      className={cn('mb-4 flex gap-3 rounded-xl border px-4 py-3.5 sm:items-center sm:px-5', antiga ? 'border-warning/40 bg-warning/10' : 'border-primary/20 bg-accent/70')}
    >
      <span aria-hidden className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', antiga ? 'bg-warning/20 text-foreground' : 'bg-card text-primary-forte shadow-cartao')}>
        <Icone className="h-[1.1rem] w-[1.1rem]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold leading-snug text-foreground">{AVISO_DOS_PRECOS}</p>
        <p className="numeros mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
          {referencia ? <>Preço de referência. Atualizado em {dataBR(referencia)}.</> : 'Nenhum preço de referência em uso.'}
          {antiga && <span className="mt-0.5 block font-semibold text-foreground">{AVISO_DA_REFERENCIA_ANTIGA}</span>}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" className="shrink-0 self-center" onClick={fechar}>
        OK
      </Button>
    </section>
  );
}

/** Um botão da faixa dos grupos principais: o nome e a contagem; o escolhido fica preenchido. */
function BotaoDoGrupo({ nome, quantidade, ativo, aoEscolher }: { nome: string; quantidade: number; ativo: boolean; aoEscolher(): void }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={aoEscolher}
      className={cn(
        'flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50',
      )}
    >
      {rotuloDoValor(nome)}
      <span className={cn('numeros rounded-full px-1.5 text-[11.5px]', ativo ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground')}>{numeroBR(quantidade, 0)}</span>
    </button>
  );
}

/**
 * Uma linha da lista: só a Descrição e o Preço De Compra (por unidade do insumo), sem ponto colorido, e o selo
 * "Inativo" do desativado. A linha inteira é o botão que abre a janela do item.
 */
function ItemDaLista({ insumo: i, aberto, aoAbrir, comACompra = false }: { insumo: Insumo; aberto: boolean; aoAbrir(): void; comACompra?: boolean }) {
  const situacao = situacaoDoPreco(i);
  const inativo = !insumoAtivo(i);
  return (
    <li data-insumo={i.id} className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={aoAbrir}
        className={cn(
          'flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
          aberto && 'bg-accent/30',
        )}
      >
        <span title={i.nome} className={cn('min-w-0 flex-1 truncate text-[14px] font-medium leading-snug', inativo && 'text-muted-foreground')}>
          {emFrase(i.nome)}
        </span>
        {inativo && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">Inativo</span>}
        {i.naoUso && !comACompra && <SeloNaoUso />}
        {/* sem ponto colorido antes do preço (pedido da dona de 16/10/2026): o Preço de Referência fica dito na janela */}
        <span data-preco className="numeros flex shrink-0 items-center gap-2 text-[13.5px]">
          {situacao === 'sem' ? (
            <span className="text-fraca">Sem preço</span>
          ) : comACompra ? (
            // na biblioteca (12/11/2026): a compra inteira, "R$ 25,00 / 5 KG"
            <span>
              <span className="font-semibold">{reais(i.precoPorEmbalagem)}</span>
              <span className="text-[12px] text-fraca">{` / ${numeroBR(i.quantidadeNaEmbalagem, 3)} ${i.unidade}`}</span>
            </span>
          ) : (
            <span>
              <span className="font-semibold">{reais(precoPorUnidade(i))}</span>
              <span className="text-[12px] text-fraca"> / {i.unidade}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
