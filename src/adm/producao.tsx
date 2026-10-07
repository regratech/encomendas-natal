import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, ListChecks, Printer, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras, useFaltasDaProducao, useListaDeCompras, usePrecos, useProdutos, useReceitas } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { dataLocal, formatarDataCurta } from '@/dominio/agenda';
import { chaveDoIngrediente, estadoNoProduto, lerOrigem, origemDoProduto, SEM_DATA, type EstadoDoIngrediente, type OrigemDaCompra } from '@/dominio/compras';
import { normalizarNome, porUnidade } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { rotuloDaQuantidade } from '@/dominio/pedidos';
import { ingredientesPorProduto, produtosDoDia, type IngredienteParaComprar, type ProdutoComIngredientes, type ProdutoDoDia } from '@/dominio/producao';
import { relogio } from '@/lib/relogio';
import { cn } from '@/lib/utils';

/** As células das tabelas simples do ADM (Produção, Lista de compras e Relatório). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: 'sobretitulo border-b border-border/80 pb-2 text-left font-semibold',
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'numeros whitespace-nowrap text-right',
  rodape: 'pt-3 font-semibold',
};

/** "2 unidades · 20 pessoas" (o que houver). */
export function rotuloDasQuantidades(l: Pick<ProdutoDoDia, 'unidades' | 'pessoas'>): string {
  const partes = [];
  if (l.unidades) partes.push(rotuloDaQuantidade({ modo: 'unidades', quantidade: l.unidades }));
  if (l.pessoas) partes.push(rotuloDaQuantidade({ modo: 'pessoas', quantidade: l.pessoas }));
  return partes.join(' · ');
}

export const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

/** "qui, 24/12" ou "Sem data": de qual produção (data) veio um item da lista de compras. */
export const rotuloDaOrigem = (origem: string) => {
  const { data } = lerOrigem(origem);
  return data === SEM_DATA ? 'Sem data' : formatarDataCurta(data);
};

const SELO: Record<EstadoDoIngrediente, string> = {
  Disponível: 'bg-muted text-muted-foreground',
  Falta: 'bg-destructive/10 text-destructive',
  'Na lista de compras': 'bg-accent text-accent-foreground',
};

function SeloDoIngrediente({ estado }: { estado: EstadoDoIngrediente }) {
  return (
    <span className={cn('mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', SELO[estado])}>
      {estado === 'Na lista de compras' && <ShoppingCart className="h-3 w-3" aria-hidden />}
      {estado}
    </span>
  );
}

/** Pôr na lista (com a origem do produto) ou tirar uma origem da lista, na ordem. */
type Mudanca =
  | { tipo: 'marcar'; ingrediente: Pick<IngredienteParaComprar, 'nome' | 'unidade' | 'quantidade'>; origem: OrigemDaCompra }
  | { tipo: 'desmarcar'; nome: string; unidade: string; origem: OrigemDaCompra };

/**
 * `/adm/producao`: os produtos de uma data (as datas dos pedidos, ou "Sem data"); ao abrir um produto, os ingredientes
 * necessários só dele, pelas receitas. Cada ingrediente fica Disponível ou, marcado como Falta, vai na hora para a
 * Lista de compras com a origem "data + produto" (o mesmo ingrediente em dois produtos soma num item só).
 */
