import type { ReactNode } from 'react';
import type { TarefaNoQuadro } from '@/dados/repositorios-cozinha';
import { NOME_DO_TIPO, formatarDataCurta } from '@/dominio/agenda';
import { numeroBR } from '@/dominio/dinheiro';
import { ErroDeAcesso } from '@/dominio/erros';
import { numeroDoPedido } from '@/dominio/pedidos';
import { MENSAGEM_SEM_CONTA, type ConferenciaDaTarefa, type EstadoDaTarefa, type LinhaDaBaixa, type LinhaDaConferencia, type TarefaDeProducao } from '@/dominio/tarefas';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { dataEHora } from './estoque-comum';

/** Cada estado com a sua cor, para ninguém confundir o que está só planejado com o que a cozinha já pode fazer. */
const TOM_DO_ESTADO: Record<EstadoDaTarefa, string> = {
  Planejada: 'bg-muted text-muted-foreground',
  Liberada: 'bg-accent text-accent-foreground',
  'Em Andamento': 'bg-foreground/10 text-foreground',
  Concluída: 'bg-success-suave text-success',
  Cancelada: 'bg-destructive/10 text-destructive',
};

export function SeloDaTarefa({ estado }: { estado: EstadoDaTarefa }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DO_ESTADO[estado])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {estado}
    </span>
  );
}

/** "233,3 g" ou "2 und". */
export const quantidadeDaEtapa = (quantidade: number, unidade: string) => `${numeroBR(quantidade, unidade === 'g' || unidade === 'ml' ? 1 : 3)} ${unidade}`;
export const rotuloDasUnidades = (n: number) => `${n} ${n === 1 ? 'Unidade' : 'Unidades'}`;
export const rotuloDoPedido = (numero: number) => `Pedido ${numeroDoPedido(numero)}`;

/** "Pedido #5400 · Retirada · qui, 24/12": o que a cozinha precisa saber do pedido, sem cliente nem valores. */
export function resumoDoPedido(p: TarefaNoQuadro['pedido']): string {
  return [rotuloDoPedido(p.numero), p.tipo && NOME_DO_TIPO[p.tipo], p.data && emTitulo(formatarDataCurta(p.data)), p.horario].filter(Boolean).join(' · ');
}

const AVISO_DO_PEDIDO: Record<Exclude<TarefaNoQuadro['pedido']['situacao'], 'em-producao'>, string> = {
  cancelado: 'Pedido Cancelado',
  lixeira: 'O Pedido Está na Lixeira.',
  entregue: 'O Pedido Já Foi Entregue.',
  'pagamento-nao-confirmado': 'O Pagamento do Pedido Não Está Confirmado.',
  apagado: 'O Pedido Foi Apagado.',
};
/** O aviso de que o pedido da tarefa saiu da produção (a tarefa não muda sozinha: quem decide é o responsável). */
export const avisoDoPedido = (p: TarefaNoQuadro['pedido']): string | null => (p.situacao === 'em-producao' ? null : AVISO_DO_PEDIDO[p.situacao]);

