import { useQuery } from '@tanstack/react-query';
import { Mail, MailX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Voltar } from '@/componentes/voltar';
import { useRepositorios } from '@/dados/contexto';
import { MOTIVO_SEM_SERVICO, NOME_DA_SITUACAO, NOME_DO_EVENTO, type Notificacao, type SituacaoDaNotificacao } from '@/dominio/notificacoes';
import { numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

export const CAMINHO_DAS_NOTIFICACOES = '/adm/configuracoes/notificacoes';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

const LINK = 'font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const TOM: Record<SituacaoDaNotificacao, string> = {
  pendente: 'bg-muted text-muted-foreground',
  enviado: 'bg-success-suave text-success',
  falhou: 'bg-destructive/[0.09] text-destructive',
};

/** "Pendente", "Enviado" ou "Falhou", com o motivo ao lado quando há (pendente: o serviço não está configurado). */
function SituacaoDoEnvio({ notificacao: n }: { notificacao: Notificacao }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={cn('inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM[n.situacao])}>{NOME_DA_SITUACAO[n.situacao]}</span>
      {n.motivo && <span className="text-[12px] text-muted-foreground">{n.motivo}</span>}
    </span>
  );
}

/** A mensagem inteira, como o cliente receberia: para quem, o assunto e o texto. */
function JanelaDaMensagem({ notificacao: n, aoFechar }: { notificacao: Notificacao | null; aoFechar(): void }) {
  return (
    <Dialog open={n !== null} onOpenChange={(aberta) => !aberta && aoFechar()}>
      {n && (
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Mensagem do E-mail</DialogTitle>
            <DialogDescription>
              {n.situacao === 'enviado' ? 'Esta Mensagem Foi Enviada.' : 'Esta Mensagem Não Foi Enviada. Ela Está Só Guardada no Sistema.'}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="sobretitulo">Para</dt>
              <dd className="break-words">
                {n.nome} · {n.email || 'Sem E-mail'}
              </dd>
            </div>
            <div>
              <dt className="sobretitulo">Assunto</dt>
              <dd className="numeros font-semibold">{n.assunto}</dd>
            </div>
            <div>
              <dt className="sobretitulo">Texto</dt>
              <dd className="mt-1 whitespace-pre-line break-words rounded-md border border-border/80 bg-muted/40 px-3.5 py-3">{n.texto}</dd>
            </div>
          </dl>
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Uma notificação numa linha: o aviso, a data, a situação do envio e o botão que abre a mensagem. */
function LinhaDaNotificacao({ notificacao: n, comPedido, aoVer }: { notificacao: Notificacao; comPedido?: boolean; aoVer(): void }) {
  const numero = numeroDoPedido(n.numero);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="grid min-w-0 gap-1 text-sm">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {comPedido && (
            <Link to={`/adm/pedidos/${n.pedidoId}`} className={cn(LINK, 'numeros')}>
              {numero}
            </Link>
          )}
          <span className="font-semibold">{NOME_DO_EVENTO[n.evento]}</span>
          <span className="numeros text-[13px] text-muted-foreground">{dataEHora(n.criadaEm)}</span>
        </p>
        {comPedido && <p className="truncate text-[13px] text-muted-foreground">{n.nome}</p>}
        <SituacaoDoEnvio notificacao={n} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={aoVer} aria-label={`Ver Mensagem: ${NOME_DO_EVENTO[n.evento]}${comPedido ? `, Pedido ${numero}` : ''}`}>
        Ver Mensagem
      </Button>
    </li>
  );
}

function ListaDeNotificacoes({ notificacoes, comPedido }: { notificacoes: Notificacao[]; comPedido?: boolean }) {
  const [aberta, setAberta] = useState<Notificacao | null>(null);
  return (
    <>
      <ul className="divide-y divide-border/80">
        {notificacoes.map((n) => (
          <LinhaDaNotificacao key={n.id} notificacao={n} comPedido={comPedido} aoVer={() => setAberta(n)} />
        ))}
      </ul>
      <JanelaDaMensagem notificacao={aberta} aoFechar={() => setAberta(null)} />
    </>
  );
}

/** Se há serviço de e-mail ligado no servidor (hoje, nunca). */
function useServicoDeEmail() {
  const { notificacoes } = useRepositorios();
  return useQuery({ queryKey: ['notificacoes-servico'], queryFn: () => notificacoes.servico() });
}

function useNotificacoes() {
  const { notificacoes } = useRepositorios();
  return useQuery({ queryKey: ['notificacoes'], queryFn: () => notificacoes.listar() });
}

/** O aviso, sem rodeios, de que nenhum e-mail sai do sistema. */
function AvisoDeEnvioDesligado() {
  return (
    <Alerta tipo="info" className="mb-0">
      <p className="font-semibold text-foreground">O Envio de E-mails Está Desligado.</p>
      <p>Nenhum E-mail É Enviado aos Clientes. O Sistema Só Guarda as Mensagens.</p>
    </Alerta>
  );
}

/**
 * Configurações › Notificações Por E-mail: diz que o envio está desligado, o que falta para ligar e leva à lista das
 * notificações guardadas.
 */
export function SecaoNotificacoesPorEmail() {
  const servico = useServicoDeEmail();
  const lista = useNotificacoes();
  const quantas = lista.data?.length ?? 0;
  const ligado = servico.data?.ligado === true;
  return (
    <section aria-label="Notificações por E-mail" className="cartao mt-6 grid max-w-lg gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-titulo text-lg font-semibold">Notificações por E-mail</h2>
        {servico.data && (
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold', ligado ? 'bg-success-suave text-success' : 'bg-muted text-muted-foreground')}>
            {ligado ? <Mail className="h-3.5 w-3.5" aria-hidden /> : <MailX className="h-3.5 w-3.5" aria-hidden />}
            {ligado ? 'Envio Ligado' : 'Envio Desligado'}
          </span>
        )}
      </div>
      {servico.isLoading ? (
        <Carregando />
      ) : servico.isError ? (
        <Alerta className="mb-0">Não Foi Possível Carregar as Notificações.</Alerta>
      ) : ligado ? (
        <p className="text-sm text-muted-foreground">O Cliente Recebe um E-mail quando o Pedido Muda de Situação.</p>
      ) : (
        <>
          <AvisoDeEnvioDesligado />
          <div className="grid gap-1.5 text-sm">
            <p>Quando o Pagamento É Confirmado, o Preparo Começa, o Pedido Sai para Transporte ou É Entregue, a Mensagem Fica Guardada como Pendente. Na Retirada, o Aviso É de Pedido Pronto para Retirada e de Pedido Retirado.</p>
            <p className="sobretitulo mt-2">Para Ligar o Envio, É Preciso</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Contratar um Serviço de Envio de E-mail.</li>
              <li>Ter a Chave de Acesso Desse Serviço.</li>
              <li>Ter um Endereço de E-mail do Buffet para Ser o Remetente, em um Domínio Confirmado no Serviço.</li>
            </ul>
            <p className="text-muted-foreground">Com Isso em Mãos, a Ligação É Feita por Quem Cuida do Sistema.</p>
            <p className="text-[13px] text-muted-foreground">Motivo Registrado nas Mensagens: {servico.data?.motivo ?? MOTIVO_SEM_SERVICO}.</p>
          </div>
        </>
      )}
      <p className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3 text-sm">
        <span className="numeros text-muted-foreground" role="status">
          {lista.isLoading ? 'Carregando…' : lista.isError ? 'Não Foi Possível Contar as Notificações.' : quantas === 0 ? 'Nenhuma Notificação Guardada' : quantas === 1 ? '1 Notificação Guardada' : `${quantas} Notificações Guardadas`}
        </span>
        <Link to={CAMINHO_DAS_NOTIFICACOES} className={LINK}>
          Ver Notificações Guardadas
        </Link>
      </p>
    </section>
  );
}

/** `/adm/configuracoes/notificacoes`: todas as notificações guardadas, a mais nova primeiro, com a mensagem de cada uma. */
export function Notificacoes() {
  const servico = useServicoDeEmail();
  const lista = useNotificacoes();
  return (
    <>
      <Voltar destino="/adm/configuracoes" className="mt-8" />
      <h1 className="mb-6 mt-3 text-[26px] font-semibold leading-tight sm:text-[30px]">Notificações por E-mail</h1>
      <div className="grid max-w-2xl gap-4">
        {servico.data?.ligado === false && <AvisoDeEnvioDesligado />}
        {lista.isLoading ? (
          <Carregando />
        ) : lista.isError ? (
          <Alerta className="mb-0">Não Foi Possível Carregar as Notificações.</Alerta>
        ) : lista.data!.length === 0 ? (
          <p className="cartao p-5 text-sm text-muted-foreground">Nenhuma Notificação Guardada Ainda. Elas Aparecem Aqui quando um Pedido Muda de Situação.</p>
        ) : (
          <section aria-label="Notificações Guardadas" className="cartao p-5">
            <ListaDeNotificacoes notificacoes={lista.data!} comPedido />
          </section>
        )}
      </div>
    </>
  );
}

/**
 * No detalhe do pedido (ADM): as notificações guardadas para ele. A consulta leva as situações do pedido na chave: ao
 * trocar uma situação na tela, a lista é relida sozinha.
 */
export function NotificacoesDoPedido({ pedido }: { pedido: Pick<Pedido, 'id' | 'situacaoDoPagamento' | 'situacaoDaEntrega'> }) {
  const { notificacoes } = useRepositorios();
  const lista = useQuery({
    queryKey: ['notificacoes', 'do-pedido', pedido.id, pedido.situacaoDoPagamento, pedido.situacaoDaEntrega],
    queryFn: () => notificacoes.doPedido(pedido.id),
  });
  return (
    <section aria-label="Notificações por E-mail" className="cartao grid gap-3 p-5 text-sm">
      <h2 className="sobretitulo">Notificações por E-mail</h2>
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta className="mb-0">Não Foi Possível Carregar as Notificações.</Alerta>
      ) : lista.data!.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma Notificação Guardada para Este Pedido.</p>
      ) : (
        <ListaDeNotificacoes notificacoes={lista.data!} />
      )}
    </section>
  );
}
