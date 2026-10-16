import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Bell, ChevronRight, RotateCcw, Trash2, X, type LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { JanelaDaAcaoEmLote, type AcaoEmLote } from '@/adm/acoes-em-lote';
import { useLixeira } from '@/adm/usar-lixeira';
import { useAvisoDePedidoNovo } from '@/adm/usar-aviso-de-pedido';
import { dataCurta } from '@/cliente/meus-pedidos';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { SeloDeSituacao, textoDaSituacaoDaEntrega } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useRepositorios } from '@/dados/contexto';
import { NOME_DO_TIPO, rotuloDaEntrega, type TipoDeEntrega } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { nomeDaForma } from '@/dominio/pagamentos';
import {
  ETAPA_EM_TRANSPORTE_OU_RETIRADA,
  ETAPA_PRONTO_PARA_RETIRADA,
  SITUACOES_DA_ENTREGA,
  SITUACOES_DO_PAGAMENTO,
  ehRetirada,
  mudarSituacao,
  numeroDoPedido,
  type CampoDeSituacao,
  type Pedido,
  type ResultadoDaMudanca,
  type SituacaoDaEntrega,
  type SituacaoDoPagamento,
} from '@/dominio/pedidos';
import { SeloDeCancelado } from '@/componentes/selo-de-cancelado';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/** O que a lista mostra: os pedidos ativos (o padrão), só os cancelados ou a lixeira. */
type Aba = 'Ativos' | 'Cancelados' | 'Lixeira';
const ABAS: Aba[] = ['Ativos', 'Cancelados', 'Lixeira'];

/**
 * Quais pedidos cada opção de "Mostrar" traz: Ativos = os que não foram cancelados nem excluídos; Cancelados = só eles;
 * Lixeira = só os excluídos.
 */
function daAba(aba: Aba, lista: Pedido[]): Pedido[] {
  if (aba === 'Lixeira') return lista.filter((p) => p.excluidoEm);
  const foraDaLixeira = lista.filter((p) => !p.excluidoEm);
  return foraDaLixeira.filter((p) => (aba === 'Cancelados' ? !!p.cancelamento : !p.cancelamento));
}

/** Um nome no endereço (`?aba=aguardando-pagamento`, `?pagamento=em-analise`…). */
const noEndereco = (a: string) =>
  a
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-');

const MODALIDADES: TipoDeEntrega[] = ['entrega', 'retirada'];
/** Pedidos antigos (de antes da retirada no local) não guardam a modalidade: eram todos de entrega. */
const modalidadeDoPedido = (p: Pedido): TipoDeEntrega => p.entrega?.tipo ?? 'entrega';

/**
 * O nome de uma etapa da entrega numa lista que vale para vários pedidos (filtro, mudança em lote): "Em transporte" é
 * "Pronto para retirada" na retirada (16/10/2026); com entregas e retiradas juntas, os dois nomes.
 */
function etapaParaVarios(s: SituacaoDaEntrega, lista: readonly Pedido[]): string {
  const retiradas = lista.filter(ehRetirada).length;
  if (s !== 'Em transporte' || retiradas === 0) return emTitulo(s);
  return retiradas === lista.length ? ETAPA_PRONTO_PARA_RETIRADA : ETAPA_EM_TRANSPORTE_OU_RETIRADA;
}

/** Os filtros da lista, além do Mostrar. */
type Filtro = 'pagamento' | 'entrega' | 'modalidade';
const FILTROS: Filtro[] = ['pagamento', 'entrega', 'modalidade'];
const valorDoFiltro = (p: Pedido, f: Filtro): string => (f === 'pagamento' ? p.situacaoDoPagamento : f === 'entrega' ? p.situacaoDaEntrega : modalidadeDoPedido(p));

/**
 * As ações em lote de cada Mostrar (além de Mudar Pagamento e Mudar Entrega, que só valem nos Ativos): nos Ativos,
 * cancelar e mover para a lixeira; nos Cancelados, reabrir e mover para a lixeira; na Lixeira, restaurar e apagar de vez.
 */
