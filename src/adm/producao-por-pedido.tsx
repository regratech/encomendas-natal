import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { useProdutos, useReceitas } from '@/dados/consultas';
import { invalidarTarefas, useTarefas } from '@/dados/consultas-cozinha';
import { useRepositorios } from '@/dados/contexto';
import type { TarefaNoQuadro } from '@/dados/repositorios-cozinha';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { AREAS } from '@/dominio/permissoes';
import type { Pedido } from '@/dominio/pedidos';
import { entraNaProducao } from '@/dominio/producao';
import {
  composicaoDoPedido,
  ESTADOS_DA_TAREFA,
  MENSAGEM_SEM_CONTA,
  preparosEmFalta,
  tarefaAberta,
  temFalta,
  textoDaFalta,
  type EtapaEscolhida,
  type ItemDaComposicao,
} from '@/dominio/tarefas';
import { emTitulo } from '@/lib/titulo';
import { AvisoDeSucesso, Janela } from './estoque-comum';
import { MarcaDePedidoCancelado, mensagemDaRegra, nomesDaTarefa, paradaPeloCancelamento, quantidadeDaEtapa, rotuloDasUnidades, rotuloDoPedido, SeloDaTarefa, Vazio } from './tarefas-comum';

/** "2 Tarefas: 1 Planejada · 1 Liberada" (só os estados que existem). */
function resumoDasTarefas(tarefas: readonly TarefaNoQuadro[]): string {
  if (!tarefas.length) return 'Sem Tarefas';
  const porEstado = ESTADOS_DA_TAREFA.map((e) => [e, tarefas.filter((t) => t.estado === e).length] as const).filter(([, n]) => n > 0);
  return `${tarefas.length} ${tarefas.length === 1 ? 'Tarefa' : 'Tarefas'}: ${porEstado.map(([e, n]) => `${n} ${n > 1 && e !== 'Em Andamento' ? `${e}s` : e}`).join(' · ')}`;
}

/**
 * A visão Por Pedido da Produção: cada pedido em produção com a composição dele. Abrir o pedido deixa escolher quais
 * etapas produzir e de quantas unidades (de três tortas, três massas hoje e dois recheios); cada escolha vira uma
 * tarefa DAQUELE pedido. Pedidos iguais nunca se juntam: o total continua na visão Total Por Produto.
 */
