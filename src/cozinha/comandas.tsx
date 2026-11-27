import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarClock, Check, ChefHat, ChevronRight, Clock, Package, PackageCheck, UserRound } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AvisoDeSucesso } from '@/adm/estoque-comum';
import { ListaDaBaixa, mensagemDaRegra, quantidadeDaEtapa, rotuloDasUnidades, TabelaDaConferencia } from '@/adm/tarefas-comum';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarTarefas, useComandas, useEquipeDaCozinha } from '@/dados/consultas-cozinha';
import { useRepositorios } from '@/dados/contexto';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/dados/repositorios-cozinha';
import { formatarDataCurta, NOME_DO_TIPO } from '@/dominio/agenda';
import { MENSAGEM_SEM_CONTA, tarefaAberta } from '@/dominio/tarefas';
import { pesosDoPedidoNaComanda, type EtapaDaComanda, type ItemDaComanda, type SituacaoDaEtapa } from '@/dominio/comandas';
import { numeroDoPedido } from '@/dominio/pedidos';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { emFrase, rotuloDoValor } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { BotaoImprimirComanda } from './imprimir-comanda';
import { JanelaDeCancelar, JanelaDeComecar, JanelaDeConcluir, JanelaDeConcluirComanda, MENSAGEM_PREPARO_DESCONTADO, tamanhoDoBotao, type Modo } from './janelas-da-etapa';

/**
 * O quadro das comandas da cozinha (pedido da dona de 14/10/2026). Cada pedido com pagamento confirmado chega inteiro,
 * como uma comanda: o número, o primeiro nome do cliente, quando sai e os produtos; nada de preço, custo ou pagamento.
 * Tocar abre a comanda, com o passo a passo de cada produto. A mesma tela aparece em Produção › Cozinha (ADM) e na tela
 * própria da cozinha (`/cozinha`, `modo="cozinha"`: letras e botões maiores, para o tablet, e só o que é preciso para
 * cozinhar). A comanda aberta fica no endereço (`?pedido=`), para o "Voltar" do aparelho voltar ao quadro.
 */
