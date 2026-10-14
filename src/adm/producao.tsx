import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, ListChecks, ListX, Printer, ShoppingBasket, ShoppingCart } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { invalidarCompras, useFaltasDaProducao, useListaDeCompras, usePrecos, useProdutos, useReceitas } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import {
  chaveDoIngrediente,
  estadoNoProduto,
  ORIGEM_GERAL,
  origemDoProduto,
  parteDaLinha,
  pedeMais,
  type EstadoDoIngrediente,
  type OrigemDaCompra,
} from '@/dominio/compras';
import { normalizarNome, porUnidade } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { rotuloDaQuantidade } from '@/dominio/pedidos';
import { ingredientesPorProduto, produtosDaProducao, type IngredienteParaComprar, type ProdutoComIngredientes, type ProdutoDaProducao } from '@/dominio/producao';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { ESTILO } from './janela-do-produto';
import { ProducaoPorPedido } from './producao-por-pedido';
import { Visoes } from './tarefas-comum';

/** As células das tabelas simples do ADM (Produção, Lista de compras e Relatório). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: 'sobretitulo border-b border-border/80 pb-2 text-left font-semibold',
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'numeros whitespace-nowrap text-right',
  rodape: 'pt-3 font-semibold',
};

/** "2 unidades · 20 pessoas" (o que houver). */
export function rotuloDasQuantidades(l: Pick<ProdutoDaProducao, 'unidades' | 'pessoas'>): string {
  const partes = [];
  if (l.unidades) partes.push(rotuloDaQuantidade({ modo: 'unidades', quantidade: l.unidades }));
  if (l.pessoas) partes.push(rotuloDaQuantidade({ modo: 'pessoas', quantidade: l.pessoas }));
  return emTitulo(partes.join(' · '));
}

export const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

const SELO: Record<EstadoDoIngrediente, string> = {
  Disponível: 'bg-muted text-muted-foreground',
  Falta: 'bg-destructive/10 text-destructive',
  'Na lista de compras': 'bg-accent text-accent-foreground',
  Comprado: 'bg-success-suave text-success',
};

function SeloDoIngrediente({ estado }: { estado: EstadoDoIngrediente }) {
  return (
    <span className={cn('mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', SELO[estado])}>
      {estado === 'Na lista de compras' && <ShoppingCart className="h-3 w-3" aria-hidden />}
      {estado === 'Comprado' && <Check className="h-3 w-3" aria-hidden />}
      {emTitulo(estado)}
    </span>
  );
}

/** Os estados das linhas de um produto: as fora da lista (para "Marcar todos") e as em falta (para "Desmarcar todos"). */
interface SituacaoDoProduto {
  situacoes: { estado: EstadoDoIngrediente; marcada: boolean }[];
  foraDaLista: IngredienteParaComprar[];
  /** Marcadas como falta e ainda por comprar (o que já foi comprado fica comprado). */
  emFalta: IngredienteParaComprar[];
}

/**
 * O miolo da janela do produto: "Ingredientes necessários" com o estado de cada um, "Marcar Todos Como Faltando" /
 * "Desmarcar todos" e o custo estimado do produto.
 */