const ACOES_DA_ABA: Record<Aba, { acao: AcaoEmLote; rotulo: string; icone: LucideIcon; perigo?: boolean }[]> = {
  Ativos: [
    { acao: 'cancelar', rotulo: 'Cancelar', icone: Ban, perigo: true },
    { acao: 'lixeira', rotulo: 'Mover para a Lixeira', icone: Trash2 },
  ],
  Cancelados: [
    { acao: 'reabrir', rotulo: 'Reabrir', icone: RotateCcw },
    { acao: 'lixeira', rotulo: 'Mover para a Lixeira', icone: Trash2 },
  ],
  Lixeira: [
    { acao: 'restaurar', rotulo: 'Restaurar', icone: RotateCcw },
    { acao: 'apagar', rotulo: 'Apagar de Vez', icone: Trash2, perigo: true },
  ],
};

const NOME_DO_CAMPO: Record<CampoDeSituacao, string> = { situacaoDoPagamento: 'Situação do Pagamento', situacaoDaEntrega: 'Situação da Entrega' };

/** As colunas da lista no computador (a mesma grade no cabeçalho e em cada linha). */
const COLUNAS = 'lg:grid-cols-[auto_4.5rem_minmax(0,1.5fr)_minmax(0,1.1fr)_6.5rem_minmax(0,11.5rem)_minmax(0,8.5rem)_auto]';

/**
 * `/adm/pedidos`: só listas de escolha no topo (Mostrar: Ativos, Cancelados ou Lixeira; Pagamento; Entrega; Modalidade),
 * sem pílulas. Os pedidos vêm numa lista compacta, do mais novo para o mais antigo: no computador, uma linha por pedido
 * (caixa, número, cliente, data e modalidade, total, pagamento, entrega e abrir); no celular, um cartão pequeno de duas
 * linhas, sem rolar para o lado. Cada opção dos filtros mostra quantos pedidos traria. Em todo Mostrar e em toda
 * combinação de filtros dá para selecionar os pedidos e agir em todos de uma vez (com revisão antes e o resultado de
 * cada um): nos Ativos, mudar o pagamento, mudar a entrega, cancelar e mover para a lixeira; nos Cancelados, reabrir e
 * mover para a lixeira;
 * na Lixeira, restaurar e apagar de vez. As escolhas ficam no endereço (`?aba=lixeira`, `?pagamento=…`): ao voltar de
 * um pedido, continuam as mesmas.
 */