export function QuadroDeComandas({ modo, responsavel }: { modo: Modo; responsavel?: string }) {
  const comandas = useComandas(modo === 'cozinha');
  const [busca, setBusca] = useSearchParams();
  const [aviso, setAviso] = useState('');

  if (comandas.isLoading) return <Carregando texto="Carregando as comandas…" />;
  if (comandas.isError || !comandas.data)
    return (
      <div className="grid gap-3">
        <Alerta className="mb-0">Não foi possível carregar as comandas.</Alerta>
        <Button variant="outline" className="w-fit" onClick={() => void comandas.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );

  const todas = comandas.data;
  const aberta = todas.find((c) => c.pedidoId === busca.get('pedido'));
  const fechar = () => {
    setAviso('');
    const resto = new URLSearchParams(busca);
    resto.delete('pedido');
    setBusca(resto, { replace: false });
  };
  if (aberta) return <ComandaAberta comanda={aberta} modo={modo} responsavel={responsavel} aviso={aviso} aoAvisar={setAviso} aoVoltar={fechar} />;

  const aFazer = todas.filter((c) => !c.pronta);
  const prontas = todas.filter((c) => c.pronta);
  const abrir = (c: ComandaDaCozinha) => {
    setAviso('');
    setBusca({ pedido: c.pedidoId });
  };
  const grade = cn('grid gap-3', modo === 'cozinha' ? 'sm:grid-cols-2' : 'md:grid-cols-2');
  return (
    <>
      <section aria-labelledby="titulo-para-fazer">
        <h2 id="titulo-para-fazer" className="sobretitulo mb-2">
          Para fazer ({aFazer.length})
        </h2>
        {!aFazer.length ? (
          <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <ChefHat className="h-6 w-6 text-primary-forte" aria-hidden />
            Nenhuma comanda pendente. Os pedidos com pagamento confirmado aparecem aqui automaticamente.
          </div>
        ) : (
          <ul aria-label="Comandas para fazer" className={grade}>
            {aFazer.map((c) => (
              <CartaoDaComanda key={c.pedidoId} comanda={c} modo={modo} aoAbrir={() => abrir(c)} />
            ))}
          </ul>
        )}
      </section>
      {prontas.length > 0 && (
        <section aria-labelledby="titulo-prontas" className="mt-8">
          <h2 id="titulo-prontas" className="sobretitulo mb-2">
            Prontas ({prontas.length})
          </h2>
          <ul aria-label="Comandas prontas" className={grade}>
            {prontas.map((c) => (
              <CartaoDaComanda key={c.pedidoId} comanda={c} modo={modo} aoAbrir={() => abrir(c)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

type SituacaoDaComanda = 'A Fazer' | 'Em Andamento' | 'Pronta' | 'Pedido Cancelado';
function situacaoDaComanda(c: ComandaDaCozinha): SituacaoDaComanda {
  if (c.situacao === 'cancelado') return 'Pedido Cancelado';
  if (c.pronta) return 'Pronta';
  return c.itens.some((i) => i.situacao !== 'A Fazer') ? 'Em Andamento' : 'A Fazer';
}
const TOM: Record<SituacaoDaComanda | SituacaoDaEtapa | ItemDaComanda['situacao'], string> = {
  'A Fazer': 'bg-accent text-accent-foreground',
  Aguardando: 'bg-muted text-muted-foreground',
  'Em Andamento': 'bg-foreground/10 text-foreground',
  Pronta: 'bg-success-suave text-success',
  Pronto: 'bg-success-suave text-success',
  'Pronto no Estoque': 'bg-success-suave text-success',
  'Não Precisa': 'bg-muted text-muted-foreground',
  'Pedido Cancelado': 'bg-destructive/10 text-destructive',
};
function Selo({ texto, grande }: { texto: keyof typeof TOM; grande?: boolean }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 font-semibold', grande ? 'text-[13px]' : 'text-[12px]', TOM[texto])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {rotuloDoValor(texto)}
    </span>
  );
}

/** "Retirada · Qui, 24/12 · 10:00": como e quando o pedido sai. */
const quandoSai = (c: Pick<ComandaDaCozinha, 'tipo' | 'data' | 'horario'>) => emFrase([c.tipo && NOME_DO_TIPO[c.tipo], c.data && formatarDataCurta(c.data), c.horario].filter(Boolean).join(' · '));
/** As etapas que contam (as que não precisam ser feitas ficam de fora) e quantas já estão prontas. */
function progresso(c: ComandaDaCozinha): { prontas: number; total: number } {
  const etapas = c.itens.flatMap((i) => i.etapas).filter((e) => e.situacao !== 'Não Precisa');
  return { prontas: etapas.filter((e) => e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque').length, total: etapas.length };
}

function CartaoDaComanda({ comanda: c, modo, aoAbrir }: { comanda: ComandaDaCozinha; modo: Modo; aoAbrir(): void }) {
  const numero = numeroDoPedido(c.numero);
  const grande = modo === 'cozinha';
  const { prontas, total } = progresso(c);
  const situacao = situacaoDaComanda(c);
  // na tela da cozinha, o cartão tem embaixo o "Imprimir comanda" (26/10/2026)
  return (
    <li className={cn(grande && 'cartao flex flex-col overflow-hidden')}>
      <button
        type="button"
        onClick={aoAbrir}
        aria-label={`Abrir a comanda do pedido ${numero}`}
        className={cn(
          'flex w-full items-start gap-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          grande ? 'flex-1 p-5 focus-visible:ring-inset' : 'cartao h-full p-4 hover:border-primary/40',
        )}
      >
        <span className="grid min-w-0 flex-1 gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <span className={cn('numeros font-semibold leading-tight', grande ? 'text-2xl' : 'text-lg')}>{numero}</span>
              {c.teste && <SeloDeTeste />}
            </span>
            <Selo texto={situacao} grande={grande} />
          </span>
          {c.cliente && <span className={cn('truncate font-semibold', grande && 'text-lg')}>{c.cliente}</span>}
          {quandoSai(c) && (
            <span className="numeros flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {quandoSai(c)}
            </span>
          )}
          {c.horarioParaReceber && (
            <span className="numeros flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Preferência: {rotuloDoHorario(c.horarioParaReceber)}
            </span>
          )}
          {c.horarioDaRetirada && (
            <span className="numeros flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Retirada: {c.horarioDaRetirada}
            </span>
          )}
          <span className={cn('mt-1 grid gap-0.5', grande ? 'text-[15px]' : 'text-sm')}>
            {c.itens.map((i) => (
              <span key={i.produtoId} className="numeros break-words">
                <span className="font-semibold">{i.unidades > 0 ? `${i.unidades} ×` : `${i.pessoas} pessoas ·`}</span> {emFrase(i.nome)}
                {pesosDoPedidoNaComanda(i)}
              </span>
            ))}
          </span>
          {total > 0 && (
            <span className="numeros mt-1 text-[13px] font-semibold text-muted-foreground">
              {prontas} de {total} {total === 1 ? 'etapa pronta' : 'etapas prontas'}
            </span>
          )}
        </span>
        <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {grande && (
        <div className="border-t border-border/70 px-5 py-3">
          <BotaoImprimirComanda comanda={c} className="w-full sm:w-auto" />
        </div>
      )}
    </li>
  );
}

type Janela =
  | { qual: 'comecar' | 'concluir'; produtoId: string; blocos: number[] }
  | { qual: 'cancelar'; tarefaId: string }
  | { qual: 'comanda' }
  | null;

/** A comanda aberta: o cabeçalho do pedido e, para cada produto, o passo a passo do que vai ser feito. */
function ComandaAberta({
  comanda: c,
  modo,
  responsavel,
  aviso,
  aoAvisar,
  aoVoltar,
}: {
  comanda: ComandaDaCozinha;
  modo: Modo;
  responsavel?: string;
  aviso: string;
  aoAvisar(m: string): void;
  aoVoltar(): void;
}) {
  const [janela, setJanela] = useState<Janela>(null);
  const numero = numeroDoPedido(c.numero);
  const grande = modo === 'cozinha';
  // na tela da cozinha a comanda é a página; no ADM, a página já tem o título dela
  const Titulo = grande ? 'h1' : 'h2';
  const terminar = (mensagem: string) => {
    setJanela(null);
    aoAvisar(mensagem);
  };
  const itemDaJanela = janela && 'produtoId' in janela ? c.itens.find((i) => i.produtoId === janela.produtoId) : undefined;
  const etapasDaJanela = itemDaJanela && janela && 'blocos' in janela ? itemDaJanela.etapas.filter((e) => janela.blocos.includes(e.bloco)) : [];
  const tarefaDaJanela = janela?.qual === 'cancelar' ? c.itens.flatMap((i) => i.etapas.flatMap((e) => e.tarefas)).find((t) => t.id === janela.tarefaId) : undefined;
  const abrir = (j: NonNullable<Janela>) => {
    aoAvisar('');
    setJanela(j);
  };

  return (
    <div className="grid gap-4">
      <button
        type="button"
        onClick={aoVoltar}
        className={cn(
          '-ml-2 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 font-medium text-primary-forte transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          grande ? 'min-h-12 text-base' : 'text-sm',
        )}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar às comandas
      </button>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      <article aria-label={`Comanda do pedido ${numero}`} className="grid gap-4">
        <header className="cartao grid gap-2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Titulo className={cn('font-titulo font-semibold', grande ? 'text-3xl' : 'text-2xl')}>
              Comanda <span className="numeros">{numero}</span>
            </Titulo>
            {c.teste && <SeloDeTeste />}
            <Selo texto={situacaoDaComanda(c)} grande={grande} />
          </div>
          {c.cliente && <p className={cn('font-semibold', grande ? 'text-xl' : 'text-lg')}>{c.cliente}</p>}
          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            {quandoSai(c) && (
              <div>
                <dt className="sobretitulo">Sai</dt>
                <dd className="numeros font-semibold">{quandoSai(c)}</dd>
              </div>
            )}
            {c.horarioParaReceber && (
              <div>
                <dt className="sobretitulo">Preferência de horário</dt>
                <dd className="numeros font-semibold">{rotuloDoHorario(c.horarioParaReceber)}</dd>
              </div>
            )}
            {c.horarioDaRetirada && (
              <div>
                <dt className="sobretitulo">Horário da retirada</dt>
                <dd className="numeros font-semibold">{c.horarioDaRetirada}</dd>
              </div>
            )}
          </dl>
          {grande && (
            <div className="pt-1">
              <BotaoImprimirComanda comanda={c} />
            </div>
          )}
          {c.observacoes && (
            <p className="rounded-md border border-border bg-muted/70 px-3 py-2 text-sm">
              <span className="sobretitulo block">Observação</span>
              <span className="block whitespace-pre-line break-words">{c.observacoes}</span>
            </p>
          )}
          {c.situacao === 'cancelado' && (
            <Alerta className="mb-0">Pedido cancelado. Nada novo começa; o que já está em andamento pode ser concluído ou cancelado.</Alerta>
          )}
          {c.itens.some((i) => i.etapas.some((e) => e.podeComecar || e.podeConcluir)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
              <Button className={cn('min-h-10', tamanhoDoBotao(modo))} onClick={() => abrir({ qual: 'comanda' })}>
                <Check aria-hidden />
                Concluir comanda
              </Button>
              <span className="text-[13px] text-muted-foreground">Ou etapa por etapa, abaixo.</span>
            </div>
          )}
          {c.pronta && (
            <p role="status" className="flex items-center gap-2 rounded-md bg-success-suave px-3 py-2 text-sm font-semibold text-success">
              <PackageCheck className="h-4 w-4 shrink-0" aria-hidden />
              Pedido pronto na cozinha.
            </p>
          )}
        </header>
        {c.itens.map((i) => (
          <ItemDaComandaAberta key={i.produtoId} pedidoId={c.pedidoId} item={i} modo={modo} aoAbrir={abrir} />
        ))}
      </article>

      {janela?.qual === 'comecar' && itemDaJanela && etapasDaJanela.length > 0 && (
        <JanelaDeComecar modo={modo} comanda={c} item={itemDaJanela} etapas={etapasDaJanela} responsavel={responsavel} aoFechar={() => setJanela(null)} aoTerminar={terminar} />
      )}
      {janela?.qual === 'concluir' && itemDaJanela && etapasDaJanela.length > 0 && (
        <JanelaDeConcluir modo={modo} comanda={c} item={itemDaJanela} etapas={etapasDaJanela} responsavel={responsavel} aoFechar={() => setJanela(null)} aoTerminar={terminar} />
      )}
      {janela?.qual === 'comanda' && <JanelaDeConcluirComanda modo={modo} comanda={c} responsavel={responsavel} aoFechar={() => setJanela(null)} aoTerminar={terminar} />}
      {tarefaDaJanela && (
        <JanelaDeCancelar modo={modo} tarefa={tarefaDaJanela} responsavel={responsavel} aoFechar={() => setJanela(null)} aoCancelar={() => terminar('Etapa cancelada. Ela volta para fazer.')} />
      )}
    </div>
  );
}

/** Um produto da comanda: quantas unidades, se é feito de uma vez ou em etapas, e o passo a passo. */
function ItemDaComandaAberta({ pedidoId, item, modo, aoAbrir }: { pedidoId: string; item: ItemDaComanda<TarefaNoQuadro>; modo: Modo; aoAbrir(j: NonNullable<Janela>): void }) {
  const grande = modo === 'cozinha';
  const paraComecar = item.etapas.filter((e) => e.podeComecar);
  const paraConcluir = item.etapas.filter((e) => e.podeConcluir);
  const feitas = item.etapas.filter((e) => e.situacao !== 'Não Precisa');
  const botao = tamanhoDoBotao(modo);
  return (
    <section aria-label={item.nome} className={cn('cartao grid gap-3', grande ? 'p-5 sm:p-6' : 'p-4 sm:p-5')}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 className={cn('break-words font-titulo font-semibold leading-tight', grande ? 'text-2xl' : 'text-xl')}>{emFrase(item.nome)}</h2>
          <p className="numeros mt-0.5 text-sm text-muted-foreground">
            {item.unidades > 0 ? rotuloDasUnidades(item.unidades) : `${item.pessoas} pessoas`}
            {item.unidades > 0 && pesosDoPedidoNaComanda(item)}
            {item.unidades > 0 && feitas.length > 0 && ` · ${feitas.length === 1 ? 'Feito de uma vez' : `Feito em ${feitas.length} etapas, uma depois da outra`}`}
          </p>
        </div>
        {item.unidades > 0 && <Selo texto={item.situacao} grande={grande} />}
      </div>
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {item.unidades === 0 && <p className="text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da cozinha.</p>}
      {item.semConta && item.unidades > 0 && <p className="text-[13px] text-muted-foreground">{emFrase(MENSAGEM_SEM_CONTA[item.semConta])}</p>}

      {(paraComecar.length > 1 || paraConcluir.length > 1) && (
        <div className="flex flex-wrap gap-2">
          {paraComecar.length > 1 && (
            <Button variant="outline" className={botao} onClick={() => aoAbrir({ qual: 'comecar', produtoId: item.produtoId, blocos: paraComecar.map((e) => e.bloco) })}>
              Começar tudo o que dá agora ({paraComecar.length})
            </Button>
          )}
          {paraConcluir.length > 1 && (
            <Button variant="outline" className={botao} onClick={() => aoAbrir({ qual: 'concluir', produtoId: item.produtoId, blocos: paraConcluir.map((e) => e.bloco) })}>
              Concluir tudo em andamento ({paraConcluir.length})
            </Button>
          )}
        </div>
      )}

      {item.etapas.length > 0 && (
        <ol aria-label={`Etapas: ${item.nome}`} className="grid gap-3">
          {item.etapas.map((e, n) => (
            <EtapaAberta key={e.bloco} pedidoId={pedidoId} etapa={e} numero={n + 1} item={item} modo={modo} aoAbrir={aoAbrir} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Linha({ icone, children, tom = 'neutro' }: { icone?: ReactNode; children: ReactNode; tom?: 'neutro' | 'estoque' }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-md px-3 py-2 text-sm', tom === 'estoque' ? 'bg-success-suave text-success' : 'bg-muted/70 text-muted-foreground')}>
      {icone}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Uma etapa do passo a passo: o que fazer, quanto, o que já está pronto e as ações (começar, concluir, cancelar). */
function EtapaAberta({
  pedidoId,
  etapa: e,
  numero,
  item,
  modo,
  aoAbrir,
}: {
  pedidoId: string;
  etapa: EtapaDaComanda<TarefaNoQuadro>;
  numero: number;
  item: ItemDaComanda<TarefaNoQuadro>;
  modo: Modo;
  aoAbrir(j: NonNullable<Janela>): void;
}) {
  const grande = modo === 'cozinha';
  const botao = tamanhoDoBotao(modo);
  const abertas = e.tarefas.filter(tarefaAberta);
  const baixas = e.tarefas.filter((t) => t.estado !== 'Cancelada' && t.baixa);
  const registradas = e.tarefas.filter((t) => t.producaoRegistrada);
  const apagada = e.situacao === 'Não Precisa';
  return (
    <li aria-label={e.nome} className={cn('rounded-lg border border-border/80 p-4', apagada ? 'bg-muted/30' : 'bg-card')}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            'grid shrink-0 place-items-center rounded-full font-semibold',
            grande ? 'h-9 w-9 text-base' : 'h-7 w-7 text-sm',
            e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque' ? 'bg-success text-background' : 'bg-accent text-primary-forte',
          )}
        >
          {e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque' ? <Check className="h-4 w-4" /> : numero}
        </span>
        <div className="grid min-w-0 flex-1 gap-2">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <p className={cn('min-w-0 break-words font-semibold', grande ? 'text-lg' : 'text-base')}>
              {emFrase(e.nome)}
              {e.principal && item.etapas.length > 1 && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 align-middle text-[11px] font-semibold text-muted-foreground">Montagem</span>}
            </p>
            <Selo texto={e.situacao} grande={grande} />
          </div>
          {!apagada && (
            <p className="numeros text-sm">
              Fazer: <span className={cn('font-semibold', grande && 'text-base')}>{quantidadeDaEtapa(e.quantidade, e.unidade)}</span>
              {item.unidades > 1 && <span className="text-muted-foreground"> · Por unidade: {quantidadeDaEtapa(e.quantidadePorUnidade, e.unidade)}</span>}
            </p>
          )}
          {!apagada && e.situacao !== 'Pronto no Estoque' && <ResponsavelDaEtapa pedidoId={pedidoId} etapa={e} item={item} modo={modo} />}

          {e.situacao === 'Aguardando' && <Linha>Antes, termine: {e.aguardando.join(', ')}.</Linha>}
          {e.situacao === 'Não Precisa' && <Linha>Não precisa fazer: a etapa seguinte vem pronta do estoque.</Linha>}
          {e.prontoNoEstoque && (
            <Linha tom="estoque" icone={<Package className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}>
              <p className="font-semibold">Pronto no estoque: {emFrase(e.prontoNoEstoque.nome)}</p>
              {e.prontoNoEstoque.consumido ? (
                <p>{MENSAGEM_PREPARO_DESCONTADO}</p>
              ) : (
                <>
                  <p className="numeros">
                    Usa {quantidadeDaEtapa(e.prontoNoEstoque.necessario, e.prontoNoEstoque.unidade)} de {quantidadeDaEtapa(e.prontoNoEstoque.saldo, e.prontoNoEstoque.unidade)} em estoque.
                  </p>
                  <p>Será descontado dos preparos prontos quando a etapa seguinte começar.</p>
                </>
              )}
            </Linha>
          )}

          {e.podeComecar && e.conferencia && !item.semConta && (
            <div>
              <p className="sobretitulo mb-1">O que usa</p>
              <TabelaDaConferencia conferencia={e.conferencia} titulo={`O que usa: ${e.nome}`} />
            </div>
          )}
          {e.preparosDescontados.length > 0 && (
            <Alerta tipo="aviso" className="mb-0">
              <p className="font-semibold">{MENSAGEM_PREPARO_DESCONTADO}</p>
              <p className="numeros">{e.preparosDescontados.map((l) => `${emFrase(l.nome)}: ${quantidadeDaEtapa(l.baixado, l.unidade)}`).join('; ')}</p>
            </Alerta>
          )}
          {baixas.length > 0 && !item.semConta && (
            <div>
              <p className="sobretitulo mb-1">Saiu do estoque</p>
              <ListaDaBaixa linhas={baixas.flatMap((t) => t.baixa!.linhas)} />
            </div>
          )}
          {registradas.map((t) => (
            <p key={t.id} className="numeros text-[13px] text-muted-foreground">
              Entrou em preparos prontos: {emFrase(t.producaoRegistrada!.nome)}, {quantidadeDaEtapa(t.producaoRegistrada!.quantidade, t.producaoRegistrada!.unidade)}
            </p>
          ))}

          {(e.podeComecar || e.podeConcluir || abertas.length > 0) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {e.podeComecar && (
                <Button className={cn('min-h-10', botao)} aria-label={`Começar: ${e.nome}`} onClick={() => aoAbrir({ qual: 'comecar', produtoId: item.produtoId, blocos: [e.bloco] })}>
                  Começar
                </Button>
              )}
              {e.podeConcluir && (
                <Button className={cn('min-h-10', botao)} aria-label={`Concluir: ${e.nome}`} onClick={() => aoAbrir({ qual: 'concluir', produtoId: item.produtoId, blocos: [e.bloco] })}>
                  Concluir
                </Button>
              )}
              {abertas.length > 0 && (
                <Button variant="outline" className={cn('min-h-10', botao)} aria-label={`Cancelar: ${e.nome}`} onClick={() => aoAbrir({ qual: 'cancelar', tarefaId: abertas[abertas.length - 1].id })}>
                  Cancelar
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

const SEM_RESPONSAVEL = '';

/**
 * O responsável da etapa (15/10/2026): escolhido entre as pessoas ativas da Equipe da Cozinha (Cozinha › Equipe, no
 * ADM). Fica guardado no banco com a etapa, aparece em qualquer aparelho e passa para a tarefa quando ela começa. Trocar
 * ou tirar o responsável não começa, não conclui e não muda nenhuma outra etapa. Na etapa pronta, só mostra o nome.
 */
function ResponsavelDaEtapa({ pedidoId, etapa: e, item, modo }: { pedidoId: string; etapa: EtapaDaComanda<TarefaNoQuadro>; item: ItemDaComanda<TarefaNoQuadro>; modo: Modo }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const equipe = useEquipeDaCozinha();
  const id = useId();
  const atribuir = useMutation({
    mutationFn: (membroId: string | null) => repos.tarefas.atribuirEtapa({ pedidoId, produtoId: item.produtoId, bloco: e.bloco, membroId }),
    onSettled: () => invalidarTarefas(consultas),
  });
  const grande = modo === 'cozinha';
  if (e.situacao === 'Pronta')
    return e.responsavel ? (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <UserRound className="h-4 w-4 shrink-0" aria-hidden />
        Responsável: <span className="font-semibold text-foreground">{e.responsavel.nome}</span>
      </p>
    ) : null;
  const ativos = (equipe.data ?? []).filter((m) => m.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  // quem já responde e saiu da equipe continua aparecendo (com o nome), até alguém trocar
  const opcoes = e.responsavel && !ativos.some((m) => m.id === e.responsavel!.id) ? [...ativos, { ...e.responsavel, ativo: false }] : ativos;
  return (
    <div className="grid gap-1">
      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5', grande ? 'text-[15px]' : 'text-sm')}>
        <label htmlFor={id} className="flex items-center gap-1.5 font-medium text-muted-foreground">
          <UserRound className="h-4 w-4 shrink-0" aria-hidden />
          Responsável
        </label>
        {equipe.isLoading ? (
          <span className="text-muted-foreground">Carregando…</span>
        ) : !opcoes.length ? (
          <span className="text-[13px] text-muted-foreground">Nenhuma pessoa na equipe da cozinha.</span>
        ) : (
          <Seletor
            id={id}
            aria-label={`Responsável: ${e.nome}`}
            compacto={!grande}
            classeDoContorno={grande ? 'w-full sm:w-64' : 'w-full sm:w-56'}
            value={e.responsavel?.id ?? SEM_RESPONSAVEL}
            disabled={atribuir.isPending}
            onChange={(ev) => atribuir.mutate(ev.target.value === SEM_RESPONSAVEL ? null : ev.target.value)}
          >
            <option value={SEM_RESPONSAVEL}>Sem responsável</option>
            {opcoes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.funcao ? `${m.nome} · ${m.funcao}` : m.nome}
              </option>
            ))}
          </Seletor>
        )}
      </div>
      {atribuir.isError && <Alerta className="mb-0">{mensagemDaRegra(atribuir.error, 'Não foi possível salvar o responsável.', [e.nome])}</Alerta>}
    </div>
  );
}