/** A marca "Pedido Cancelado" das tarefas em curso de um pedido cancelado (Produção e Cozinha); some ao reabrir o pedido. */
export function MarcaDePedidoCancelado({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-[12px] font-semibold text-destructive', className)}>Pedido Cancelado</span>;
}
/** A tarefa em curso de um pedido cancelado: não é liberada nem iniciada até o pedido ser reaberto. */
export const paradaPeloCancelamento = (t: Pick<TarefaNoQuadro, 'estado' | 'pedido'>): boolean => t.pedido.situacao === 'cancelado' && t.estado !== 'Concluída' && t.estado !== 'Cancelada';

/** A mensagem de uma regra recusada, escrita como as telas; os nomes digitados (`preservar`) ficam como são. */
export function mensagemDaRegra(erro: unknown, padrao: string, preservar: readonly string[] = []): string {
  return erro instanceof ErroDeAcesso ? emTitulo(erro.message, preservar) : padrao;
}

/** Os nomes (de insumos, preparos e etapas) de uma tarefa, para as mensagens não mexerem neles. */
export function nomesDaTarefa(t: Pick<TarefaNoQuadro, 'etapa' | 'produtoNome' | 'conferencia' | 'baixa'>): string[] {
  return [t.etapa, t.produtoNome, ...(t.conferencia?.linhas ?? []).map((l) => l.nome), ...(t.baixa?.linhas ?? []).map((l) => l.nome)];
}

const CELULA = 'border-t border-border/60 py-2 align-baseline';

/**
 * O que a tarefa usa, comparado com o estoque de agora: necessário, em estoque (embaixo do nome, para caber no celular)
 * e o que falta. Sem preços nem custos. A tabela não alarga a comanda no celular (`w-0 min-w-full`): quando não cabe, rola
 * dentro da própria caixa.
 * A linha de outro preparo da receita sem Preparo Pronto cadastrado aparece só informada (é feita na tarefa dela).
 */
export function TabelaDaConferencia({ conferencia, titulo }: { conferencia: ConferenciaDaTarefa; titulo: string }) {
  if (conferencia.aviso) return <p className="text-[13px] text-muted-foreground">{emTitulo(conferencia.aviso)}</p>;
  if (!conferencia.linhas.length) return <p className="text-[13px] text-muted-foreground">Esta Etapa Não Usa Itens do Estoque.</p>;
  return (
    <div className="w-0 min-w-full overflow-x-auto">
      <table aria-label={titulo} className="w-full text-sm">
        <thead>
          <tr className="sobretitulo text-left">
            <th scope="col" className="pb-1.5 pr-3 font-semibold">
              Item
            </th>
            <th scope="col" className="pb-1.5 pr-3 text-right font-semibold">
              Necessário
            </th>
            <th scope="col" className="pb-1.5 text-right font-semibold">
              Falta
            </th>
          </tr>
        </thead>
        <tbody>
          {conferencia.linhas.map((l) => (
            <LinhaDaTabela key={`${l.alvo}|${l.alvoId ?? l.nome}|${l.unidade}`} l={l} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinhaDaTabela({ l }: { l: LinhaDaConferencia }) {
  const falta = l.falta > 1e-9;
  return (
    <tr>
      <td className={cn(CELULA, 'pr-3')}>
        <span className="block break-words">{l.nome}</span>
        {l.alvo === 'preparo' && !l.semEstoque && <span className="block text-[12px] text-muted-foreground">Preparo Pronto</span>}
        {l.saldo !== null && <span className="numeros block text-[12px] text-muted-foreground">Em Estoque: {quantidadeDaEtapa(l.saldo, l.unidade)}</span>}
        {l.semEstoque && <span className="block text-[12px] text-muted-foreground">Feito na Tarefa Desta Etapa (Sem Preparo Pronto Cadastrado)</span>}
        {l.problema && <span className="block text-[12px] text-destructive">{emTitulo(l.problema, [l.nome])}</span>}
      </td>
      <td className={cn(CELULA, 'numeros whitespace-nowrap pr-3 text-right')}>{quantidadeDaEtapa(l.necessario, l.unidade)}</td>
      <td className={cn(CELULA, 'numeros whitespace-nowrap text-right font-semibold', falta || l.problema ? 'text-destructive' : 'text-muted-foreground')}>
        {l.semEstoque ? 'Não se Aplica' : falta ? quantidadeDaEtapa(l.falta, l.unidade) : l.problema ? 'Não Conferido' : 'Nada'}
      </td>
    </tr>
  );
}

/** O que saiu do estoque quando a tarefa começou (e o que faltou), para quem acompanha e para quem cancela. */
export function ListaDaBaixa({ linhas }: { linhas: readonly LinhaDaBaixa[] }) {
  if (!linhas.length) return <p className="text-[13px] text-muted-foreground">Nada Foi Baixado do Estoque.</p>;
  return (
    <ul aria-label="Baixa do Estoque" className="grid text-sm">
      {linhas.map((l) => (
        <li key={`${l.alvo}|${l.alvoId ?? l.nome}`} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border/60 py-1.5 first:border-t-0">
          <span className="min-w-0 break-words">{l.nome}</span>
          <span className="numeros text-right text-[13px]">
            {l.semEstoque ? 'Feito na Tarefa Desta Etapa' : `Baixado: ${quantidadeDaEtapa(l.baixado, l.unidade)}`}
            {l.faltou > 1e-9 && <span className="font-semibold text-destructive"> · Faltou: {quantidadeDaEtapa(l.faltou, l.unidade)}</span>}
            {l.problema && <span className="block text-[12px] text-destructive">{emTitulo(l.problema, [l.nome])}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** O histórico da tarefa: cada mudança, quando, por quem e o detalhe. */
export function HistoricoDaTarefa({ tarefa }: { tarefa: Pick<TarefaDeProducao, 'historico' | 'etapa' | 'baixa'> }) {
  const nomes = [tarefa.etapa, ...(tarefa.baixa?.linhas ?? []).map((l) => l.nome)];
  return (
    <ol aria-label="Histórico da Tarefa" className="grid gap-1 text-[13px]">
      {tarefa.historico.map((h, i) => (
        <li key={i} className="flex flex-wrap gap-x-2">
          <span className="font-semibold">{h.acao}</span>
          <span className="numeros text-muted-foreground">{dataEHora(h.em)}</span>
          {h.responsavel && <span className="break-words text-muted-foreground">Por: {h.responsavel}</span>}
          {h.detalhe && <span className="w-full break-words text-muted-foreground">{emTitulo(h.detalhe, nomes)}</span>}
          {h.motivo && <span className="w-full break-words text-muted-foreground">Motivo: {h.motivo}</span>}
        </li>
      ))}
    </ol>
  );
}

/** O aviso de uma tarefa que não baixa o estoque (produto sem receita da planilha ou com receita nova). */
export function AvisoSemConta({ tarefa }: { tarefa: Pick<TarefaDeProducao, 'semConta'> }) {
  if (!tarefa.semConta) return null;
  return <p className="text-[13px] text-muted-foreground">{emTitulo(MENSAGEM_SEM_CONTA[tarefa.semConta])}</p>;
}

/** Os botões de escolha de uma visão ("Por Pedido" / "Por Preparo"), como abas pequenas. */
export function Visoes<T extends string>({ rotulo, opcoes, valor, aoMudar }: { rotulo: string; opcoes: readonly { id: T; nome: string }[]; valor: NoInfer<T>; aoMudar(v: T): void }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border/80 bg-card p-1">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => aoMudar(o.id)}
          className={cn(
            'min-h-10 rounded-md px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            valor === o.id ? 'bg-accent text-primary-forte' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="cartao p-5 text-muted-foreground">{children}</p>;
}
