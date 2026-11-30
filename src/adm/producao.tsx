import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChefHat, ChevronRight, ListChecks, ListX, Printer, ShoppingBasket, ShoppingCart, UserRound } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { invalidarCompras, useFaltasDaProducao, useListaDeCompras, usePrecos, useProdutos, useReceitas } from '@/dados/consultas';
import { useComandas } from '@/dados/consultas-cozinha';
import { useRepositorios } from '@/dados/contexto';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/dados/repositorios-cozinha';
import type { EtapaDaComanda } from '@/dominio/comandas';
import { formatarDataCurta, NOME_DO_TIPO } from '@/dominio/agenda';
import { chaveDoIngrediente, estadoDoIngrediente, origemDoPedido, origemDoProduto, situacaoPorItem, type EstadoDoIngrediente, type FaltasDaProducao, type ItemDaLista } from '@/dominio/compras';
import { normalizarNome, porUnidade } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/dominio/pedidos';
import { rotuloDoPeso } from '@/dominio/produtos';
import {
  entraNaProducao,
  ingredientesDoPedido,
  itensDaProducao,
  produtosDoPedido,
  type IngredienteParaComprar,
  type ItemDaProducao,
  type ListaDeCompras,
  type ProdutoDaProducao,
  type ProdutoDoPedido,
} from '@/dominio/producao';
import { pesosDoPedidoNaComanda } from '@/dominio/comandas';
import { AREAS } from '@/dominio/permissoes';
import { emFrase, rotuloDoValor } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { ESTILO } from './janela-do-produto';
import { quantidadeDaEtapa } from './tarefas-comum';

/** As células das tabelas simples do ADM (Produção, Lista de compras e Relatório). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: 'sobretitulo border-b border-border/80 pb-2 text-left font-semibold',
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'numeros whitespace-nowrap text-right',
  rodape: 'pt-3 font-semibold',
};

/** "2 unidades · 20 pessoas" (o que houver). */
export function rotuloDasQuantidades(l: Pick<ProdutoDaProducao, 'unidades' | 'pessoas'> & { gramas?: number }): string {
  const partes = [];
  if (l.unidades) partes.push(rotuloDaQuantidade({ modo: 'unidades', quantidade: l.unidades }));
  // o que foi vendido por peso (relatório): o total em kg, não em unidades de produção
  if (l.gramas) partes.push(rotuloDoPeso(l.gramas));
  if (l.pessoas) partes.push(rotuloDaQuantidade({ modo: 'pessoas', quantidade: l.pessoas }));
  return emFrase(partes.join(' · '));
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
      {emFrase(estado)}
    </span>
  );
}

/** "Retirada · Qui, 24/12 · 10:00" (o que houver). */
const quandoSai = (p: Pedido) => emFrase([p.entrega?.tipo && NOME_DO_TIPO[p.entrega.tipo], p.entrega?.data && formatarDataCurta(p.entrega.data), p.entrega?.horario].filter(Boolean).join(' · '));