function JanelaDeIngredientes({
  p,
  situacao,
  ocupado,
  aoMarcar,
  aoDesmarcar,
}: {
  p: ProdutoComIngredientes;
  situacao: SituacaoDoProduto;
  ocupado: boolean;
  aoMarcar(linhas: IngredienteParaComprar[]): void;
  aoDesmarcar(linhas: IngredienteParaComprar[]): void;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={ESTILO.tituloDoBloco}>
        <span className={ESTILO.icone}>
          <ShoppingBasket aria-hidden />
        </span>
        Ingredientes Necessários
      </h3>
      {p.ingredientes.semReceita.length > 0 && <Alerta tipo="aviso">Sem Receita: Fica Fora da Lista de Compras.</Alerta>}
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {p.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedidos Antigos por Pessoa Ficam Fora da Lista de Compras.</p>}
      {p.ingredientes.linhas.length > 0 && (
        <>
          <table aria-label={`Ingredientes Necessários: ${p.nome}`} className={TABELA.tabela}>
            <thead className="sr-only">
              <tr>
                <th>Falta</th>
                <th>Ingrediente</th>
                <th>Quantidade</th>
              </tr>
            </thead>
            <tbody>
              {p.ingredientes.linhas.map((l, i) => {
                const { estado: e, marcada: temMarca } = situacao.situacoes[i];
                // Comprado sem marca (a falta foi desmarcada depois da compra) pode ser marcado de novo
                const marcada = e === 'Comprado' ? temMarca : e !== 'Disponível';
                return (
                  <tr key={`${l.nome}|${l.unidade}`}>
                    <td className={`${TABELA.celula} w-9 align-middle`}>
                      <CaixaDeSelecao
                        classeDoContorno="align-middle"
                        aria-label={`Falta: ${l.nome}`}
                        checked={marcada}
                        disabled={ocupado || (e === 'Comprado' && marcada)}
                        title={e === 'Comprado' && marcada ? 'Comprado: Desfaça na Lista de Compras' : undefined}
                        onChange={() => (marcada ? aoDesmarcar([l]) : aoMarcar([l]))}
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
            <div className="-ml-3 flex flex-wrap gap-x-2">
              {situacao.foraDaLista.length > 0 && (
                <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => aoMarcar(situacao.foraDaLista)}>
                  <ListChecks aria-hidden />
                  Marcar Todos como Faltando
                </Button>
              )}
              {situacao.emFalta.length > 0 && (
                <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => aoDesmarcar(situacao.emFalta)}>
                  <ListX aria-hidden />
                  Desmarcar Todos
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Custo Estimado: <span className="numeros font-semibold text-primary-forte">{formatarReais(p.ingredientes.total)}</span>
            </p>
          </div>
        </>
      )}
    </section>
  );
}

/** Pôr na lista (com a origem do produto) ou tirar uma origem da lista, na ordem. */
type Mudanca =
  | { tipo: 'marcar'; ingrediente: Pick<IngredienteParaComprar, 'nome' | 'unidade' | 'quantidade'>; origem: OrigemDaCompra }
  | { tipo: 'desmarcar'; nome: string; unidade: string; origem: OrigemDaCompra };

/**
 * `/adm/producao`: os produtos dos pedidos com pagamento confirmado, fora da lixeira e ainda não entregues (sem data, decisão de
 * 07/10/2026); clicar num produto abre a janela dele com os ingredientes necessários só dele, pelas receitas (a
 * página mostra só a lista de produtos). Cada ingrediente fica
 * Disponível ou, marcado como Falta, vai na hora para a Lista de compras com a origem do produto (o mesmo ingrediente
 * em dois produtos soma num item só). Comprado na lista, fica "Comprado" e só volta à lista se o produto passar a
 * pedir mais (entra só a diferença).
 */
function TotalPorProduto() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const compras = useListaDeCompras();
  const faltas = useFaltasDaProducao();
  const [aberto, setAberto] = useState<string | null>(null);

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
  const carregando = consultasDaPagina.some((c) => c.isLoading);

  const producao = ingredientesPorProduto(produtosDaProducao(lista.data ?? []), produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const custoTotal = producao.reduce((s, p) => s + p.ingredientes.total, 0);
  const estado = (p: ProdutoComIngredientes, l: IngredienteParaComprar) =>
    estadoNoProduto(chaveDoIngrediente(l.nome, l.unidade), p.produtoId, faltas.data ?? {}, compras.data ?? []);

  const marcar = (p: ProdutoComIngredientes, linhas: IngredienteParaComprar[]): Mudanca[] =>
    linhas.map((l) => ({ tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: l.quantidade }, origem: origemDoProduto(p.produtoId) }));

  /**
   * Nova necessidade: a linha marcada como falta num produto que hoje pede mais do que está na lista (mais pedidos
   * chegaram) cresce na lista; se já tinha sido comprada, só a diferença fica pendente.
   */
  const crescer: Mudanca[] = carregando
    ? []
    : producao.flatMap((p) =>
        p.ingredientes.linhas.flatMap((l) => {
          const chave = chaveDoIngrediente(l.nome, l.unidade);
          const origem = origemDoProduto(p.produtoId);
          const parte = parteDaLinha(chave, origem, compras.data ?? []);
          return (faltas.data?.[origem] ?? []).includes(chave) && parte && pedeMais(parte, l.quantidade) ? marcar(p, [l]) : [];
        }),
      );
  const chaveDoCrescer = JSON.stringify(crescer);
  // O último crescer tentado: se a gravação falhar, não tenta o mesmo de novo sem parar (só quando ele mudar).
  const ultimoCrescer = useRef('');
  useEffect(() => {
    if (!crescer.length || mudar.isPending || ultimoCrescer.current === chaveDoCrescer) return;
    ultimoCrescer.current = chaveDoCrescer;
    mudar.mutate(crescer);
    // só quando muda o que crescer (ou quando a gravação anterior termina)
  }, [chaveDoCrescer, mudar.isPending]);

  if (carregando) return <Carregando />;
  if (consultasDaPagina.some((c) => c.isError)) return <Alerta className="mt-8">Não Foi Possível Carregar a Produção.</Alerta>;

  /**
   * Desmarcar tira só a origem deste produto (o que já foi comprado fica). Numa marca antiga (a geral, valendo para
   * todos os produtos), a geral sai e os outros produtos que usam o ingrediente continuam marcados, cada um com a sua.
   */
  function desmarcar(p: ProdutoComIngredientes, l: IngredienteParaComprar): Mudanca[] {
    const { origem } = estado(p, l);
    if (!origem) return [];
    const tirar: Mudanca = { tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem };
    if (origem !== ORIGEM_GERAL) return [tirar];
    const chave = chaveDoIngrediente(l.nome, l.unidade);
    const outros = producao.flatMap((q) => {
      if (q.produtoId === p.produtoId) return [];
      const linha = q.ingredientes.linhas.find((x) => chaveDoIngrediente(x.nome, x.unidade) === chave);
      return linha && estado(q, linha).origem === origem ? marcar(q, [linha]) : [];
    });
    return [tirar, ...outros];
  }

  function situacaoDoProduto(p: ProdutoComIngredientes): SituacaoDoProduto {
    const situacoes = p.ingredientes.linhas.map((l) => estado(p, l));
    return {
      situacoes,
      foraDaLista: p.ingredientes.linhas.filter((_, i) => situacoes[i].estado === 'Disponível'),
      emFalta: p.ingredientes.linhas.filter((_, i) => situacoes[i].estado === 'Falta' || situacoes[i].estado === 'Na lista de compras'),
    };
  }
  const produtoAberto = producao.find((p) => p.produtoId === aberto);

  return (
    <>
      {mudar.isError && <Alerta className="print:hidden">Não Foi Possível Salvar.</Alerta>}
      <p className="mb-3 text-[13px] text-muted-foreground">Entram na Produção os Pedidos com Pagamento Confirmado.</p>

      {!producao.length ? (
        <p className="cartao p-5 text-muted-foreground">Nenhum Pedido para Produzir.</p>
      ) : (
        <section className="cartao p-5" aria-labelledby="titulo-produtos">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="titulo-produtos" className="font-titulo text-lg font-semibold">
              Produtos
            </h2>
            <Button asChild variant="ghost" size="sm" className="print:hidden">
              <Link to="/adm/compras">
                <ShoppingCart aria-hidden />
                Ver Lista de Compras
              </Link>
            </Button>
          </div>

          <ul aria-label="Produtos" className="divide-y divide-border/60 border-y border-border/60 print:hidden">
            {producao.map((p) => {
              const marcados = situacaoDoProduto(p).emFalta.length;
              return (
                <li key={p.produtoId} aria-label={p.nome} className="print:break-inside-avoid">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setAberto(p.produtoId)}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{p.nome}</span>
                      <span className="numeros block text-[13px] text-muted-foreground">
                        {rotuloDasQuantidades(p)} · {p.pedidos === 1 ? '1 Pedido' : `${p.pedidos} Pedidos`}
                      </span>
                    </span>
                    {marcados > 0 && (
                      <span className="numeros inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                        <ShoppingCart className="h-3 w-3" aria-hidden />
                        {marcados} em Falta
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground print:hidden" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Na impressão, cada produto sai com os ingredientes dele (na tela, eles ficam na janela do produto). */}
          <div data-testid="producao-impressa" className="hidden print:block">
            {producao.map((p) => (
              <section key={p.produtoId} className="break-inside-avoid border-b border-border/60 py-3">
                <h3 className="font-semibold">{p.nome}</h3>
                <p className="numeros text-[13px] text-muted-foreground">
                  {rotuloDasQuantidades(p)} · {p.pedidos === 1 ? '1 Pedido' : `${p.pedidos} Pedidos`}
                </p>
                {p.ingredientes.semReceita.length > 0 && <p className="mt-1 text-[13px]">Sem Receita: Fica Fora da Lista de Compras.</p>}
                {p.pessoas > 0 && <p className="mt-1 text-[13px]">Pedidos Antigos por Pessoa Ficam Fora da Lista de Compras.</p>}
                {p.ingredientes.linhas.length > 0 && (
                  <table aria-label={`Ingredientes de ${p.nome}`} className={`${TABELA.tabela} mt-1`}>
                    <tbody>
                      {p.ingredientes.linhas.map((l) => (
                        <tr key={`${l.nome}|${l.unidade}`}>
                          <td className={`${TABELA.celula} pr-3`}>{l.nome}</td>
                          <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                          <td className={`${TABELA.celula} text-right`}>{emTitulo(estado(p, l).estado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            ))}
          </div>

          <div className="mt-3 text-right">
            <p className="text-sm text-muted-foreground">
              Custo Estimado Total: <span className="numeros font-semibold text-primary-forte">{formatarReais(custoTotal)}</span>
            </p>
          </div>
        </section>
      )}
      {produtoAberto && (
        <Dialog open onOpenChange={(aberta) => !aberta && setAberto(null)}>
          <DialogContent aria-describedby={undefined} className={ESTILO.janela}>
            <div className={ESTILO.conteudo}>
              <DialogHeader className="gap-1 pr-10 text-left">
                <p className="sobretitulo numeros">
                  {rotuloDasQuantidades(produtoAberto)} · {produtoAberto.pedidos === 1 ? '1 Pedido' : `${produtoAberto.pedidos} Pedidos`}
                </p>
                <DialogTitle className="text-2xl leading-tight">{produtoAberto.nome}</DialogTitle>
              </DialogHeader>
              {mudar.isError && <Alerta>Não Foi Possível Salvar.</Alerta>}
              <JanelaDeIngredientes
                p={produtoAberto}
                situacao={situacaoDoProduto(produtoAberto)}
                ocupado={mudar.isPending}
                aoMarcar={(linhas) => mudar.mutate(marcar(produtoAberto, linhas))}
                aoDesmarcar={(linhas) => mudar.mutate(linhas.flatMap((l) => desmarcar(produtoAberto, l)))}
              />
            </div>
            <DialogFooter className={ESTILO.rodape}>
              <span />
              <Button variant="outline" onClick={() => setAberto(null)}>
                Fechar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

const VISOES = [
  { id: 'produtos', nome: 'Total por Produto' },
  { id: 'pedidos', nome: 'Por Pedido' },
] as const;

/**
 * `/adm/producao`: duas visões da mesma produção. Total Por Produto (a de sempre): a demanda somada e os ingredientes,
 * com "Falta" indo para a Lista De Compras. Por Pedido (`?visao=pedidos`): a composição de cada pedido, com a escolha
 * das etapas que viram tarefas da cozinha. Os pedidos nunca se juntam numa tarefa; o total continua na outra visão.
 */
export function Producao() {
  const [busca, setBusca] = useSearchParams();
  const visao = busca.get('visao') === 'pedidos' ? 'pedidos' : 'produtos';
  return (
    <>
      <Cabecalho
        titulo="Ordem de Produção"
        acao={
          <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        }
      />
      <div className="mb-4 print:hidden">
        <Visoes rotulo="Visão da Produção" opcoes={VISOES} valor={visao} aoMudar={(v) => setBusca(v === 'pedidos' ? { visao: 'pedidos' } : {}, { replace: true })} />
      </div>
      {visao === 'pedidos' ? <ProducaoPorPedido /> : <TotalPorProduto />}
    </>
  );
}
