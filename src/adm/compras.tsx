import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Eraser, PackagePlus, Pencil, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras, useListaDeCompras, useProdutos, useReceitas } from '@/dados/consultas';
import { invalidarEstoque, useInsumos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import {
  consolidarCompras,
  esperaEntrada,
  eventoDaOrigem,
  itemComprado,
  itemPendente,
  parteADefinir,
  pedidoDaOrigem,
  produtoDaOrigem,
  quantidadesDoItem,
  receitaDaOrigem,
  tipoDaOrigem,
  type CompraConsolidada,
  type ItemDaLista,
  type ParteDaCompra,
  type TipoDaOrigem,
} from '@/dominio/compras';
import { numeroBR } from '@/dominio/dinheiro';
import { numeroDoPedido } from '@/dominio/pedidos';
import { insumoPeloNome, type MotivoDoAlerta } from '@/dominio/insumos';
import { cn } from '@/lib/utils';
import { AbasDaProducao } from './abas-da-producao';
import { JanelaDeEntrada, JanelaDeItemManual, JanelaDeQuantidade, mensagemDoErro, partePendente } from './compras-janelas';
import { quantidadeDoIngrediente, TABELA } from './producao';

/** As origens como a tela as mostra: a de um pedido, a de um produto e a geral antiga são da Produção. */
type Grupo = 'estoque' | 'manual' | 'receita' | 'evento' | 'producao';
const GRUPOS: Grupo[] = ['estoque', 'manual', 'receita', 'evento', 'producao'];
const ROTULO_DO_GRUPO: Record<Grupo, string> = { estoque: 'Alerta Automático', manual: 'Manual', receita: 'Receita', evento: 'Evento', producao: 'Produção' };
const ROTULO_DO_MOTIVO: Record<MotivoDoAlerta, string> = { zerado: 'Estoque Zerado', minimo: 'Estoque Mínimo' };
const grupoDoTipo = (tipo: TipoDaOrigem): Grupo => (tipo === 'pedido' || tipo === 'produto' || tipo === 'geral' ? 'producao' : tipo);
const grupoDaParte = (p: ParteDaCompra) => grupoDoTipo(tipoDaOrigem(p.origem));
const parteComprada = (p: ParteDaCompra) => p.comprada !== undefined;

type Situacao = 'todos' | 'pendentes' | 'comprados';
type Nomes = { pedido(id: string): string | undefined; produto(id: string): string | undefined; receita(id: string): string | undefined; evento(id: string): string | undefined };

/** O pedido, o produto ou a receita de uma origem; alerta, manual e a marca antiga geral não têm nome. */
function nomeDaOrigem(p: ParteDaCompra, nomes: Nomes): string | undefined {
  const pedido = pedidoDaOrigem(p.origem);
  if (pedido) return nomes.pedido(pedido);
  const produto = produtoDaOrigem(p.origem);
  if (produto) return nomes.produto(produto);
  const evento = eventoDaOrigem(p.origem);
  if (evento) return nomes.evento(evento);
  const receita = receitaDaOrigem(p.origem);
  return receita ? nomes.receita(receita) : undefined;
}

/** Por que o item está na lista: uma linha por tipo de origem, com os produtos/receitas (ou o motivo do alerta). */
function Origens({ partes, nomes }: { partes: ParteDaCompra[]; nomes: Nomes }) {
  const linhas = GRUPOS.flatMap((grupo) => {
    const doGrupo = partes.filter((p) => grupoDaParte(p) === grupo);
    if (!doGrupo.length) return [];
    const detalhes = grupo === 'estoque' ? doGrupo.flatMap((p) => (p.motivo ? [ROTULO_DO_MOTIVO[p.motivo]] : [])) : doGrupo.flatMap((p) => nomeDaOrigem(p, nomes) ?? []);
    return [{ grupo, detalhe: [...new Set(detalhes)].join(', ') }];
  });
  return linhas.map((l) => (
    <span key={l.grupo} className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
      <span className="mr-1.5 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{ROTULO_DO_GRUPO[l.grupo]}</span>
      {l.detalhe && <span>{l.detalhe}</span>}
    </span>
  ));
}

/**
 * A quantidade do item, somada: por unidade, como sempre; quando as origens pedem em unidades diferentes da mesma
 * medida (g e kg), uma soma só, na unidade do insumo do cadastro.
 */
function Quantidades({ item, qual, consolidada }: { item: ItemDaLista; qual: 'pendente' | 'comprada'; consolidada: CompraConsolidada | undefined }) {
  const porUnidade = quantidadesDoItem(item, qual);
  const soma = consolidada?.[qual];
  if (porUnidade.length > 1 && consolidada?.unidade && soma !== null && soma !== undefined)
    return <span className="block">{`${numeroBR(soma, 3)} ${consolidada.unidade}`}</span>;
  return porUnidade.map((q) => (
    <span key={q.unidade} className="block">
      {quantidadeDoIngrediente(q.quantidade, q.unidade)}
    </span>
  ));
}

const LINHA = 'grid grid-cols-[minmax(0,1fr)_auto] sm:table-row print:table-row print:break-inside-avoid';
const ACOES = 'col-span-2 flex flex-wrap justify-end gap-x-1 whitespace-nowrap border-b border-border/50 pb-2 sm:table-cell sm:py-2.5 sm:pl-2 sm:text-right sm:align-middle print:hidden';
/** No celular a linha de ações vem embaixo: a borda fica nela, não nas células de cima. */
const SEM_BORDA_NO_CELULAR = 'max-sm:border-b-0 max-sm:pb-1 print:border-b print:pb-2.5';

/**
 * `/adm/compras`: o que falta comprar, cada item uma vez, somado, com o motivo: alerta automático do estoque (saldo
 * zerado ou no mínimo), item acrescentado à mão, falta de uma receita ou falta marcada na Produção. "Marcar Como
 * Comprado" tira o item da lista e o guarda em "Comprados" (com "Desfazer", que devolve tudo como estava, e "Apagar dos
 * Concluídos"; "Limpar Comprados" apaga todos depois de perguntar); de lá, "Registrar Entrada No Estoque" lança a
 * compra no estoque do insumo, uma vez só. Ao abrir, a verificação do estoque roda de novo.
 */
export function ListaDeCompras() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useListaDeCompras();
  const produtos = useProdutos();
  const receitas = useReceitas();
  const insumos = useInsumos();
  const pedidos = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const planos = useQuery({ queryKey: ['planos-de-evento'], queryFn: () => repos.planosDeEvento.listar() });
  const [verComprados, setVerComprados] = useState(false);
  const [situacao, setSituacao] = useState<Situacao>('todos');
  const [origem, setOrigem] = useState<Grupo | ''>('');
  const [janela, setJanela] = useState<{ qual: 'manual' } | { qual: 'quantidade' | 'entrada'; chave: string } | null>(null);
  const [erroDaEntrada, setErroDaEntrada] = useState<{ chave: string; mensagem: string } | null>(null);
  const [falhaNaVerificacao, setFalhaNaVerificacao] = useState(false);
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false);

  // ao abrir a página: o alerta automático do estoque é refeito (não duplica nada). A primeira leitura da lista, que
  // pode ter saído antes da verificação, é descartada e refeita.
  useEffect(() => {
    let ativo = true;
    repos.compras
      .verificarEstoque()
      .then(async () => {
        await consultas.cancelQueries({ queryKey: ['lista-de-compras'] });
        await invalidarCompras(consultas);
      })
      .catch(() => ativo && setFalhaNaVerificacao(true));
    return () => {
      ativo = false;
    };
  }, [repos, consultas]);

  const mudar = useMutation({
    mutationFn: ({ acao, chave }: { acao: 'remover' | 'comprar' | 'desfazer' | 'apagar' | 'limpar'; chave: string }) => {
      if (acao === 'remover') return repos.compras.remover(chave);
      if (acao === 'comprar') return repos.compras.comprar(chave);
      if (acao === 'desfazer') return repos.compras.desfazerCompra(chave);
      if (acao === 'apagar') return repos.compras.apagarComprado(chave);
      return repos.compras.limparComprados();
    },
    // o que acabou de ser comprado aparece logo em "Comprados", já aberto
    onSuccess: (_r, { acao }) => {
      if (acao === 'comprar') setVerComprados(true);
      if (acao === 'limpar') setConfirmarLimpeza(false);
    },
    onSettled: () => invalidarCompras(consultas),
  });
  /** Sem insumo no cadastro não há onde lançar a entrada: quem responde é a regra, com a mensagem dela. */
  const entradaSemInsumo = useMutation({
    mutationFn: (item: ItemDaLista) => repos.compras.registrarEntrada(item.chave),
    onMutate: () => setErroDaEntrada(null),
    onError: (erro, item) => setErroDaEntrada({ chave: item.chave, mensagem: mensagemDoErro(erro, [item.nome]) }),
    onSettled: () => Promise.all([invalidarCompras(consultas), invalidarEstoque(consultas)]),
  });

  if (lista.isError) return <Alerta className="mt-8">Não Foi Possível Carregar a Lista de Compras.</Alerta>;
  if (lista.isPending) return <Carregando />;

  const nomes: Nomes = {
    pedido: (id) => {
      const p = pedidos.data?.find((x) => x.id === id);
      return p ? `Pedido ${numeroDoPedido(p.numero)}` : undefined;
    },
    produto: (id) => produtos.data?.find((p) => p.id === id)?.nome,
    receita: (id) => receitas.data?.find((r) => r.id === id)?.titulo,
    evento: (id) => planos.data?.find((p) => p.id === id)?.nome,
  };
  const cadastro = insumos.data ?? [];
  const consolidadas = new Map(consolidarCompras(lista.data ?? [], cadastro).map((c) => [c.chave, c]));
  const daOrigem = (partes: ParteDaCompra[]) => origem === '' || partes.some((p) => grupoDaParte(p) === origem);
  const todos = [...(lista.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const pendentes = todos.filter(itemPendente);
  const itens = pendentes.filter((i) => daOrigem(i.partes.filter(partePendente)));
  const comprados = todos.filter(itemComprado).filter((i) => daOrigem(i.partes.filter(parteComprada)));
  const compradosAbertos = verComprados || situacao === 'comprados';
  const ocupado = mudar.isPending || entradaSemInsumo.isPending;
  const itemDaJanela = janela && janela.qual !== 'manual' ? todos.find((i) => i.chave === janela.chave) : undefined;
  const insumoDaJanela = itemDaJanela ? insumoPeloNome(cadastro, itemDaJanela.nome) : undefined;

  function rotuloDaParte(p: ParteDaCompra): string {
    const detalhe = p.motivo ? ROTULO_DO_MOTIVO[p.motivo] : nomeDaOrigem(p, nomes);
    return detalhe ? `${ROTULO_DO_GRUPO[grupoDaParte(p)]}: ${detalhe}` : ROTULO_DO_GRUPO[grupoDaParte(p)];
  }

  function registrarEntrada(item: ItemDaLista) {
    setErroDaEntrada(null);
    if (insumoPeloNome(cadastro, item.nome)) setJanela({ qual: 'entrada', chave: item.chave });
    else entradaSemInsumo.mutate(item);
  }

  return (
    <>
      <AbasDaProducao />
      <Cabecalho
        titulo="Lista de Compras"
        acao={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button onClick={() => setJanela({ qual: 'manual' })}>
              <Plus aria-hidden />
              Adicionar Item
            </Button>
            <Button variant="ghost" onClick={() => window.print()}>
              <Printer aria-hidden />
              Imprimir
            </Button>
          </div>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md print:hidden">
        <Seletor aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao)}>
          <option value="todos">Pendentes e Comprados</option>
          <option value="pendentes">Pendentes</option>
          <option value="comprados">Comprados</option>
        </Seletor>
        <Seletor aria-label="Origem" value={origem} onChange={(e) => setOrigem(e.target.value as Grupo | '')}>
          <option value="">Todas as Origens</option>
          {GRUPOS.map((g) => (
            <option key={g} value={g}>
              {ROTULO_DO_GRUPO[g]}
            </option>
          ))}
        </Seletor>
      </div>
      {mudar.isError && <Alerta>Não Foi Possível Salvar.</Alerta>}
      {falhaNaVerificacao && <Alerta>Não Foi Possível Verificar o Estoque.</Alerta>}

      {situacao !== 'comprados' &&
        (!itens.length ? (
          <div className="cartao p-5 text-muted-foreground">
            {pendentes.length > 0 ? (
              <p>Nenhum Item com Esta Origem.</p>
            ) : (
              <>
                <p>Nenhum Ingrediente na Lista.</p>
                <p className="mt-1 text-sm">
                  Marque o que Falta em{' '}
                  <Link to="/adm/producao" className="font-semibold text-primary-forte underline-offset-4 hover:underline">
                    Produção
                  </Link>
                  .
                </p>
              </>
            )}
          </div>
        ) : (
          <section className="cartao p-5">
            <table aria-label="Lista de Compras" className={cn(TABELA.tabela, 'block sm:table print:table')}>
              <thead className="sr-only sm:not-sr-only print:not-sr-only">
                <tr>
                  <th className={TABELA.cabeca}>Ingrediente</th>
                  <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                  <th className={`${TABELA.cabeca} print:hidden`}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group print:table-row-group">
                {itens.map((i) => {
                  const aDefinir = i.partes.some(parteADefinir);
                  return (
                    <tr key={i.chave} className={LINHA}>
                      <td className={cn(TABELA.celula, SEM_BORDA_NO_CELULAR, 'min-w-0 pr-3')}>
                        <span className="block font-semibold">{i.nome}</span>
                        <Origens partes={i.partes.filter(partePendente)} nomes={nomes} />
                      </td>
                      <td className={cn(TABELA.celula, TABELA.numero, SEM_BORDA_NO_CELULAR)}>
                        <Quantidades item={i} qual="pendente" consolidada={consolidadas.get(i.chave)} />
                        {aDefinir && <span className="block font-sans text-[13px] font-semibold text-accent-foreground">A Definir</span>}
                      </td>
                      <td className={ACOES}>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Marcar como Comprado: ${i.nome}`}
                          title="Marcar como Comprado"
                          disabled={ocupado}
                          onClick={() => mudar.mutate({ acao: 'comprar', chave: i.chave })}
                        >
                          <Check aria-hidden />
                          <span className="hidden sm:inline">Marcar como Comprado</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${aDefinir ? 'Definir' : 'Editar'} Quantidade: ${i.nome}`}
                          title={aDefinir ? 'Definir Quantidade' : 'Editar Quantidade'}
                          disabled={ocupado}
                          onClick={() => setJanela({ qual: 'quantidade', chave: i.chave })}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Remover ${i.nome}`} title="Remover" disabled={ocupado} onClick={() => mudar.mutate({ acao: 'remover', chave: i.chave })}>
                          <Trash2 aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}

      {situacao === 'comprados' && comprados.length === 0 && <div className="cartao p-5 text-muted-foreground">Nenhum Item Comprado.</div>}
      {situacao !== 'pendentes' && comprados.length > 0 && (
        <section className={cn('cartao p-5 print:hidden', situacao === 'todos' && 'mt-5')}>
          <button
            type="button"
            aria-expanded={compradosAbertos}
            aria-controls="lista-de-comprados"
            onClick={() => setVerComprados((v) => !v)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', compradosAbertos && 'rotate-180')} aria-hidden />
            <span className="font-titulo text-lg font-semibold">Comprados</span>
            <span className="numeros text-sm text-muted-foreground">({comprados.length})</span>
          </button>
          <div id="lista-de-comprados" hidden={!compradosAbertos} className="mt-2">
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => setConfirmarLimpeza(true)}>
                <Eraser aria-hidden />
                Limpar Comprados
              </Button>
            </div>
            <table aria-label="Comprados" className={cn(TABELA.tabela, 'block sm:table')}>
              <tbody className="block sm:table-row-group">
                {comprados.map((i) => {
                  const aguarda = esperaEntrada(i);
                  return (
                    <tr key={i.chave} className={LINHA}>
                      <td className={cn(TABELA.celula, SEM_BORDA_NO_CELULAR, 'min-w-0 pr-3')}>
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
                          {i.nome}
                        </span>
                        <Origens partes={i.partes.filter(parteComprada)} nomes={nomes} />
                        {erroDaEntrada?.chave === i.chave && (
                          <span role="alert" className="mt-1 block text-[13px] text-destructive">
                            {erroDaEntrada.mensagem}
                          </span>
                        )}
                      </td>
                      <td className={cn(TABELA.celula, TABELA.numero, SEM_BORDA_NO_CELULAR)}>
                        <Quantidades item={i} qual="comprada" consolidada={consolidadas.get(i.chave)} />
                      </td>
                      <td className={ACOES}>
                        {aguarda ? (
                          <>
                            <Button variant="ghost" size="sm" aria-label={`Registrar Entrada no Estoque: ${i.nome}`} disabled={ocupado} onClick={() => registrarEntrada(i)}>
                              <PackagePlus aria-hidden />
                              Registrar Entrada no Estoque
                            </Button>
                            <Button variant="ghost" size="sm" aria-label={`Desfazer: ${i.nome}`} title="Desfazer" disabled={ocupado} onClick={() => mudar.mutate({ acao: 'desfazer', chave: i.chave })}>
                              <RotateCcw aria-hidden />
                              <span className="hidden sm:inline">Desfazer</span>
                            </Button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success-suave px-2 py-0.5 text-[11px] font-semibold text-success">
                            <Check className="h-3 w-3" aria-hidden />
                            Entrada Registrada no Estoque
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Apagar dos Concluídos: ${i.nome}`}
                          title="Apagar dos Concluídos"
                          disabled={ocupado}
                          onClick={() => mudar.mutate({ acao: 'apagar', chave: i.chave })}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {confirmarLimpeza && (
        <Dialog open onOpenChange={(aberta) => !aberta && !mudar.isPending && setConfirmarLimpeza(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Limpar Comprados?</DialogTitle>
              <DialogDescription>Todos os Itens Comprados Saem da Lista. O que Ainda Falta Comprar Continua na Lista.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={mudar.isPending} onClick={() => setConfirmarLimpeza(false)}>
                Voltar
              </Button>
              <Button variant="destructive" disabled={mudar.isPending} onClick={() => mudar.mutate({ acao: 'limpar', chave: '' })}>
                Limpar Comprados
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {janela?.qual === 'manual' && <JanelaDeItemManual insumos={cadastro} aoFechar={() => setJanela(null)} />}
      {janela?.qual === 'quantidade' && itemDaJanela && <JanelaDeQuantidade item={itemDaJanela} insumo={insumoDaJanela} rotuloDaParte={rotuloDaParte} aoFechar={() => setJanela(null)} />}
      {janela?.qual === 'entrada' && itemDaJanela && insumoDaJanela && <JanelaDeEntrada item={itemDaJanela} insumo={insumoDaJanela} aoFechar={() => setJanela(null)} />}
    </>
  );
}