export function ProducaoPorPedido() {
  const repos = useRepositorios();
  const pedidos = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const tarefas = useTarefas();
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');

  const consultas = [pedidos, produtos, receitas, tarefas];
  if (consultas.some((c) => c.isLoading)) return <Carregando />;
  if (consultas.some((c) => c.isError)) return <Alerta className="mt-2">Não Foi Possível Carregar os Pedidos da Produção.</Alerta>;

  // o pedido cancelado sai da produção, mas continua aqui enquanto tiver tarefa em curso (com a marca), para ela ser resolvida
  const comTarefaEmCurso = (p: Pedido) => !!p.cancelamento && !p.excluidoEm && (tarefas.data ?? []).some((t) => t.pedidoId === p.id && tarefaAberta(t));
  const emProducao = (pedidos.data ?? []).filter((p) => entraNaProducao(p) || comTarefaEmCurso(p)).sort((a, b) => a.numero - b.numero);
  const composicao = (p: Pedido) => composicaoDoPedido(p, produtos.data ?? [], receitas.data ?? [], tarefas.data ?? []);
  const pedidoAberto = emProducao.find((p) => p.id === aberto);

  return (
    <>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {!emProducao.length ? (
        <Vazio>Nenhum Pedido para Produzir.</Vazio>
      ) : (
        <ul aria-label="Pedidos em Produção" className="grid gap-3">
          {emProducao.map((p) => {
            const itens = composicao(p);
            const doPedido = itens.flatMap((i) => i.tarefas);
            const semTarefa = itens.reduce((s, i) => s + i.etapas.reduce((x, e) => x + (i.unidades > 0 ? e.restantes : 0), 0), 0);
            return (
              <li key={p.id} aria-label={rotuloDoPedido(p.numero)} className="cartao">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`Abrir ${rotuloDoPedido(p.numero)}`}
                  onClick={() => {
                    setAviso('');
                    setAberto(p.id);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="numeros block font-semibold">
                      {rotuloDoPedido(p.numero)}
                      {p.entrega && <span className="font-normal text-muted-foreground"> · {emTitulo(rotuloDaEntrega(p.entrega))}</span>}
                    </span>
                    {p.cancelamento && <MarcaDePedidoCancelado className="my-1" />}
                    {itens.map((i) => (
                      <span key={i.produtoId} className="numeros block break-words text-[13px] text-muted-foreground">
                        {i.unidades > 0 ? rotuloDasUnidades(i.unidades) : `${i.pessoas} Pessoas`} · {i.nome}
                      </span>
                    ))}
                    <span className="numeros mt-1 block text-[13px] font-semibold">{resumoDasTarefas(doPedido)}</span>
                    {semTarefa > 0 && doPedido.length > 0 && <span className="block text-[13px] text-muted-foreground">Ainda Há Etapas sem Tarefa.</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {pedidoAberto && <JanelaDoPedido pedido={pedidoAberto} itens={composicao(pedidoAberto)} aoFechar={() => setAberto(null)} aoAvisar={setAviso} />}
    </>
  );
}

function JanelaDoPedido({ pedido, itens, aoFechar, aoAvisar }: { pedido: Pedido; itens: ItemDaComposicao<TarefaNoQuadro>[]; aoFechar(): void; aoAvisar(m: string): void }) {
  return (
    <Janela titulo={rotuloDoPedido(pedido.numero)} aoFechar={aoFechar} larga>
      <div className="grid gap-5 px-4 py-4 sm:px-6">
        {pedido.cancelamento && <Alerta className="mb-0">Pedido Cancelado. As Tarefas em Curso Ficam Paradas; o que Já Saiu do Estoque Só Volta pelo Cancelamento da Tarefa.</Alerta>}
        {pedido.observacoes && (
          <p className="rounded-md border border-border bg-muted/70 px-3 py-2 text-sm">
            <span className="sobretitulo block">Observações do Cliente</span>
            <span className="break-words">{pedido.observacoes}</span>
          </p>
        )}
        {itens.map((i) => (
          <ItemDoPedido key={i.produtoId} pedido={pedido} item={i} aoAvisar={aoAvisar} />
        ))}
        <div className="flex justify-end">
          <Button variant="outline" onClick={aoFechar}>
            Fechar Pedido
          </Button>
        </div>
      </div>
    </Janela>
  );
}

/** Um produto do pedido: as etapas da receita com a escolha de quantas unidades produzir agora, e as tarefas já criadas. */
function ItemDoPedido({ pedido, item, aoAvisar }: { pedido: Pedido; item: ItemDaComposicao<TarefaNoQuadro>; aoAvisar(m: string): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [escolha, setEscolha] = useState<Record<number, number>>({});
  const [feito, setFeito] = useState('');
  const escolhidas: EtapaEscolhida[] = item.etapas.map((e) => ({ bloco: e.bloco, unidades: Math.min(escolha[e.bloco] ?? 0, e.restantes) })).filter((e) => e.unidades > 0);
  const nomes = [item.nome, ...item.etapas.map((e) => e.nome)];

  const planejar = useMutation({
    mutationFn: (liberar: boolean) => repos.tarefas.planejar({ pedidoId: pedido.id, produtoId: item.produtoId, etapas: escolhidas, liberar }),
    onSuccess: async (criadas, liberar) => {
      await invalidarTarefas(consultas);
      setEscolha({});
      const texto = `${criadas.length} ${criadas.length === 1 ? 'Tarefa Criada' : 'Tarefas Criadas'}${liberar ? ' e Liberada' + (criadas.length === 1 ? '' : 's') + ' para a Cozinha' : ''}.`;
      setFeito(texto);
      aoAvisar(texto);
    },
  });
  const mudar = useMutation({
    mutationFn: ({ id, acao }: { id: string; acao: 'liberar' | 'recolher' | 'cancelar' }) => repos.tarefas[acao](id),
    onSuccess: () => invalidarTarefas(consultas),
  });
  const ocupado = planejar.isPending || mudar.isPending;
  const cancelado = !!pedido.cancelamento; // pedido cancelado não ganha tarefa nova
  const podeEscolher = !cancelado && item.unidades > 0 && item.etapas.some((e) => e.restantes > 0);

  return (
    <section aria-label={item.nome} className="rounded-xl border border-border bg-card p-4">
      <h3 className="break-words font-titulo text-lg font-semibold">{item.nome}</h3>
      <p className="numeros text-[13px] text-muted-foreground">{item.unidades > 0 ? rotuloDasUnidades(item.unidades) : `${item.pessoas} Pessoas`}</p>
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {item.unidades === 0 && <p className="mt-2 text-[13px] text-muted-foreground">Pedido Antigo por Pessoa: Fica Fora das Tarefas.</p>}
      {item.semConta && item.unidades > 0 && <p className="mt-2 text-[13px] text-muted-foreground">{emTitulo(MENSAGEM_SEM_CONTA[item.semConta])}</p>}

      {item.unidades > 0 && (
        <>
          <ul aria-label={`Etapas: ${item.nome}`} className="mt-3 grid">
            {item.etapas.map((e) => (
              <li key={e.bloco} className="grid gap-2 border-t border-border/60 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="break-words font-semibold">
                    {e.nome}
                    {e.principal && !item.semConta && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Montagem</span>}
                  </p>
                  <p className="numeros text-[13px] text-muted-foreground">
                    Por Unidade: {quantidadeDaEtapa(e.quantidadePorUnidade, e.unidade)} · Em Tarefas: {e.emTarefas} de {item.unidades}
                  </p>
                </div>
                {cancelado ? null : e.restantes > 0 ? (
                  <div className="flex items-center gap-2 sm:flex-col sm:items-end sm:gap-0.5">
                    <span className="sobretitulo">Produzir Agora</span>
                    <CampoQuantidade
                      compacto
                      rotulo={e.nome}
                      valor={Math.min(escolha[e.bloco] ?? 0, e.restantes)}
                      max={e.restantes}
                      desativado={ocupado}
                      aoMudar={(n) => setEscolha((atual) => ({ ...atual, [e.bloco]: n }))}
                    />
                  </div>
                ) : (
                  <p className="text-[13px] font-semibold text-muted-foreground">Todas em Tarefas</p>
                )}
              </li>
            ))}
          </ul>
          {podeEscolher && (
            <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
              <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => setEscolha(Object.fromEntries(item.etapas.map((e) => [e.bloco, e.restantes])))}>
                <ListChecks aria-hidden />
                Escolher Tudo o que Resta
              </Button>
              <span className="flex-1" />
              <Button variant="outline" size="sm" disabled={ocupado || !escolhidas.length} onClick={() => planejar.mutate(false)}>
                Criar Tarefas
              </Button>
              <Button size="sm" disabled={ocupado || !escolhidas.length} onClick={() => planejar.mutate(true)}>
                Criar e Liberar para a Cozinha
              </Button>
            </div>
          )}
        </>
      )}
      {planejar.isError && <Alerta className="mb-0 mt-3">{mensagemDaRegra(planejar.error, 'Não Foi Possível Criar as Tarefas.', nomes)}</Alerta>}
      {mudar.isError && <Alerta className="mb-0 mt-3">{mensagemDaRegra(mudar.error, 'Não Foi Possível Mudar a Tarefa.', nomes)}</Alerta>}
      {feito && !planejar.isError && (
        <p role="status" className="mt-3 text-sm font-medium text-success">
          {feito}
        </p>
      )}

      {item.tarefas.length > 0 && (
        <ul aria-label={`Tarefas: ${item.nome}`} className="mt-3 grid gap-2">
          {item.tarefas.map((t) => {
            const faltas = t.conferencia && tarefaAberta(t) && temFalta(t.conferencia) ? t.conferencia.linhas.filter((l) => l.falta > 1e-9 || l.problema) : [];
            const preparos = t.conferencia ? preparosEmFalta(t.conferencia) : [];
            return (
              <li key={t.id} className="rounded-lg border border-border/80 bg-muted/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 break-words font-semibold">{t.etapa}</p>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {paradaPeloCancelamento(t) && <MarcaDePedidoCancelado />}
                    <SeloDaTarefa estado={t.estado} />
                  </span>
                </div>
                <p className="numeros text-[13px] text-muted-foreground">
                  {rotuloDasUnidades(t.unidades)} · {quantidadeDaEtapa(t.quantidade, t.unidade)}
                  {t.responsavel && ` · Responsável: ${t.responsavel.nome}`}
                </p>
                {faltas.length > 0 && (
                  <Alerta tipo="aviso" className="mb-0 mt-2">
                    <span className="font-semibold">Falta no Estoque: </span>
                    {faltas.map((l) => emTitulo(textoDaFalta(l), nomesDaTarefa(t))).join('; ')}.
                    {preparos.length > 0 && <span className="mt-1 block">Preparo Pronto Insuficiente: Planeje a Produção da Etapa Dele Neste ou em Outro Pedido.</span>}
                  </Alerta>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.estado === 'Planejada' && !paradaPeloCancelamento(t) && (
                    <Button size="sm" disabled={ocupado} aria-label={`Liberar: ${t.etapa}`} onClick={() => mudar.mutate({ id: t.id, acao: 'liberar' })}>
                      Liberar para a Cozinha
                    </Button>
                  )}
                  {t.estado === 'Liberada' && (
                    <Button variant="outline" size="sm" disabled={ocupado} aria-label={`Voltar a Planejada: ${t.etapa}`} onClick={() => mudar.mutate({ id: t.id, acao: 'recolher' })}>
                      Voltar a Planejada
                    </Button>
                  )}
                  {(t.estado === 'Planejada' || t.estado === 'Liberada') && (
                    <Button variant="ghost" size="sm" disabled={ocupado} aria-label={`Cancelar Tarefa: ${t.etapa}`} onClick={() => mudar.mutate({ id: t.id, acao: 'cancelar' })}>
                      Cancelar Tarefa
                    </Button>
                  )}
                  {t.estado === 'Em Andamento' && (
                    <Button asChild variant="ghost" size="sm">
                      <Link to={AREAS.cozinha}>Acompanhar na Cozinha</Link>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
