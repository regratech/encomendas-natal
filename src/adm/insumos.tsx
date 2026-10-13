import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, FileSpreadsheet, Info, Plus, Search } from 'lucide-react';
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
/** As colunas, na ordem da tabela modelo da dona. */
export const COLUNAS = ['Código', 'Descrição', 'Unidade', 'Preço De Compra Por Unidade (R$)', 'Fator De Correção', 'Rendimento (%)', 'Custo Líquido'] as const;

type Aberta = { janela: 'novo' } | { janela: 'item'; id: string; aviso?: string } | { janela: 'historico'; id: string } | { janela: 'lancar'; id: string; tipo: TipoDeMovimentacao } | null;

/**
 * `/adm/insumos`: o cadastro de insumos, na tabela da dona (Código, Descrição, Unidade, Preço De Compra Por Unidade,
 * Fator De Correção, Rendimento e Custo Líquido). Só a Unidade e o Preço De Compra são editados, na própria linha; as
 * três últimas colunas são contas. Busca por nome ou código, categorias com a contagem, filtros de preço e de estoque,
 * e a lista em páginas. O estoque de cada item (saldo, Entrada, Perda, Ajuste, Histórico e a quantidade mínima) fica
 * na janela do item.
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
      <p role="note" className="mb-4 flex items-start gap-2.5 rounded-md border border-primary/20 bg-accent px-4 py-3 text-sm font-medium text-accent-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{AVISO_DOS_PRECOS}</span>
      </p>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não Foi Possível Carregar Os Insumos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data && (
        <>
          <div data-filtros className="sticky top-16 z-20 -mx-4 mb-3 grid gap-2 border-b border-border/60 bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
                <Input
                  type="search"
                  aria-label="Buscar Por Nome Ou Código"
                  placeholder="Buscar Por Nome Ou Código"
                  className="pl-10"
                  value={busca}
                  onChange={(e) => filtrar(() => setBusca(e.target.value))}
                />
              </div>
              <Seletor aria-label="Preço" value={preco} onChange={(e) => filtrar(() => setPreco(e.target.value as SituacaoDoPreco | ''))}>
                <option value="">Todos Os Preços</option>
                {PRECOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_DO_PRECO[p]}
                  </option>
                ))}
              </Seletor>
              <Seletor aria-label="Situação Do Estoque" value={situacao} onChange={(e) => filtrar(() => setSituacao(e.target.value as SituacaoDoEstoque | ''))}>
                <option value="">Todo O Estoque</option>
                {SITUACOES.map((s) => (
                  <option key={s} value={s}>
                    Estoque {s}
                  </option>
                ))}
              </Seletor>
            </div>
            <p aria-label="Contagem" className="numeros text-[13px] text-muted-foreground">
              {numeroBR(insumos.length, 0)} {insumos.length === 1 ? 'Item' : 'Itens'}, {numeroBR(semPreco, 0)} Sem Preço
              {comFiltro && `. Mostrando ${numeroBR(visiveis.length, 0)}`}
            </p>
          </div>

          <nav aria-label="Categorias" className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
            <Categoria nome="Todas" quantidade={insumos.length} ativa={categoria === null} aoEscolher={() => escolherCategoria(null)} />
            {grupos.map((g) => (
              <Categoria key={g.chave} nome={rotuloDaCategoria(g.nome)} quantidade={g.quantidade} ativa={categoria === g.chave} aoEscolher={() => escolherCategoria(g.chave)} />
            ))}
          </nav>
          {grupoAtual && grupoAtual.subcategorias.length > 0 && (
            <div className="mb-3 sm:max-w-xs">
              <Seletor aria-label="Subcategoria" value={subcategoria} onChange={(e) => filtrar(() => setSubcategoria(e.target.value))}>
                <option value="">Todas As Subcategorias</option>
                {grupoAtual.subcategorias.map((s) => (
                  <option key={s.chave} value={s.chave}>
                    {rotuloDaCategoria(s.nome)} ({s.quantidade})
                  </option>
                ))}
              </Seletor>
            </div>
          )}

          {!insumos.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhum Insumo Cadastrado.</p>
          ) : !visiveis.length ? (
            <p className="py-10 text-center text-muted-foreground">Nenhum Insumo Encontrado.</p>
          ) : (
            <>
              <div className="cartao">
                <table aria-label="Insumos" className="block w-full text-sm lg:table">
                  <thead className="sr-only lg:not-sr-only lg:table-header-group">
                    <tr className="border-b border-border text-left">
                      {COLUNAS.map((c, n) => (
                        <th key={c} scope="col" className={cn('sobretitulo px-2.5 py-3 align-bottom font-semibold first:pl-4', n >= 3 && 'text-right', n >= 4 && 'bg-muted/60')}>
                          {c}
                        </th>
                      ))}
                      <th scope="col" className="sobretitulo px-2.5 py-3 pr-4 text-right align-bottom font-semibold">
                        Estoque
                      </th>
                    </tr>
                  </thead>
                  <tbody className="block lg:table-row-group">
                    {daPagina.map((i) => (
                      <LinhaDoInsumo key={i.id} insumo={i} abrir={abrir} />
                    ))}
                  </tbody>
                </table>
              </div>
              {paginas > 1 && (
                <nav aria-label="Páginas" className="mt-4 flex items-center justify-between gap-3">
                  <Button variant="outline" size="sm" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
                    <ChevronLeft aria-hidden />
                    Anterior
                  </Button>
                  <p className="numeros text-[13px] text-muted-foreground">
                    Página {atual} De {paginas}
                  </p>
                  <Button variant="outline" size="sm" disabled={atual >= paginas} onClick={() => setPagina(atual + 1)}>
                    Próxima
                    <ChevronRight aria-hidden />
                  </Button>
                </nav>
              )}
            </>
          )}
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

function Categoria({ nome, quantidade, ativa, aoEscolher }: { nome: string; quantidade: number; ativa: boolean; aoEscolher(): void }) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={aoEscolher}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent',
        ativa ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/50',
      )}
    >
      {nome}
      <span className={cn('numeros text-[12px]', ativa ? 'text-primary-foreground/80' : 'text-fraca')}>{numeroBR(quantidade, 0)}</span>
    </button>
  );
}

/** O rótulo de cada valor quando a linha está empilhada (celular); na tabela, quem diz é o cabeçalho. */
const Rotulo = ({ children }: { children: string }) => (
  <span data-rotulo className="sobretitulo mb-1 block lg:hidden">
    {children}
  </span>
);
const CELULA = 'block min-w-0 lg:table-cell lg:px-2.5 lg:py-2.5 lg:align-middle';
/** As colunas que o sistema calcula: sombreadas, como na tabela modelo, e nunca um campo. */
const CALCULADA = 'numeros block rounded-md bg-muted/60 px-2.5 py-1.5 lg:rounded-none lg:bg-transparent lg:px-0 lg:py-0 lg:text-right';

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
    <tr data-insumo={i.id} className="grid grid-cols-2 gap-x-3 gap-y-3 border-b border-border/60 p-4 last:border-b-0 lg:table-row lg:p-0">
      <td className={cn(CELULA, 'numeros col-span-2 text-[12px] text-muted-foreground lg:w-[6.5rem] lg:pl-4 lg:text-[13px]')}>
        <Rotulo>Código</Rotulo>
        {i.codigo ?? <span className="text-fraca">Sem Código</span>}
      </td>
      <td className={cn(CELULA, 'col-span-2')}>
        <Rotulo>Descrição</Rotulo>
        <button
          type="button"
          onClick={() => abrir({ janela: 'item', id: i.id })}
          className="break-words text-left font-semibold underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
        >
          {i.nome}
        </button>
      </td>
      <td className={cn(CELULA, 'lg:w-[5.5rem]')}>
        <Rotulo>Unidade</Rotulo>
        <Seletor
          compacto
          aria-label={`Unidade: ${i.nome}`}
          value={i.unidade}
          disabled={salvar.isPending}
          onChange={(e) => e.target.value !== i.unidade && salvar.mutate(dadosComUnidade(i, e.target.value as Unidade))}
        >
          {unidades.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Seletor>
      </td>
      <td className={cn(CELULA, 'lg:w-[10.5rem]')}>
        <Rotulo>Preço De Compra Por Unidade (R$)</Rotulo>
        <Input
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Preço De Compra Por Unidade: ${i.nome}`}
          aria-invalid={gravacao.estado === 'erro' ? true : undefined}
          placeholder="Sem Preço"
          className="numeros h-9 px-2.5 text-[13px] lg:text-right"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (gravacao.estado !== 'salvando') setGravacao({ estado: 'parado' });
          }}
          onBlur={gravarPreco}
          onKeyDown={aoTeclar}
        />
        <div className="mt-1 flex min-h-[1.125rem] flex-wrap items-center gap-x-2 text-[12px] lg:justify-end">
          {situacao === 'sem' && <span className="font-medium text-muted-foreground">Sem Preço</span>}
          {situacao === 'base' && <span className="rounded-full bg-accent px-2 py-px font-semibold text-accent-foreground">Preço De Base</span>}
          {gravacao.estado === 'salvando' && (
            <span role="status" className="text-muted-foreground">
              Salvando…
            </span>
          )}
          {gravacao.estado === 'salvo' && (
            <span role="status" className="inline-flex items-center gap-1 font-semibold text-success">
              <Check className="h-3 w-3" aria-hidden />
              Salvo
            </span>
          )}
          {gravacao.estado === 'erro' && (
            <span role="alert" className="break-words text-destructive">
              {gravacao.mensagem}
            </span>
          )}
        </div>
      </td>
      <td data-calculada className={cn(CELULA, 'lg:w-[6rem] lg:bg-muted/40')}>
        <Rotulo>Fator De Correção</Rotulo>
        <span className={cn(CALCULADA, !temFC(i) && 'text-fraca')}>{temFC(i) ? numeroBR(i.fc, 2, 2) : 'Sem FC'}</span>
      </td>
      <td data-calculada className={cn(CELULA, 'lg:w-[6.5rem] lg:bg-muted/40')}>
        <Rotulo>Rendimento (%)</Rotulo>
        <span className={cn(CALCULADA, !temFC(i) && 'text-fraca')}>{temFC(i) ? `${rendimentoPercentual(i.fc)}%` : 'Sem FC'}</span>
      </td>
      <td data-calculada className={cn(CELULA, 'lg:w-[7rem] lg:bg-muted/40')}>
        <Rotulo>Custo Líquido</Rotulo>
        <span className={cn(CALCULADA, (!temFC(i) || situacao === 'sem') && 'text-fraca')}>
          {situacao === 'sem' ? 'Sem Preço' : temFC(i) ? reais(custoLiquido(porUnidade, i.fc)) : 'Sem FC'}
        </span>
      </td>
      <td className={cn(CELULA, 'self-end lg:w-[6.5rem] lg:pr-4 lg:text-right')}>
        <Button variant="outline" size="sm" className="w-full lg:w-auto" onClick={() => abrir({ janela: 'item', id: i.id })} aria-label={`Estoque: ${i.nome}`}>
          <span className={cn('h-1.5 w-1.5 rounded-full', estoque === 'Normal' ? 'bg-success' : estoque === 'Baixo' ? 'bg-primary' : 'bg-fraca')} aria-hidden />
          Estoque
        </Button>
      </td>
    </tr>
  );
}
