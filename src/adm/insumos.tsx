import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, FileSpreadsheet, Info, PanelLeftClose, PanelLeftOpen, Plus, Search, Warehouse } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarEstoque, useInsumos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { lerNumero, numeroBR } from '@/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/dominio/estoque';
import {
  chaveDaCategoria,
  custoLiquido,
  dadosComPrecoDeCompra,
  dadosComUnidade,
  gruposDeInsumos,
  mesmaGrandeza,
  precoPorUnidade,
  rendimentoPercentual,
  situacaoDoEstoque,
  situacaoDoPreco,
  temFC,
  UNIDADES,
  type DadosDoInsumo,
  type Insumo,
  type SituacaoDoEstoque,
  type SituacaoDoPreco,
  type Unidade,
} from '@/dominio/insumos';
import { cn } from '@/lib/utils';
import { AvisoDeSucesso, JanelaDeMovimentacao, JanelaDoHistorico, mensagemDoErro, semAcento } from './estoque-comum';
import { JanelaDoItem, JanelaDoNovoInsumo, reais, ROTULO_DO_PRECO, rotuloDaCategoria, textoDoPreco } from './formulario-insumo';

/** Quantos itens a lista desenha de cada vez: com quase dois mil insumos, a tela nunca monta todos. */
export const ITENS_POR_PAGINA = 50;
/** O aviso fixo da tela: o sistema só traz uma base de preços. */
export const AVISO_DOS_PRECOS = 'Os Preços São Uma Base. Ajuste O Valor De Cada Insumo Conforme A Sua Região.';

const SITUACOES: readonly SituacaoDoEstoque[] = ['Normal', 'Baixo', 'Zerado'];
const PRECOS: readonly SituacaoDoPreco[] = ['sem', 'base', 'ajustado'];
/** As sete colunas, na ordem da tabela modelo da dona, com o nome curto que cabe numa linha. */
export const COLUNAS = ['Código', 'Descrição', 'Unidade', 'Preço De Compra', 'FC', 'Rendimento', 'Custo Líquido'] as const;
/** O que cada nome curto quer dizer (aparece ao passar o mouse no cabeçalho). */
const NOME_INTEIRO: Partial<Record<(typeof COLUNAS)[number], string>> = { 'Preço De Compra': 'Preço De Compra Por Unidade (R$)', FC: 'Fator De Correção', Rendimento: 'Rendimento (%)' };
/** A largura de cada coluna na tabela; a Descrição fica com o que sobra. */
const LARGURA = ['md:w-[5.75rem]', '', 'md:w-[5rem]', 'md:w-[7.25rem]', 'md:w-[3.75rem]', 'md:w-[5.5rem]', 'md:w-[6.25rem]'] as const;

type Aberta = { janela: 'novo' } | { janela: 'item'; id: string; aviso?: string } | { janela: 'historico'; id: string } | { janela: 'lancar'; id: string; tipo: TipoDeMovimentacao } | null;

/**
 * `/adm/insumos`: o cadastro de insumos, numa tabela como a da planilha da dona: sete colunas numa linha compacta por
 * item (Código, Descrição, Unidade, Preço De Compra, FC, Rendimento e Custo Líquido), a partir da largura de um tablet;
 * abaixo disso, cada item é um cartão pequeno. Só a Unidade e o Preço De Compra são editados, na própria linha; as três
 * últimas colunas são contas, sombreadas. A busca e os filtros ficam numa barra só; as categorias, com a contagem, numa
 * lista ao lado no computador largo (dá para recolher) e numa lista de escolha nas telas menores. A lista vem em
 * páginas. O estoque de cada item (saldo, Entrada, Perda, Ajuste, Histórico e a quantidade mínima) fica na janela do
 * item, que abre pelo nome ou pelo botão do fim da linha.
 */