export function Pedidos() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({
    queryKey: ['pedidos-adm'],
    queryFn: () => pedidos.listar(),
    refetchInterval: 10_000, // consulta de novo a cada 10 segundos
    refetchIntervalInBackground: true, // continua mesmo com a aba em segundo plano
  });
  const { ativar, permissao } = useAvisoDePedidoNovo(lista.data);
  const [busca, setBusca] = useSearchParams();
  const idFiltros = useId();
  const aba: Aba = ABAS.find((a) => a !== 'Ativos' && noEndereco(a) === busca.get('aba')) ?? 'Ativos';
  const pagamento = SITUACOES_DO_PAGAMENTO.find((s) => noEndereco(s) === busca.get('pagamento')) ?? '';
  const entrega = SITUACOES_DA_ENTREGA.find((s) => noEndereco(s) === busca.get('entrega')) ?? '';
  const modalidade = MODALIDADES.find((m) => m === busca.get('modalidade')) ?? '';
  /** Troca um filtro no endereço sem mexer nos outros; vazio tira o filtro. */
  function filtrar(nome: 'aba' | 'pagamento' | 'entrega' | 'modalidade', valor: string) {
    setBusca(
      (atual) => {
        const nova = new URLSearchParams(atual);
        if (valor) nova.set(nome, valor);
        else nova.delete(nome);
        return nova;
      },
      { replace: true },
    );
  }
  const todos = lista.data ?? [];
  const escolhidos: Record<Filtro, string> = { pagamento, entrega, modalidade };
  const daAbaAtual = daAba(aba, todos);
  /** O pedido passa nos filtros escolhidos? `menos`: um filtro que não conta (para a contagem das opções dele). */
  const passa = (p: Pedido, menos?: Filtro) => FILTROS.every((f) => f === menos || !escolhidos[f] || valorDoFiltro(p, f) === escolhidos[f]);
  const daVez = daAbaAtual.filter((p) => passa(p));
  const filtrando = !!(pagamento || entrega || modalidade);
  /** Quantos pedidos a opção traria, com os outros filtros como estão (vazio = todas as opções do filtro). */
  const quantos = (f: Filtro, valor: string) => daAbaAtual.filter((p) => passa(p, f) && (!valor || valorDoFiltro(p, f) === valor)).length;

  // Seleção: só vale o que está à vista (mudar um filtro ou o Mostrar tira da conta os que saíram da tela).
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const selecionados = daVez.filter((p) => marcados.has(p.id));
  const todosMarcados = daVez.length > 0 && selecionados.length === daVez.length;
  const marcar = (id: string, sim: boolean) =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  const [lote, setLote] = useState<CampoDeSituacao | null>(null);
  const [acao, setAcao] = useState<AcaoEmLote | null>(null);
  const limparSelecao = () => setMarcados(new Set());

  return (
    <>
      <Cabecalho titulo="Todos os Pedidos" />
      {permissao !== 'granted' && permissao !== 'indisponivel' && (
        <Button variant="outline" size="sm" className="mb-4" onClick={ativar}>
          <Bell aria-hidden />
          Ativar Aviso de Novo Pedido
        </Button>
      )}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não Foi Possível Carregar os Pedidos.</Alerta>
      ) : !todos.length ? (
        <p className="cartao p-5">Nenhum Pedido Ainda.</p>
      ) : (
        <>
          <div role="group" aria-label="Filtros" className="mb-4 grid grid-cols-2 gap-x-3 gap-y-2.5 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor={`${idFiltros}-mostrar`}>Mostrar</Label>
              <Seletor id={`${idFiltros}-mostrar`} value={aba} onChange={(e) => filtrar('aba', e.target.value === 'Ativos' ? '' : noEndereco(e.target.value))}>
                {ABAS.map((a) => (
                  <option key={a} value={a}>
                    {`${a} (${daAba(a, todos).length})`}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idFiltros}-pagamento`}>Pagamento</Label>
              <Seletor id={`${idFiltros}-pagamento`} value={pagamento} onChange={(e) => filtrar('pagamento', e.target.value && noEndereco(e.target.value))}>
                <option value="">{`Todos os Pagamentos (${quantos('pagamento', '')})`}</option>
                {SITUACOES_DO_PAGAMENTO.map((s) => (
                  <option key={s} value={s}>
                    {`${emTitulo(s)} (${quantos('pagamento', s)})`}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idFiltros}-entrega`}>Entrega</Label>
              <Seletor id={`${idFiltros}-entrega`} value={entrega} onChange={(e) => filtrar('entrega', e.target.value && noEndereco(e.target.value))}>
                <option value="">{`Todas as Situações da Entrega (${quantos('entrega', '')})`}</option>
                {SITUACOES_DA_ENTREGA.map((s) => (
                  <option key={s} value={s}>
                    {`${etapaParaVarios(s, todos)} (${quantos('entrega', s)})`}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idFiltros}-modalidade`}>Modalidade</Label>
              <Seletor id={`${idFiltros}-modalidade`} value={modalidade} onChange={(e) => filtrar('modalidade', e.target.value)}>
                <option value="">{`Entrega e Retirada (${quantos('modalidade', '')})`}</option>
                {MODALIDADES.map((m) => (
                  <option key={m} value={m}>
                    {`${NOME_DO_TIPO[m]} (${quantos('modalidade', m)})`}
                  </option>
                ))}
              </Seletor>
            </div>
          </div>

          {!daVez.length ? (
            <p className="cartao p-5 text-muted-foreground">{filtrando ? 'Nenhum Pedido com Estes Filtros.' : aba === 'Lixeira' ? 'A Lixeira Está Vazia.' : aba === 'Cancelados' ? 'Nenhum Pedido Cancelado.' : 'Nenhum Pedido Aqui.'}</p>
          ) : (
            <>
              {/* A seleção fica sempre à mão; as ações em lote só aparecem com algum pedido selecionado, numa barra própria. */}
              <div
                className={cn(
                  'mb-2 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-1.5 transition-colors',
                  selecionados.length > 0 ? 'border-primary/30 bg-accent/70 shadow-cartao' : 'border-transparent',
                )}
              >
                <CaixaDeSelecao
                  rotulo="Selecionar Todos os Visíveis"
                  classeDoContorno="items-center text-[13px] font-medium"
                  checked={todosMarcados}
                  indeterminado={selecionados.length > 0 && !todosMarcados}
                  onChange={(e) => setMarcados(e.target.checked ? new Set(daVez.map((p) => p.id)) : new Set())}
                />
                <p role="status" className={cn('numeros text-[13px]', selecionados.length > 0 ? 'font-semibold text-primary-forte' : 'text-muted-foreground')}>
                  {selecionados.length === 0 ? 'Nenhum Selecionado' : selecionados.length === 1 ? '1 Selecionado' : `${selecionados.length} Selecionados`}
                </p>
                {selecionados.length > 0 && (
                  <div role="group" aria-label="Ações em Lote" className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                    {aba === 'Ativos' && (
                      <>
                        <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" onClick={() => setLote('situacaoDoPagamento')}>
                          Mudar Pagamento
                        </Button>
                        <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" onClick={() => setLote('situacaoDaEntrega')}>
                          Mudar Entrega
                        </Button>
                      </>
                    )}
                    {ACOES_DA_ABA[aba].map(({ acao: a, rotulo, icone: Icone, perigo }) => (
                      <Button
                        key={a}
                        variant="outline"
                        size="sm"
                        aria-label={`${rotulo} os Selecionados`}
                        className={cn('flex-1 bg-card sm:flex-none', perigo && 'text-destructive hover:bg-destructive/10 hover:text-destructive')}
                        onClick={() => setAcao(a)}
                      >
                        <Icone aria-hidden />
                        {rotulo}
                      </Button>
                    ))}
                    <span aria-hidden className="mx-0.5 hidden h-5 w-px bg-primary/20 sm:block" />
                    <Button variant="ghost" size="sm" className="flex-1 text-primary-forte sm:flex-none" onClick={limparSelecao}>
                      <X aria-hidden />
                      Limpar Seleção
                    </Button>
                  </div>
                )}
              </div>
              {aba === 'Lixeira' ? (
                <Lixeira pedidos={daVez} marcados={marcados} aoMarcar={marcar} />
              ) : (
              <div className="cartao overflow-hidden">
                <div aria-hidden className={cn('sobretitulo hidden items-center gap-x-3 border-b border-border/80 bg-muted/50 px-3 py-2 lg:grid', COLUNAS)}>
                  <span className="w-5" />
                  <span>Pedido</span>
                  <span>Cliente</span>
                  <span>Data · Modalidade</span>
                  <span className="text-right">Total</span>
                  <span>Pagamento</span>
                  <span>Entrega</span>
                  <span className="w-[4.25rem]" />
                </div>
                <ul aria-label="Lista de Pedidos" className="divide-y divide-border/70">
                  {daVez.map((p) => (
                    <LinhaDoPedido key={p.id} pedido={p} marcado={marcados.has(p.id)} aoMarcar={(sim) => marcar(p.id, sim)} />
                  ))}
                </ul>
              </div>
              )}
            </>
          )}
        </>
      )}
      {lote && <JanelaDoLote campo={lote} pedidos={selecionados} aoFechar={() => setLote(null)} aoAplicar={limparSelecao} />}
      {acao && <JanelaDaAcaoEmLote acao={acao} pedidos={selecionados} aoFechar={() => setAcao(null)} aoAplicar={limparSelecao} />}
    </>
  );
}

/**
 * Um pedido na lista. No computador é uma linha só, nas colunas do cabeçalho. No celular vira um cartão de duas linhas:
 * em cima o número, o cliente e o total; embaixo a data, a modalidade e as duas situações, com o abrir à direita.
 */
function LinhaDoPedido({ pedido: p, marcado, aoMarcar }: { pedido: Pedido; marcado: boolean; aoMarcar(sim: boolean): void }) {
  const numero = numeroDoPedido(p.numero);
  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/40 lg:gap-y-0 lg:py-2',
        COLUNAS,
        marcado && 'bg-accent/40 hover:bg-accent/50',
      )}
    >
      <CaixaDeSelecao
        aria-label={`Selecionar Pedido ${numero}`}
        classeDoContorno="row-span-2 self-start lg:row-span-1 lg:self-center"
        checked={marcado}
        onChange={(e) => aoMarcar(e.target.checked)}
      />
      <div className="flex min-w-0 items-baseline gap-2 lg:contents">
        <span className="numeros shrink-0 font-semibold">{numero}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{p.dados.nomeCompleto}</span>
          {p.cancelamento && <SeloDeCancelado />}
        </span>
      </div>
      <span className="numeros text-right font-semibold lg:col-start-5 lg:row-start-1">{formatarReais(p.total)}</span>
      <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 lg:contents">
        <span className="numeros truncate text-[12px] text-muted-foreground lg:col-start-4 lg:row-start-1">
          {dataCurta(p.criadoEm)}
          {` · ${emTitulo(p.entrega ? rotuloDaEntrega(p.entrega) : NOME_DO_TIPO[modalidadeDoPedido(p)])}`}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 lg:col-start-6 lg:row-start-1">
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" compacto />
          <span className="hidden truncate text-[11px] text-muted-foreground xl:inline">{emTitulo(nomeDaForma(p.formaDePagamento))}</span>
        </span>
        <span className="lg:col-start-7 lg:row-start-1">
          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada={ehRetirada(p)} compacto />
        </span>
      </div>
      <Link
        to={`/adm/pedidos/${p.id}`}
        aria-label={`Abrir Pedido ${numero}`}
        className="col-start-3 inline-flex h-8 items-center justify-self-end rounded-md px-1.5 text-[13px] font-semibold text-primary-forte transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:col-start-8 lg:row-start-1 lg:px-2"
      >
        <span className="hidden lg:inline">Abrir</span>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </li>
  );
}

const contagem = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * A mudança em lote, em três tempos na mesma janela: escolher a nova situação, revisar (cada pedido selecionado com o
 * que vai mudar ou por que fica de fora, pelas mesmas regras da troca de um pedido só) e, depois de confirmar, o
 * resultado de cada um como o servidor devolveu. Os que a regra não deixa mudar ficam de fora; os outros mudam.
 */
function JanelaDoLote({ campo, pedidos: selecionados, aoFechar, aoAplicar }: { campo: CampoDeSituacao; pedidos: Pedido[]; aoFechar(): void; aoAplicar(): void }) {
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const idValor = useId();
  const opcoes: readonly string[] = campo === 'situacaoDoPagamento' ? SITUACOES_DO_PAGAMENTO : SITUACOES_DA_ENTREGA;
  const [valor, setValor] = useState('');
  // Os pedidos desta janela são os da hora em que ela abriu (a lista por trás se atualiza sozinha e esvazia a seleção ao aplicar).
  const [doLote] = useState(selecionados);
  const aplicar = useMutation({
    mutationFn: () => pedidos.mudarEmLote({ ids: doLote.map((p) => p.id), campo, valor: valor as SituacaoDoPagamento | SituacaoDaEntrega }),
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
      void consultas.invalidateQueries({ queryKey: ['pedido'] });
      void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta'] });
      aoAplicar();
    },
  });
  const resultados = aplicar.data;
  const previa: ResultadoDaMudanca[] = valor ? doLote.map((p) => mudarSituacao(p, campo, valor as SituacaoDoPagamento | SituacaoDaEntrega).resultado) : [];
  const linhas = resultados ?? previa;
  const mudam = linhas.filter((r) => r.alterado).length;
  const ficam = linhas.length - mudam;
  const nomeDoCampo = NOME_DO_CAMPO[campo];

  function textoDaLinha(r: ResultadoDaMudanca): string {
    if (!r.alterado) return `${resultados ? 'Não Alterado' : 'Não Será Alterado'}: ${emTitulo(r.motivo ?? '')}`;
    // na retirada, "Em transporte" aparece como "Pronto para retirada"
    const retirada = campo === 'situacaoDaEntrega' && doLote.some((p) => p.id === r.id && ehRetirada(p));
    const nome = (s: string | undefined) => (s && retirada ? textoDaSituacaoDaEntrega(s as SituacaoDaEntrega, true) : (s ?? ''));
    const mudanca = emTitulo(`De ${nome(r.de)} para ${nome(r.para)}`, [ETAPA_PRONTO_PARA_RETIRADA]);
    const tambem = r.entregaTambem ? emTitulo(`. A entrega passa para ${r.entregaTambem}`) : '';
    return `${resultados ? 'Alterado: ' : ''}${mudanca}${tambem}`;
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !aplicar.isPending && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>{resultados ? 'Resultado da Mudança' : `Mudar ${nomeDoCampo}`}</DialogTitle>
          <DialogDescription>
            {resultados
              ? `${contagem(mudam, 'Pedido Alterado', 'Pedidos Alterados')} · ${contagem(ficam, 'Não Alterado', 'Não Alterados')}`
              : `${contagem(doLote.length, 'Pedido Selecionado', 'Pedidos Selecionados')}. Só a ${nomeDoCampo} Muda.`}
          </DialogDescription>
        </DialogHeader>

        {!resultados && (
          <div className="space-y-1.5">
            <Label htmlFor={idValor}>Nova {nomeDoCampo}</Label>
            <Seletor id={idValor} value={valor} disabled={aplicar.isPending} onChange={(e) => setValor(e.target.value)}>
              <option value="">Escolha uma Opção</option>
              {opcoes.map((o) => (
                <option key={o} value={o}>
                  {campo === 'situacaoDaEntrega' ? etapaParaVarios(o as SituacaoDaEntrega, doLote) : emTitulo(o)}
                </option>
              ))}
            </Seletor>
          </div>
        )}

        {!resultados && valor && (
          <p role="status" className="text-sm font-medium">
            {contagem(mudam, 'Pedido Será Alterado', 'Pedidos Serão Alterados')} · {contagem(ficam, 'Não Será Alterado', 'Não Serão Alterados')}
          </p>
        )}
        {!resultados && campo === 'situacaoDaEntrega' && valor === 'Em transporte' && linhas.some((r) => r.alterado && doLote.some((p) => p.id === r.id && !ehRetirada(p))) && (
          <p className="text-[13px] text-muted-foreground">O Veículo de Cada Pedido Pode Ser Escolhido Depois, em Entregas.</p>
        )}

        <ul aria-label={resultados ? 'Resultado por Pedido' : 'Pedidos Selecionados'} className="grid max-h-[40vh] gap-2 overflow-y-auto text-sm">
          {(valor || resultados ? linhas : doLote.map((p): ResultadoDaMudanca => ({ id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto, alterado: true }))).map((r) => (
            <li key={r.id} className={cn('rounded-md border border-border/70 px-3 py-2', (valor || resultados) && !r.alterado && 'bg-muted/60')}>
              <p className="flex items-baseline gap-2">
                <span className="numeros font-semibold">{r.numero === undefined ? '' : numeroDoPedido(r.numero)}</span>
                <span className="min-w-0 truncate">{r.cliente}</span>
              </p>
              {(valor || resultados) && <p className={cn('mt-0.5 text-[13px]', r.alterado ? (resultados ? 'font-medium text-success' : 'text-foreground') : 'text-muted-foreground')}>{textoDaLinha(r)}</p>}
            </li>
          ))}
        </ul>

        {aplicar.isError && <Alerta className="mb-0">Não Foi Possível Salvar. Nenhum Pedido Foi Alterado.</Alerta>}
        <DialogFooter>
          {resultados ? (
            <Button onClick={aoFechar}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" disabled={aplicar.isPending} onClick={aoFechar}>
                Cancelar
              </Button>
              <Button disabled={!valor || mudam === 0 || aplicar.isPending} onClick={() => aplicar.mutate()}>
                {aplicar.isPending ? 'Salvando…' : 'Confirmar Mudança'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Os pedidos excluídos: cada um com a caixa de seleção, Restaurar e Apagar de vez (este pergunta antes). */
function Lixeira({ pedidos, marcados, aoMarcar }: { pedidos: Pedido[]; marcados: ReadonlySet<string>; aoMarcar(id: string, sim: boolean): void }) {
  const { restaurar, apagar } = useLixeira();
  const [aApagar, setAApagar] = useState<Pedido | null>(null);
  const ocupado = restaurar.isPending || apagar.isPending;

  return (
    <>
      {(restaurar.isError || apagar.isError) && <Alerta>Não Foi Possível Salvar.</Alerta>}
      <ul aria-label="Pedidos na Lixeira" className="cartao divide-y divide-border/70 overflow-hidden text-sm">
        {pedidos.map((p) => (
          <li key={p.id} className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5', marcados.has(p.id) && 'bg-accent/40')}>
            <CaixaDeSelecao aria-label={`Selecionar Pedido ${numeroDoPedido(p.numero)}`} checked={marcados.has(p.id)} onChange={(e) => aoMarcar(p.id, e.target.checked)} />
            <Link
              to={`/adm/pedidos/${p.id}`}
              className="mr-auto grid min-w-0 gap-0.5 rounded-sm transition-colors hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-baseline gap-3">
                <span className="numeros font-semibold">{numeroDoPedido(p.numero)}</span>
                <span className="min-w-0 truncate">{p.dados.nomeCompleto}</span>
                <span className="numeros font-semibold">{formatarReais(p.total)}</span>
              </span>
              <span className="numeros text-[12px] text-muted-foreground">Excluído em {dataCurta(p.excluidoEm!)}</span>
            </Link>
            <span className="ml-auto flex shrink-0 gap-2">
              <Button variant="outline" size="sm" disabled={ocupado} onClick={() => restaurar.mutate(p)}>
                <RotateCcw aria-hidden />
                Restaurar
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={ocupado} onClick={() => setAApagar(p)}>
                <Trash2 aria-hidden />
                Apagar de Vez
              </Button>
            </span>
          </li>
        ))}
      </ul>

      <Dialog open={!!aApagar} onOpenChange={(aberta) => !aberta && setAApagar(null)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Apagar o Pedido {aApagar ? numeroDoPedido(aApagar.numero) : ''} para Sempre?</DialogTitle>
            <DialogDescription>O Pedido e o Comprovante Somem e Não Dá para Desfazer.</DialogDescription>
          </DialogHeader>
          {apagar.isError && <Alerta className="mb-0">Não Foi Possível Apagar. Tente de Novo.</Alerta>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAApagar(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={apagar.isPending}
              onClick={() => {
                if (!aApagar) return;
                apagar.mutate(aApagar, { onSuccess: () => setAApagar(null) });
              }}
            >
              Apagar de Vez
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