export function Producao() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const compras = useListaDeCompras();
  const faltas = useFaltasDaProducao();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [soConfirmados, setSoConfirmados] = useState(false);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());

  const mudar = useMutation({
    mutationFn: async (mudancas: Mudanca[]) => {
      for (const m of mudancas) {
        if (m.tipo === 'marcar') await repos.compras.adicionar(m.ingrediente, m.origem);
        else await repos.compras.removerOrigem(normalizarNome(m.nome), m.origem, m.unidade);
      }
    },
    onSettled: () => invalidarCompras(consultas),
  });

  const consultasDaPagina = [lista, produtos, receitas, precos, compras, faltas];
  if (consultasDaPagina.some((c) => c.isLoading)) return <Carregando />;
  if (consultasDaPagina.some((c) => c.isError)) return <Alerta className="mt-8">Não foi possível carregar a produção.</Alerta>;

  const ativos = (lista.data ?? []).filter((p) => !p.excluidoEm);
  const datas = [...new Set(ativos.flatMap((p) => (p.entrega?.data ? [p.entrega.data] : [])))].sort();
  const temSemData = ativos.some((p) => !p.entrega?.data);
  const hoje = dataLocal(relogio.agora());
  const padrao = datas.find((d) => d >= hoje) ?? (temSemData ? SEM_DATA : datas[datas.length - 1]) ?? SEM_DATA;
  const valor = escolhida ?? padrao;
  const data = valor === SEM_DATA ? null : valor;
  const origemDaData = data ?? SEM_DATA;

  const doDia = ingredientesPorProduto(produtosDoDia(ativos, data, { soConfirmados }), produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const custoDoDia = doDia.reduce((s, p) => s + p.ingredientes.total, 0);
  const estado = (p: ProdutoComIngredientes, l: IngredienteParaComprar) =>
    estadoNoProduto(chaveDoIngrediente(l.nome, l.unidade), origemDaData, p.produtoId, faltas.data ?? {}, compras.data ?? []);

  const marcar = (p: ProdutoComIngredientes, linhas: IngredienteParaComprar[]): Mudanca[] =>
    linhas.map((l) => ({ tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: l.quantidade }, origem: origemDoProduto(origemDaData, p.produtoId) }));

  /**
   * Desmarcar tira só a origem deste produto. Numa marca antiga (do dia inteiro, valendo para todos os produtos), a
   * origem do dia sai e os outros produtos que usam o ingrediente continuam marcados, agora cada um com a sua origem.
   */
  function desmarcar(p: ProdutoComIngredientes, l: IngredienteParaComprar): Mudanca[] {
    const { origem } = estado(p, l);
    if (!origem) return [];
    const tirar: Mudanca = { tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem };
    if (lerOrigem(origem).produtoId) return [tirar];
    const chave = chaveDoIngrediente(l.nome, l.unidade);
    const outros = doDia.flatMap((q) => {
      if (q.produtoId === p.produtoId) return [];
      const linha = q.ingredientes.linhas.find((x) => chaveDoIngrediente(x.nome, x.unidade) === chave);
      return linha && estado(q, linha).origem === origem ? marcar(q, [linha]) : [];
    });
    return [tirar, ...outros];
  }

  const alternar = (id: string) =>
    setAbertos((atuais) => {
      const novos = new Set(atuais);
      if (novos.has(id)) novos.delete(id);
      else novos.add(id);
      return novos;
    });

  return (
    <>
      <Cabecalho
        titulo="Produção"
        texto={<span className="numeros">{data ? formatarDataCurta(data) : 'Sem data'}</span>}
        acao={
          <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        }
      />

      <div className="cartao mb-5 flex flex-wrap items-end gap-x-6 gap-y-3 p-4 print:hidden">
        <label className="grid gap-1.5 text-sm font-medium">
          Data
          <Seletor className="numeros" classeDoContorno="min-w-[12rem]" icone={<CalendarDays />} value={valor} onChange={(e) => setEscolhida(e.target.value)}>
            {datas.map((d) => (
              <option key={d} value={d}>
                {formatarDataCurta(d)}
              </option>
            ))}
            {(temSemData || !datas.length) && <option value={SEM_DATA}>Sem data</option>}
          </Seletor>
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={soConfirmados} onChange={(e) => setSoConfirmados(e.target.checked)} />
          Só pagamento confirmado
        </label>
      </div>

      {!doDia.length ? (
        <p className="cartao p-5 text-muted-foreground">Nenhum pedido para esta data.</p>
      ) : (
        <section className="cartao p-5" aria-labelledby="titulo-produtos">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="titulo-produtos" className="font-titulo text-lg font-semibold">
              Produtos
            </h2>
            <Button asChild variant="ghost" size="sm" className="print:hidden">
              <Link to="/adm/compras">
                <ShoppingCart aria-hidden />
                Ver lista de compras
              </Link>
            </Button>
          </div>

          <ul aria-label="Produtos" className="divide-y divide-border/60 border-y border-border/60">
            {doDia.map((p) => {
              const aberto = abertos.has(p.produtoId);
              const idDoPainel = `ingredientes-${p.produtoId}`;
              const estados = p.ingredientes.linhas.map((l) => estado(p, l).estado);
              const marcados = estados.filter((e) => e !== 'Disponível').length;
              const foraDaLista = p.ingredientes.linhas.filter((_, i) => estados[i] === 'Disponível');
              return (
                <li key={p.produtoId} aria-label={p.nome} className="print:break-inside-avoid">
                  <button
                    type="button"
                    aria-expanded={aberto}
                    aria-controls={idDoPainel}
                    onClick={() => alternar(p.produtoId)}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform print:hidden', aberto && 'rotate-180')} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{p.nome}</span>
                      <span className="numeros block text-[13px] text-muted-foreground">
                        {rotuloDasQuantidades(p)} · {p.pedidos === 1 ? '1 pedido' : `${p.pedidos} pedidos`}
                      </span>
                    </span>
                    {marcados > 0 && (
                      <span className="numeros inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                        <ShoppingCart className="h-3 w-3" aria-hidden />
                        {marcados} em falta
                      </span>
                    )}
                  </button>

                  <div id={idDoPainel} hidden={!aberto} className="pb-4 pl-7 print:block">
                    <h3 className="sobretitulo mb-1 font-semibold">Ingredientes necessários</h3>
                    {p.ingredientes.semReceita.length > 0 && <Alerta tipo="aviso">Sem receita: fica fora da lista de compras.</Alerta>}
                    {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
                    {p.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedidos antigos por pessoa ficam fora da lista de compras.</p>}
                    {p.ingredientes.linhas.length > 0 && (
                      <>
                        <table aria-label={`Ingredientes necessários: ${p.nome}`} className={TABELA.tabela}>
                          <thead className="sr-only">
                            <tr>
                              <th className="print:hidden">Falta</th>
                              <th>Ingrediente</th>
                              <th>Quantidade</th>
                            </tr>
                          </thead>
                          <tbody>
                            {p.ingredientes.linhas.map((l, i) => {
                              const e = estados[i];
                              const marcada = e !== 'Disponível';
                              return (
                                <tr key={`${l.nome}|${l.unidade}`} className="print:break-inside-avoid">
                                  <td className={`${TABELA.celula} w-9 align-middle print:hidden`}>
                                    <input
                                      type="checkbox"
                                      className="h-5 w-5 accent-primary"
                                      aria-label={`Falta: ${l.nome}`}
                                      checked={marcada}
                                      disabled={mudar.isPending}
                                      onChange={() => mudar.mutate(marcada ? desmarcar(p, l) : marcar(p, [l]))}
                                    />
                                  </td>
                                  <td className={`${TABELA.celula} pr-3`}>
                                    <span className="block">{l.nome}</span>
                                    <SeloDoIngrediente estado={e} />
                                  </td>
                                  <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                          {foraDaLista.length > 0 ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="-ml-3 print:hidden"
                              disabled={mudar.isPending}
                              onClick={() => mudar.mutate(marcar(p, foraDaLista))}
                            >
                              <ListChecks aria-hidden />
                              Marcar todos como faltando
                            </Button>
                          ) : (
                            <span />
                          )}
                          <p className="text-sm text-muted-foreground">
                            Custo estimado: <span className="numeros font-semibold text-primary-forte">{formatarReais(p.ingredientes.total)}</span>
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 text-right">
            <p className="text-sm text-muted-foreground">
              Custo estimado do dia: <span className="numeros font-semibold text-primary-forte">{formatarReais(custoDoDia)}</span>
            </p>
          </div>
        </section>
      )}
    </>
  );
}