export function Insumos() {
  const lista = useInsumos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [subcategoria, setSubcategoria] = useState('');
  const [preco, setPreco] = useState<SituacaoDoPreco | ''>('');
  const [situacao, setSituacao] = useState<SituacaoDoEstoque | ''>('');
  const [pagina, setPagina] = useState(1);
  const [aberta, setAberta] = useState<Aberta>(null);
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
  const doItem = aberta && 'id' in aberta ? insumos.find((i) => i.id === aberta.id) : undefined;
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
  function abrir(janela: Aberta) {
    setAviso('');
    setAberta(janela);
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
            <Button onClick={() => abrir({ janela: 'novo' })}>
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
      {lista.isError && <Alerta>Não Foi Possível Carregar Os Insumos.</Alerta>}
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
                aria-label="Buscar Por Nome Ou Código"
                placeholder="Buscar Por Nome Ou Código"
                className="h-10 pl-9"
                value={busca}
                onChange={(e) => filtrar(() => setBusca(e.target.value))}
              />
            </div>
            {/* nas telas menores, as categorias são uma lista de escolha (no computador largo, a lista ao lado) */}
            <div className="col-span-2 xl:hidden md:w-[13rem] md:shrink-0">
              <Seletor compacto aria-label="Categoria" value={categoria === null ? '' : `:${categoria}`} onChange={(e) => escolherCategoria(e.target.value === '' ? null : e.target.value.slice(1))}>
                <option value="">Todas As Categorias ({numeroBR(insumos.length, 0)})</option>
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
                  <option value="">Todas As Subcategorias</option>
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
                <option value="">Todos Os Preços</option>
                {PRECOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_DO_PRECO[p]}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="md:w-[9.5rem] md:shrink-0">
              <Seletor compacto aria-label="Situação Do Estoque" value={situacao} onChange={(e) => filtrar(() => setSituacao(e.target.value as SituacaoDoEstoque | ''))}>
                <option value="">Todo O Estoque</option>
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
                {numeroBR(insumos.length, 0)} {insumos.length === 1 ? 'Item' : 'Itens'}, {numeroBR(semPreco, 0)} Sem Preço
                {comFiltro && `. Mostrando ${numeroBR(visiveis.length, 0)}`}
              </p>
              {!insumos.length ? (
                <p className="cartao p-5 text-muted-foreground">Nenhum Insumo Cadastrado.</p>
              ) : !visiveis.length ? (
                <p className="py-10 text-center text-muted-foreground">Nenhum Insumo Encontrado.</p>
              ) : (
                <>
                  <div className="cartao">
                    <table aria-label="Insumos" className="block w-full border-separate border-spacing-0 text-[13px] md:table md:table-fixed">
                      <thead className="sr-only md:not-sr-only md:table-header-group">
                        <tr>
                          {COLUNAS.map((c, n) => (
                            <th
                              key={c}
                              scope="col"
                              title={NOME_INTEIRO[c]}
                              className={cn(
                                'sobretitulo border-b border-border px-2 py-2 text-left align-middle font-semibold first:rounded-tl-lg first:pl-3 md:sticky md:top-[7.75rem] md:z-10',
                                LARGURA[n],
                                n >= 3 && 'text-right',
                                n >= 4 ? 'bg-muted' : 'bg-card',
                              )}
                            >
                              {c}
                            </th>
                          ))}
                          <th scope="col" className="border-b border-border bg-card md:sticky md:top-[7.75rem] md:z-10 md:w-[2.75rem] md:rounded-tr-lg">
                            <span className="sr-only">Estoque</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="block md:table-row-group">
                        {daPagina.map((i) => (
                          <LinhaDoInsumo key={i.id} insumo={i} abrir={abrir} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {paginas > 1 && (
                    <nav aria-label="Páginas" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <p className="numeros text-[12.5px] text-muted-foreground">
                        Mostrando {numeroBR((atual - 1) * ITENS_POR_PAGINA + 1, 0)} A {numeroBR((atual - 1) * ITENS_POR_PAGINA + daPagina.length, 0)} De {numeroBR(visiveis.length, 0)}
                      </p>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
                          <ChevronLeft aria-hidden />
                          Anterior
                        </Button>
                        <p className="numeros min-w-[7.5rem] text-center text-[13px] font-medium">
                          Página {atual} De {paginas}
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

      {aberta?.janela === 'novo' && (
        <JanelaDoNovoInsumo
          insumos={insumos}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => {
            setAberta(null);
            setAviso('Insumo Salvo.');
          }}
        />
      )}
      {aberta?.janela === 'item' && doItem && (
        <JanelaDoItem
          insumo={doItem}
          aviso={aberta.aviso}
          aoFechar={() => setAberta(null)}
          aoLancar={(tipo) => abrir({ janela: 'lancar', id: doItem.id, tipo })}
          aoVerHistorico={() => abrir({ janela: 'historico', id: doItem.id })}
        />
      )}
      {/* depois de lançar (ou de ver o histórico), a janela do item volta, já com o saldo novo */}
      {aberta?.janela === 'lancar' && doItem && (
        <JanelaDeMovimentacao
          alvo="insumo"
          item={doItem}
          tipo={aberta.tipo}
          aoFechar={() => setAberta({ janela: 'item', id: doItem.id })}
          aoLancar={() => setAberta({ janela: 'item', id: doItem.id, aviso: 'Movimentação Lançada.' })}
        />
      )}
      {aberta?.janela === 'historico' && doItem && <JanelaDoHistorico alvo="insumo" item={doItem} aoFechar={() => setAberta({ janela: 'item', id: doItem.id })} />}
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

/** O rótulo pequeno de um valor no cartão do celular; na tabela, quem diz é o cabeçalho. */
const Rotulo = ({ children }: { children: string }) => (
  <span data-rotulo className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-fraca md:hidden">
    {children}
  </span>
);
/** Uma célula: bloco no cartão do celular, célula de verdade na tabela (linha de 44 a 48 px). */
const CELULA = 'block min-w-0 md:table-cell md:border-b md:border-border/60 md:px-2 md:py-1.5 md:align-middle md:group-last:border-b-0';
/** As colunas que o sistema calcula: sombreadas, como na tabela modelo, alinhadas à direita e nunca um campo. */
const CALCULADA = 'numeros text-[12px] text-muted-foreground md:bg-muted/50 md:text-right md:text-[13px] md:text-foreground';

type Gravacao = { estado: 'parado' } | { estado: 'salvando' } | { estado: 'salvo' } | { estado: 'erro'; mensagem: string };

/**
 * Uma linha da tabela: no computador, as sete colunas da dona; no celular, os mesmos valores empilhados com o rótulo
 * em cima. A Unidade e o Preço De Compra gravam ao sair do campo (ou com Enter) e dizem "Salvo" ou o erro ali mesmo.
 */
function LinhaDoInsumo({ insumo: i, abrir }: { insumo: Insumo; abrir(janela: Aberta): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const situacao = situacaoDoPreco(i);
  const porUnidade = precoPorUnidade(i);
  const guardado = situacao === 'sem' ? '' : textoDoPreco(porUnidade);
  const [texto, setTexto] = useState(guardado);
  const [gravacao, setGravacao] = useState<Gravacao>({ estado: 'parado' });
  // o preço mudou por fora (outra tela, a troca da unidade): o campo acompanha
  useEffect(() => setTexto(guardado), [guardado]);

  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onMutate: () => setGravacao({ estado: 'salvando' }),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      setGravacao({ estado: 'salvo' });
    },
    onError: (erro) => setGravacao({ estado: 'erro', mensagem: mensagemDoErro(erro, 'Não Foi Possível Salvar.') }),
  });

  function gravarPreco() {
    if (salvar.isPending || texto.trim() === guardado) return;
    if (texto.trim() === '') return setTexto(guardado); // apagar o campo não apaga o preço
    // aceita "6,98", "6.98", "R$ 6,98" e "1.234,56"
    const numero = lerNumero(
      texto
        .replace(/^\s*R\$\s*/i, '')
        .replace(/\.(?=\d{3}(\D|$))/g, '')
        .trim(),
    );
    if (numero === null || numero < 0) return setGravacao({ estado: 'erro', mensagem: 'Informe Um Preço Válido, Como 6,98.' });
    salvar.mutate(dadosComPrecoDeCompra(i, numero));
  }
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      setTexto(guardado);
      setGravacao({ estado: 'parado' });
    }
  }
  // com movimentações no estoque, a unidade só troca dentro da mesma medida (g e kg, ml e L)
  const unidades = UNIDADES.filter((u) => i.ultimaMovimentacaoEm === undefined || mesmaGrandeza(u, i.unidade));
  const estoque = situacaoDoEstoque(i);

  return (
    <tr
      data-insumo={i.id}
      className="group grid grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 border-b border-border/60 px-3 py-2.5 last:border-b-0 md:table-row md:h-[46px] md:p-0 md:hover:bg-accent/25"
    >
      <td className={cn(CELULA, 'numeros truncate text-[11px] text-fraca md:pl-3 md:text-[12px] md:text-muted-foreground')}>{i.codigo ?? <span className="text-fraca">Sem Código</span>}</td>
      <td className={cn(CELULA, 'col-span-2')}>
        <button
          type="button"
          onClick={() => abrir({ janela: 'item', id: i.id })}
          title={i.nome}
          className="block max-w-full truncate text-left text-[13.5px] font-semibold underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none md:text-[13px]"
        >
          {i.nome}
        </button>
      </td>
      <td className={cn(CELULA, 'order-2')}>
        <Seletor
          compacto
          aria-label={`Unidade: ${i.nome}`}
          value={i.unidade}
          disabled={salvar.isPending}
          className="h-8 text-[13px]"
          onChange={(e) => e.target.value !== i.unidade && salvar.mutate(dadosComUnidade(i, e.target.value as Unidade))}
        >
          {unidades.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Seletor>
      </td>
      <td className={cn(CELULA, 'order-2')}>
        <div className="relative">
          {/* o preço de base é só um ponto discreto dentro do campo (o nome inteiro fica para o leitor de tela e no mouse) */}
          {situacao === 'base' && (
            <span data-preco-de-base title="Preço De Base" className="pointer-events-none absolute left-2 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary">
              <span className="sr-only">Preço De Base</span>
            </span>
          )}
          <Input
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Preço De Compra Por Unidade: ${i.nome}`}
            aria-invalid={gravacao.estado === 'erro' ? true : undefined}
            placeholder="Sem Preço"
            title={situacao === 'base' ? 'Preço De Base' : undefined}
            className={cn('numeros h-8 px-2 text-right text-[13px]', situacao === 'base' && 'pl-5', gravacao.estado === 'salvo' && 'pr-6')}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              if (gravacao.estado !== 'salvando') setGravacao({ estado: 'parado' });
            }}
            onBlur={gravarPreco}
            onKeyDown={aoTeclar}
          />
          {gravacao.estado === 'salvando' && (
            <span role="status" className="sr-only">
              Salvando…
            </span>
          )}
          {gravacao.estado === 'salvo' && (
            <span role="status" title="Salvo" className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-success">
              <Check className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">Salvo</span>
            </span>
          )}
        </div>
        {gravacao.estado === 'erro' && (
          <p role="alert" className="mt-0.5 break-words text-[11.5px] leading-tight text-destructive md:text-right">
            {gravacao.mensagem}
          </p>
        )}
      </td>
      <td data-calculada className={cn(CELULA, CALCULADA, 'order-3 col-span-2', !temFC(i) && 'md:text-fraca')}>
        <Rotulo>FC</Rotulo>
        {temFC(i) ? numeroBR(i.fc, 2, 2) : 'Sem FC'}
        <span className="md:hidden"> · </span>
        <span className="md:hidden">
          <Rotulo>Rendimento</Rotulo>
          {temFC(i) ? `${rendimentoPercentual(i.fc)}%` : 'Sem FC'}
        </span>
      </td>
      <td data-calculada className={cn(CELULA, CALCULADA, 'hidden md:table-cell', !temFC(i) && 'md:text-fraca')}>
        {temFC(i) ? `${rendimentoPercentual(i.fc)}%` : 'Sem FC'}
      </td>
      <td data-calculada className={cn(CELULA, CALCULADA, 'order-2 text-right text-[13px] font-semibold text-foreground md:font-medium', (!temFC(i) || situacao === 'sem') && 'font-normal text-fraca md:text-fraca')}>
        <Rotulo>Custo Líquido</Rotulo>
        {situacao === 'sem' ? 'Sem Preço' : temFC(i) ? reais(custoLiquido(porUnidade, i.fc)) : 'Sem FC'}
      </td>
      <td className={cn(CELULA, 'order-1 md:pr-1.5 md:text-right')}>
        <button
          type="button"
          onClick={() => abrir({ janela: 'item', id: i.id })}
          aria-label={`Estoque: ${i.nome}`}
          title={`Estoque ${estoque}`}
          className="relative grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Warehouse className="h-4 w-4" aria-hidden />
          <span className={cn('absolute right-1 top-1 h-1.5 w-1.5 rounded-full ring-2 ring-card', estoque === 'Normal' ? 'bg-success' : estoque === 'Baixo' ? 'bg-primary' : 'bg-fraca')} aria-hidden />
        </button>
      </td>
    </tr>
  );
}