/** Como o pedido está na cozinha: a comanda chega sozinha; aqui só se acompanha. */
function naCozinha(c: ComandaDaCozinha | undefined): string {
  if (!c) return 'Na cozinha';
  if (c.pronta) return 'Pronto na cozinha';
  const etapas = c.itens.flatMap((i) => i.etapas).filter((e) => e.situacao !== 'Não Precisa');
  const prontas = etapas.filter((e) => e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque').length;
  if (!c.itens.some((i) => i.situacao !== 'A Fazer')) return 'Na cozinha: a fazer';
  return `Na cozinha: ${prontas} de ${etapas.length} ${etapas.length === 1 ? 'etapa pronta' : 'etapas prontas'}`;
}

/** Pôr na lista (com a origem do pedido) ou tirar a origem do pedido da lista, na ordem. */
type Mudanca =
  | { tipo: 'marcar'; ingrediente: Pick<IngredienteParaComprar, 'nome' | 'unidade' | 'quantidade'>; origem: string }
  | { tipo: 'desmarcar'; nome: string; unidade: string; origem: string };

/**
 * `/adm/producao` (Produção › Ordem de Produção), por pedido (pedido da dona de 14/10/2026) ou, desde 16/10/2026, por item
 * (`?visao=item`, ver `ProducaoPorItem`): os pedidos
 * com pagamento confirmado, fora da lixeira e ainda não entregues. Cada pedido vai INTEIRO para a cozinha, sozinho, como
 * uma comanda: aqui ninguém divide o pedido em etapas (é a cozinha que decide o que fazer). Abrir o pedido mostra os
 * ingredientes que ele pede, pelas receitas: marcar "Falta" põe o ingrediente na Lista de Compras na hora, com a origem
 * do pedido (o mesmo ingrediente de dois pedidos soma num item só, com as duas origens).
 */
export function Producao() {
  const repos = useRepositorios();
  const pedidos = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const compras = useListaDeCompras();
  const faltas = useFaltasDaProducao();
  const comandas = useComandas();
  const [aberto, setAberto] = useState<string | null>(null);
  // "Por Pedido" (padrão) ou "Por Item" (16/10/2026), lembrado no endereço (?visao=item)
  const [busca, setBusca] = useSearchParams();
  const porItem = busca.get('visao') === 'item';
  const mudarVisao = (item: boolean) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (item) nova.set('visao', 'item');
        else nova.delete('visao');
        return nova;
      },
      { replace: true },
    );

  const consultas = [pedidos, produtos, receitas, precos, compras, faltas];
  const cabecalho = (
    <>
      <Cabecalho
        titulo="Ordem de produção"
        acao={
          <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        }
      />
      <div role="group" aria-label="Ver a produção" className="mb-4 flex flex-wrap gap-1.5 print:hidden">
        {[
          { item: false, nome: 'Por pedido' },
          { item: true, nome: 'Por item' },
        ].map((v) => (
          <button
            key={v.nome}
            type="button"
            aria-pressed={porItem === v.item}
            onClick={() => mudarVisao(v.item)}
            className={cn(
              'flex h-9 items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              porItem === v.item ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50',
            )}
          >
            {v.nome}
          </button>
        ))}
      </div>
    </>
  );
  if (consultas.some((c) => c.isLoading))
    return (
      <>
        {cabecalho}
        <Carregando />
      </>
    );
  if (consultas.some((c) => c.isError))
    return (
      <>
        {cabecalho}
        <Alerta className="mt-2">Não foi possível carregar a produção.</Alerta>
      </>
    );

  const emProducao = (pedidos.data ?? [])
    .filter(entraNaProducao)
    .sort((a, b) => (a.entrega?.data ?? '9999').localeCompare(b.entrega?.data ?? '9999') || a.numero - b.numero);
  const ingredientes = (p: Pedido) => ingredientesDoPedido(p, produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const porProduto = (p: Pedido) => produtosDoPedido(p, produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const estado = (p: Pedido, l: IngredienteParaComprar) => estadoDoIngrediente(chaveDoIngrediente(l.nome, l.unidade), origemDoPedido(p.id), faltas.data ?? {}, compras.data ?? []);
  const comandaDe = (p: Pedido) => comandas.data?.find((c) => c.pedidoId === p.id);
  const pedidoAberto = emProducao.find((p) => p.id === aberto);

  return (
    <>
      {cabecalho}
      <p className="mb-3 text-[13px] text-muted-foreground print:hidden">Entram na produção os pedidos com pagamento confirmado. Cada pedido vai inteiro para a cozinha.</p>
      {!emProducao.length ? (
        <p className="cartao p-5 text-muted-foreground">Nenhum pedido para produzir.</p>
      ) : porItem ? (
        <ProducaoPorItem itens={itensDaProducao(emProducao, produtos.data ?? [], receitas.data ?? [], precos.data ?? {})} faltas={faltas.data ?? {}} compras={compras.data ?? []} />
      ) : (
        <>
          <ul aria-label="Pedidos em produção" className="grid gap-3 print:hidden">
            {emProducao.map((p) => {
              const lista = ingredientes(p);
              const emFalta = lista.linhas.filter((l) => ['Falta', 'Na lista de compras'].includes(estado(p, l))).length;
              return (
                <li key={p.id} aria-label={`Pedido ${numeroDoPedido(p.numero)}`} className="cartao">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Abrir o pedido ${numeroDoPedido(p.numero)}`}
                    onClick={() => setAberto(p.id)}
                    className="flex w-full items-center gap-3 rounded-lg p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="numeros font-semibold">
                        Pedido {numeroDoPedido(p.numero)}
                        {quandoSai(p) && <span className="font-normal text-muted-foreground"> · {quandoSai(p)}</span>}
                      </span>
                      {p.itens.map((i, n) => (
                        <span key={n} className="numeros block break-words text-[13px] text-muted-foreground">
                          {emFrase(rotuloDaQuantidade(i))} · {emFrase(i.nome)}
                        </span>
                      ))}
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <ChefHat className="h-3.5 w-3.5" aria-hidden />
                          {naCozinha(comandaDe(p))}
                        </span>
                        {emFalta > 0 && (
                          <span className="numeros inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] text-accent-foreground">
                            <ShoppingCart className="h-3 w-3" aria-hidden />
                            {emFalta} em falta
                          </span>
                        )}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Na impressão, cada pedido sai com os ingredientes de cada produto, um bloco por produto (na tela, eles ficam na janela do pedido). */}
          <div data-testid="producao-impressa" className="hidden print:block">
            {emProducao.map((p) => (
              <section key={p.id} className="break-inside-avoid border-b border-border/60 py-3">
                <h3 className="numeros font-semibold">
                  Pedido {numeroDoPedido(p.numero)}
                  {quandoSai(p) && ` · ${quandoSai(p)}`}
                </h3>
                {porProduto(p).map((b) => (
                  <div key={b.produtoId} className="mt-2">
                    <h4 className="numeros text-sm font-semibold">
                      Produto: {emFrase(b.nome)} · {rotuloDoBloco(b)}
                    </h4>
                    {b.ingredientes.linhas.length > 0 && (
                      <table aria-label={`Ingredientes do pedido ${numeroDoPedido(p.numero)}: ${b.nome}`} className={`${TABELA.tabela} mt-1`}>
                        <tbody>
                          {b.ingredientes.linhas.map((l) => (
                            <tr key={`${l.nome}|${l.unidade}`}>
                              <td className={`${TABELA.celula} pr-3`}>{emFrase(l.nome)}</td>
                              <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                              <td className={`${TABELA.celula} text-right`}>{emFrase(estado(p, l))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
      {pedidoAberto && (
        <JanelaDoPedido
          pedido={pedidoAberto}
          lista={ingredientes(pedidoAberto)}
          blocos={porProduto(pedidoAberto)}
          estado={(l) => estado(pedidoAberto, l)}
          comanda={comandaDe(pedidoAberto)}
          aoFechar={() => setAberto(null)}
        />
      )}
    </>
  );
}

/** "2 Unidades" (e as pessoas dos pedidos antigos, se houver). */
const rotuloDoBloco = (b: Pick<ProdutoDoPedido, 'unidades' | 'pessoas'>) => rotuloDasQuantidades(b);

/** Põe na lista ou tira da lista, na ordem (o mesmo caminho nas duas visões). */
function useMudarLista() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (mudancas: Mudanca[]) => {
      for (const m of mudancas) {
        if (m.tipo === 'marcar') await repos.compras.adicionar(m.ingrediente, m.origem);
        else await repos.compras.removerOrigem(normalizarNome(m.nome), m.origem, m.unidade);
      }
    },
    onSettled: () => invalidarCompras(consultas),
  });
}

/**
 * A Ordem de Produção "Por Item" (pedido da dona de 16/10/2026): um bloco por PRODUTO com as unidades somadas dos
 * pedidos confirmados, quais pedidos pedem e os ingredientes do total. "Falta" põe na Lista de Compras com a origem do
 * produto, só com o que os pedidos ainda não mandaram (`situacaoPorItem`); o que já foi pelos pedidos aparece marcado e
 * se desfaz em "Por Pedido".
 */
function ProducaoPorItem({ itens, faltas, compras }: { itens: ItemDaProducao[]; faltas: FaltasDaProducao; compras: readonly ItemDaLista[] }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  // A caixa clicada já aparece no estado novo e só ela espera a gravação e a lista relida; as outras continuam livres
  // (antes, todas apagavam e a clicada voltava atrás até a resposta: a "piscada" que a dona viu em 16/10/2026).
  const [esperando, setEsperando] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [erro, setErro] = useState(false);
  const mudar = async (chave: string, marcada: boolean, m: Mudanca) => {
    setErro(false);
    setEsperando((atual) => new Map(atual).set(chave, marcada));
    try {
      if (m.tipo === 'marcar') await repos.compras.adicionar(m.ingrediente, m.origem);
      else await repos.compras.removerOrigem(normalizarNome(m.nome), m.origem, m.unidade);
    } catch {
      setErro(true);
    }
    await invalidarCompras(consultas);
    setEsperando((atual) => {
      const nova = new Map(atual);
      nova.delete(chave);
      return nova;
    });
  };
  return (
    <>
      {erro && <Alerta>Não foi possível salvar.</Alerta>}
      <ul aria-label="Produtos em produção" className="grid gap-3">
        {itens.map((item) => (
          <BlocoDoItem key={item.produtoId} item={item} faltas={faltas} compras={compras} esperando={esperando} aoMudar={mudar} />
        ))}
      </ul>
    </>
  );
}

/** "Pedidos: #0001 (1), #0002 (2)": cada pedido com as unidades (ou as pessoas, nos pedidos antigos). */
function rotuloDosPedidos(item: ItemDaProducao): string {
  const lista = item.pedidos.map((p) => `${numeroDoPedido(p.numero)} (${p.unidades > 0 ? numeroBR(p.unidades, 0) : emFrase(rotuloDaQuantidade({ modo: 'pessoas', quantidade: p.pessoas }))})`);
  return `${lista.length === 1 ? 'Pedido' : 'Pedidos'}: ${lista.join(', ')}`;
}

/** O bloco de UM produto na visão "Por Item": o total, os pedidos e os ingredientes do total, com a Falta. */
function BlocoDoItem({
  item,
  faltas,
  compras,
  esperando,
  aoMudar,
}: {
  item: ItemDaProducao;
  faltas: FaltasDaProducao;
  compras: readonly ItemDaLista[];
  /** As caixas que estão gravando (chave → como ficam), mostradas já no estado novo. */
  esperando: ReadonlyMap<string, boolean>;
  aoMudar(chave: string, marcada: boolean, m: Mudanca): void;
}) {
  const origem = origemDoProduto(item.produtoId);
  const linhas = item.ingredientes.linhas;
  return (
    <li aria-label={item.nome} className={cn(ESTILO.bloco, 'break-inside-avoid')}>
      <h3 className={cn(ESTILO.tituloDoBloco, 'mb-1 flex-wrap')}>
        <span className={ESTILO.icone}>
          <ShoppingBasket aria-hidden />
        </span>
        <span className="numeros min-w-0 break-words">
          {emFrase(item.nome)} · {rotuloDoBloco(item)}
          {item.unidades > 0 && pesosDoPedidoNaComanda(item)}
        </span>
      </h3>
      <p className="numeros mb-3 break-words text-[13px] text-muted-foreground">{rotuloDosPedidos(item)}</p>
      {item.ingredientes.semReceita.length > 0 && <Alerta tipo="aviso">Sem receita: fica fora da lista de compras.</Alerta>}
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {item.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da lista de compras.</p>}

      <p className="sobretitulo mb-1">Ingredientes e materiais</p>
      {linhas.length > 0 ? (
        <table aria-label={`Ingredientes e materiais: ${item.nome}`} className={TABELA.tabela}>
          <thead className="sr-only">
            <tr>
              <th>Falta</th>
              <th>Ingrediente</th>
              <th>Quantidade</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const s = situacaoPorItem(chaveDoIngrediente(l.nome, l.unidade), item.produtoId, item.pedidos, l.quantidade, faltas, compras);
              const travada = s.estado === 'Comprado' || s.origem === 'pedidos' || (s.origem === null && !(s.aEnviar > 0));
              const chave = `${item.produtoId}|${chaveDoIngrediente(l.nome, l.unidade)}`;
              const gravando = esperando.get(chave);
              const alternar = () => {
                if (gravando !== undefined) return;
                if (s.origem === 'produto') aoMudar(chave, false, { tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem });
                else if (s.origem === null && s.aEnviar > 0) aoMudar(chave, true, { tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: s.aEnviar }, origem });
              };
              return (
                <tr key={`${l.nome}|${l.unidade}`}>
                  <td className={`${TABELA.celula} w-9 align-middle`}>
                    <CaixaDeSelecao
                      aria-label={`Falta: ${l.nome}`}
                      checked={gravando ?? s.estado !== 'Disponível'}
                      aria-busy={gravando !== undefined || undefined}
                      disabled={travada && gravando === undefined}
                      title={s.estado === 'Comprado' ? 'Comprado: desfaça na lista de compras' : s.origem === 'pedidos' ? 'Já está na lista pelos pedidos: desfaça na visão por pedido' : undefined}
                      onChange={alternar}
                    />
                  </td>
                  <td className={`${TABELA.celula} pr-3`}>
                    <span className="block">{emFrase(l.nome)}</span>
                    <SeloDoIngrediente estado={s.estado} />
                  </td>
                  <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum ingrediente.</p>
      )}
    </li>
  );
}

/**
 * O pedido aberto: os produtos, como ele está na cozinha e, para CADA produto, um bloco próprio ("Produto: Cuscuz"):
 * os ingredientes e materiais só dele, com as quantidades só dele, e as etapas de produção com o responsável de cada
 * uma (pedido da dona de 15/10/2026: nada misturado entre produtos). Cada ingrediente fica Disponível ou, marcado como
 * Falta, na Lista de Compras com a origem deste pedido; o mesmo ingrediente em dois produtos é UMA linha na lista (a
 * soma do pedido), então marcar num bloco marca nos dois e nada é contado duas vezes. Comprado na lista, fica "Comprado".
 */
function JanelaDoPedido({
  pedido: p,
  lista,
  blocos,
  estado,
  comanda,
  aoFechar,
}: {
  pedido: Pedido;
  /** A soma do pedido (o que vai para a Lista de Compras). */
  lista: ListaDeCompras;
  /** Os produtos do pedido, cada um com os ingredientes só dele. */
  blocos: ProdutoDoPedido[];
  estado(l: IngredienteParaComprar): EstadoDoIngrediente;
  comanda: ComandaDaCozinha | undefined;
  aoFechar(): void;
}) {
  const origem = origemDoPedido(p.id);
  const mudar = useMudarLista();
  const marcar = (linhas: IngredienteParaComprar[]) => mudar.mutate(linhas.map((l) => ({ tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: l.quantidade }, origem })));
  const desmarcar = (linhas: IngredienteParaComprar[]) => mudar.mutate(linhas.map((l) => ({ tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem })));
  const situacoes = lista.linhas.map(estado);
  const foraDaLista = lista.linhas.filter((_, i) => situacoes[i] === 'Disponível');
  const emFalta = lista.linhas.filter((_, i) => situacoes[i] === 'Falta' || situacoes[i] === 'Na lista de compras');
  /** A linha do pedido (a soma) de um ingrediente de um produto: é ela que entra na Lista de Compras. */
  const doPedido = (l: IngredienteParaComprar) => lista.linhas.find((x) => chaveDoIngrediente(x.nome, x.unidade) === chaveDoIngrediente(l.nome, l.unidade)) ?? l;
  const alternar = (l: IngredienteParaComprar) => {
    const soma = doPedido(l);
    if (estado(soma) === 'Disponível') marcar([soma]);
    else desmarcar([soma]);
  };

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={ESTILO.janela}>
        <div className={ESTILO.conteudo}>
          <DialogHeader className="gap-1 pr-10 text-left">
            {quandoSai(p) && <p className="sobretitulo numeros">{quandoSai(p)}</p>}
            <DialogTitle className="numeros text-2xl leading-tight">Pedido {numeroDoPedido(p.numero)}</DialogTitle>
          </DialogHeader>
          {p.observacoes && (
            <p className="rounded-md border border-border bg-muted/70 px-3 py-2 text-sm">
              <span className="sobretitulo block">Observação</span>
              <span className="block whitespace-pre-line break-words">{p.observacoes}</span>
            </p>
          )}
          <section aria-label="Produtos do pedido" className={ESTILO.bloco}>
            <ul className="grid gap-1 text-sm">
              {p.itens.map((i, n) => (
                <li key={n} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 break-words font-semibold">{emFrase(i.nome)}</span>
                  <span className="numeros shrink-0">{emFrase(rotuloDaQuantidade(i))}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ChefHat className="h-4 w-4" aria-hidden />
                {naCozinha(comanda)}
              </span>
              <Button asChild variant="ghost" size="sm">
                <Link to={`${AREAS.cozinha}?pedido=${p.id}`}>Ver a comanda</Link>
              </Button>
            </p>
          </section>

          {mudar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          {blocos.map((b) => (
            <BlocoDoProduto
              key={b.produtoId}
              bloco={b}
              etapas={comanda?.itens.find((i) => i.produtoId === b.produtoId)?.etapas ?? []}
              estado={(l) => estado(doPedido(l))}
              ocupado={mudar.isPending}
              aoAlternar={alternar}
            />
          ))}

          {lista.linhas.length > 0 && (
            <section aria-label="Faltas do pedido" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
              <div className="-ml-3 flex flex-wrap gap-x-2">
                {foraDaLista.length > 0 && (
                  <Button variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => marcar(foraDaLista)}>
                    <ListChecks aria-hidden />
                    Marcar todos como faltando
                  </Button>
                )}
                {emFalta.length > 0 && (
                  <Button variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => desmarcar(emFalta)}>
                    <ListX aria-hidden />
                    Desmarcar todos
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Custo estimado do pedido: <span className="numeros font-semibold text-primary-forte">{formatarReais(lista.total)}</span>
              </p>
            </section>
          )}
        </div>
        <DialogFooter className={ESTILO.rodape}>
          <Button asChild variant="ghost">
            <Link to={AREAS.compras}>
              <ShoppingCart aria-hidden />
              Ver lista de compras
            </Link>
          </Button>
          <Button variant="outline" onClick={aoFechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * O bloco de UM produto do pedido: os ingredientes e materiais com as quantidades só dele, e as etapas de produção (a
 * situação e o responsável de cada uma, escolhido na comanda da cozinha).
 */
function BlocoDoProduto({
  bloco: b,
  etapas,
  estado,
  ocupado,
  aoAlternar,
}: {
  bloco: ProdutoDoPedido;
  etapas: EtapaDaComanda<TarefaNoQuadro>[];
  estado(l: IngredienteParaComprar): EstadoDoIngrediente;
  ocupado: boolean;
  aoAlternar(l: IngredienteParaComprar): void;
}) {
  const id = useId();
  const linhas = b.ingredientes.linhas;
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={cn(ESTILO.tituloDoBloco, 'flex-wrap')}>
        <span className={ESTILO.icone}>
          <ShoppingBasket aria-hidden />
        </span>
        <span className="min-w-0 break-words">Produto: {emFrase(b.nome)}</span>
        <span className="numeros ml-auto font-sans text-sm font-semibold text-muted-foreground">{rotuloDoBloco(b)}</span>
      </h3>
      {b.ingredientes.semReceita.length > 0 && <Alerta tipo="aviso">Sem receita: fica fora da lista de compras.</Alerta>}
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {b.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da lista de compras.</p>}

      <p className="sobretitulo mb-1">Ingredientes e materiais</p>
      {linhas.length > 0 ? (
        <table aria-label={`Ingredientes e materiais: ${b.nome}`} className={TABELA.tabela}>
          <thead className="sr-only">
            <tr>
              <th>Falta</th>
              <th>Ingrediente</th>
              <th>Quantidade</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const e = estado(l);
              const marcada = e !== 'Disponível';
              return (
                <tr key={`${l.nome}|${l.unidade}`}>
                  <td className={`${TABELA.celula} w-9 align-middle`}>
                    <CaixaDeSelecao
                      aria-label={`Falta: ${l.nome}`}
                      checked={marcada}
                      disabled={ocupado || e === 'Comprado'}
                      title={e === 'Comprado' ? 'Comprado: desfaça na lista de compras' : undefined}
                      onChange={() => aoAlternar(l)}
                    />
                  </td>
                  <td className={`${TABELA.celula} pr-3`}>
                    <span className="block">{emFrase(l.nome)}</span>
                    <SeloDoIngrediente estado={e} />
                  </td>
                  <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum ingrediente.</p>
      )}

      {etapas.length > 0 && (
        <>
          <p className="sobretitulo mb-1 mt-4">Etapas de produção</p>
          <ol aria-label={`Etapas de produção: ${b.nome}`} className="grid gap-1.5">
            {etapas.map((e, n) => (
              <li key={e.bloco} aria-label={e.nome} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md bg-muted/60 px-3 py-2 text-sm">
                <span className="min-w-0 break-words">
                  <span className="numeros mr-1.5 text-muted-foreground">{n + 1}.</span>
                  <span className="font-semibold">{emFrase(e.nome)}</span>
                  {e.situacao !== 'Não Precisa' && <span className="numeros text-muted-foreground"> · {quantidadeDaEtapa(e.quantidade, e.unidade)}</span>}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                  <span className="font-semibold">{rotuloDoValor(e.situacao)}</span>
                  {e.situacao !== 'Não Precisa' && e.situacao !== 'Pronto no Estoque' && (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      {e.responsavel ? `Responsável: ${e.responsavel.nome}` : 'Sem responsável'}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
