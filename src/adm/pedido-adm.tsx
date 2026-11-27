import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Bike, Car, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AtribuirEntrega } from '@/adm/atribuir-entrega';
import { EscolherVeiculo, nomeDoVeiculo } from '@/adm/escolher-veiculo';
import { NotificacoesDoPedido } from '@/adm/notificacoes';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { useLixeira } from '@/adm/usar-lixeira';
import { useSessaoAdm, useSessaoDaEquipe } from '@/autenticacao/sessao';
import { dataCurta } from '@/cliente/meus-pedidos';
import { BotaoDoWhatsApp } from '@/componentes/botao-do-whatsapp';
import { Campo as CampoDeTexto } from '@/componentes/campo';
import { SeloDeCancelado } from '@/componentes/selo-de-cancelado';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { ErroDeAcesso } from '@/dominio/erros';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { Label } from '@/componentes/ui/label';
import { LinhasDoEndereco, RecebimentoDoPedido } from '@/componentes/recebimento-do-pedido';
import { textoDaSituacaoDaEntrega } from '@/componentes/selo-de-situacao';
import { Voltar } from '@/componentes/voltar';
import { enderecoDaApi } from '@/dados/base-da-api';
import { useConfiguracao, useVeiculos } from '@/dados/consultas';
import { useEntregadores } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { textoDoFrete } from '@/dominio/frete';
import { perguntaVeiculo, rotuloDaAtribuicao } from '@/dominio/atribuicao';
import { formatarReais } from '@/dominio/dinheiro';
import { linkDeContatoComCliente } from '@/dominio/aviso-ao-cliente';
import { nomeDaForma } from '@/dominio/pagamentos';
import {
  MAXIMO_DO_MOTIVO_DO_CANCELAMENTO,
  MENSAGEM_AGUARDANDO_CONFIRMACAO,
  SITUACOES_DO_PAGAMENTO,
  SITUACOES_DA_ENTREGA,
  TIPOS_DO_COMPROVANTE,
  comPagamento,
  ehRetirada,
  numeroDoPedido,
  podeMudarEntrega,
  rotuloDaQuantidade,
  type Pedido,
  type SituacaoDaEntrega,
  type SituacaoDoPagamento,
} from '@/dominio/pedidos';
import { comVeiculo } from '@/dominio/veiculos';
import { emFrase } from '@/lib/titulo';

type Campo = 'situacaoDoPagamento' | 'situacaoDaEntrega';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

/**
 * Abre o comprovante numa nova aba: pelo endereço que o servidor manda (`/api/midia/comprovante/...`, na API da loja
 * desta aba, que confere quem pode ver) ou pela dataURL (repositórios no navegador). Se o arquivo for ilegível ou a
 * janela for bloqueada, avisa.
 */
export function abrirComprovante(dataUrl: string, tipo: string): string {
  const invalido = 'Arquivo de comprovante inválido.';
  if (dataUrl.startsWith(enderecoDaApi('/midia/comprovante/'))) {
    const janela = window.open(dataUrl, '_blank');
    if (janela) janela.opener = null;
    return janela ? '' : 'Permita pop-ups para ver o comprovante.';
  }
  const propria = /^data:([^;,]+)[;,]/.exec(dataUrl)?.[1];
  if (!TIPOS_DO_COMPROVANTE.includes(tipo) || propria !== tipo) return invalido;
  try {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    const janela = window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return janela ? '' : 'Permita pop-ups para ver o comprovante.';
  } catch {
    return invalido;
  }
}

function SeletorDeSituacao(props: {
  id: string;
  rotulo: string;
  opcoes: readonly string[];
  valor: string;
  salvo: boolean;
  desativado?: boolean;
  aoMudar(v: string): void;
  /** O nome de cada opção na tela (sem ele, com as iniciais maiúsculas). */
  nome?(opcao: string): string;
}) {
  const { id, rotulo, opcoes, valor, salvo, desativado, aoMudar, nome = emFrase } = props;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Seletor id={id} value={valor} disabled={desativado} onChange={(e) => aoMudar(e.target.value)}>
          {opcoes.map((o) => (
            <option key={o} value={o}>
              {nome(o)}
            </option>
          ))}
        </Seletor>
        <span role="status" className="w-12 shrink-0 text-[13px] font-semibold text-success">
          {salvo ? 'Salvo' : ''}
        </span>
      </div>
    </div>
  );
}

/** `/adm/pedidos/:id`: o pedido completo, com as situações do pagamento e da entrega trocadas à mão. */
export function PedidoAdm() {
  const { id = '' } = useParams();
  const { pedidos } = useRepositorios();
  const consultas = useQueryClient();
  const pedido = useQuery({ queryKey: ['pedido', id], queryFn: async () => (await pedidos.obter(id)) ?? null });
  const [salvo, setSalvo] = useState<Campo | null>(null);
  const [avisoDoArquivo, setAvisoDoArquivo] = useState('');
  const lixeira = useLixeira();
  const configuracao = useConfiguracao();
  const navegar = useNavigate();
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();
  // Janela "Quem Leva A Entrega?" (modalidade da entrega).
  const [atribuindo, setAtribuindo] = useState(false);
  // Janela "Qual veículo leva?": ao ir para "Em transporte" ou ao trocar o veículo.
  const [escolhendo, setEscolhendo] = useState<'transporte' | 'trocar' | null>(null);
  // Janela "Cancelar O Pedido?", com o motivo (opcional).
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const { perfil } = useSessaoAdm();
  const { membro } = useSessaoDaEquipe();

  /** Depois de cancelar ou reabrir: o pedido novo na tela e as listas que o mostram (ADM, cliente, entregas, produção). */
  const atualizarTudo = (novo: Pedido) => {
    consultas.setQueryData(['pedido', id], novo);
    for (const chave of ['pedidos-adm', 'pedidos-da-conta', 'entregador', 'tarefas']) void consultas.invalidateQueries({ queryKey: [chave] });
  };
  const cancelar = useMutation({
    // quem cancela: o nome da conta que entrou; o administrador entra sem nome próprio
    mutationFn: () => pedidos.cancelar(id, { motivo, por: perfil === 'adm' ? 'Administrador' : membro?.nome }),
    onSuccess: (novo) => {
      atualizarTudo(novo);
      setCancelando(false);
      setMotivo('');
    },
  });
  const reabrir = useMutation({ mutationFn: () => pedidos.reabrir(id), onSuccess: atualizarTudo });

  useEffect(() => {
    if (!salvo) return;
    const t = setTimeout(() => setSalvo(null), 2000);
    return () => clearTimeout(t);
  }, [salvo]);

  /** Relê o pedido guardado e muda só uma situação e/ou o veículo (`null` tira o veículo). */
  const trocar = useMutation({
    mutationFn: async ({ campo, valor, veiculoId }: { campo?: Campo; valor?: string; veiculoId?: string | null }) => {
      const atual = await pedidos.obter(id);
      if (!atual) throw new Error('Pedido não encontrado.');
      // Confirmar o pagamento de um pedido ainda "A preparar" já o leva para "Em preparação" (na mesma gravação).
      const comCampo =
        campo === 'situacaoDoPagamento' ? comPagamento(atual, valor as SituacaoDoPagamento) : campo ? ({ ...atual, [campo]: valor } as Pedido) : atual;
      const novo = comVeiculo(comCampo, veiculoId);
      await pedidos.salvar(novo);
      return { novo, campo };
    },
    onSuccess: ({ novo, campo }) => {
      consultas.setQueryData(['pedido', id], novo);
      void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
      void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta', novo.contaId] });
      // a troca só do veículo também mostra o "Salvo" da entrega
      setSalvo(campo ?? 'situacaoDaEntrega');
    },
  });

  function mudarEntrega(valor: string) {
    // quem vai com entregador particular ou por aplicativo não usa veículo do buffet: não pergunta; a retirada também não
    if (valor === 'Em transporte' && pedido.data && !ehRetirada(pedido.data) && perguntaVeiculo(pedido.data.atribuicao)) return setEscolhendo('transporte');
    trocar.mutate({ campo: 'situacaoDaEntrega', valor });
  }

  if (pedido.isLoading) return <Carregando />;
  const p = pedido.data;
  if (!p) return <Alerta className="mt-8">Pedido não encontrado.</Alerta>;

  const link = linkDeContatoComCliente(p.dados.whatsapp);
  const e = p.endereco;
  const comprovante = p.comprovante;
  const naLixeira = !!p.excluidoEm; // na lixeira o pedido é só para ler
  const cancelamento = p.cancelamento;
  // cancelado, o pedido não muda de situação nem de quem leva, até ser reaberto
  const travado = naLixeira || !!cancelamento;
  const mensagemDoErro = (erro: unknown, padrao: string) => (erro instanceof ErroDeAcesso ? erro.message : padrao);
  // Antes do pagamento confirmado o pedido não sai de "A preparar".
  const aguardandoPagamento = !podeMudarEntrega(p, 'Em preparação');
  // a retirada (o cliente busca no buffet): sem quem leva e sem veículo; "Em transporte" aparece como "Pronto para retirada"
  const retirada = ehRetirada(p);
  // Pedidos novos guardam a cópia do endereço de retirada; os antigos usam o de Configurações.
  const enderecoRetirada = (p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? '').trim();

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <div className="flex items-center gap-2">
        <Voltar destino="/adm/pedidos" />
        {naLixeira ? (
          <Button variant="outline" size="sm" className="ml-auto" disabled>
            <Printer aria-hidden />
            Imprimir comanda
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm" className="ml-auto">
            <Link to={`/adm/pedidos/${p.id}/comanda`}>
              <Printer aria-hidden />
              Imprimir comanda
            </Link>
          </Button>
        )}
        {!naLixeira && cancelamento && (
          <Button variant="outline" size="sm" disabled={reabrir.isPending} onClick={() => reabrir.mutate()}>
            <RotateCcw aria-hidden />
            Reabrir pedido
          </Button>
        )}
        {!naLixeira && !cancelamento && p.situacaoDaEntrega !== 'Entregue' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              cancelar.reset();
              setCancelando(true);
            }}
          >
            <Ban aria-hidden />
            Cancelar pedido
          </Button>
        )}
        {p.excluidoEm ? (
          <Button variant="outline" size="sm" disabled={lixeira.restaurar.isPending} onClick={() => lixeira.restaurar.mutate(p)}>
            <RotateCcw aria-hidden />
            Restaurar
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={lixeira.excluir.isPending}
            onClick={() => lixeira.excluir.mutate(p, { onSuccess: () => navegar('/adm/pedidos') })}
          >
            <Trash2 aria-hidden />
            Excluir
          </Button>
        )}
      </div>
      {p.excluidoEm && (
        <Alerta tipo="info" className="mb-0">
          Pedido na lixeira desde <span className="numeros">{dataCurta(p.excluidoEm)}</span>. Restaure para mexer nele.
        </Alerta>
      )}
      {cancelamento && (
        <Alerta className="mb-0">
          Pedido cancelado em <span className="numeros">{dataEHora(cancelamento.em)}</span>
          {cancelamento.por ? <> por {cancelamento.por}</> : null}.{cancelamento.motivo ? <> Motivo: {cancelamento.motivo}.</> : null}
          {!naLixeira && ' Reabra para mexer nele.'}
        </Alerta>
      )}
      {(lixeira.excluir.isError || lixeira.restaurar.isError) && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
      {reabrir.isError && <Alerta className="mb-0">{mensagemDoErro(reabrir.error, 'Não foi possível reabrir o pedido.')}</Alerta>}
      <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[26px] font-semibold leading-tight sm:text-[30px]">
        <span>
          <span className="numeros">{numeroDoPedido(p.numero)}</span> · <span className="numeros text-[18px] font-medium text-muted-foreground">{dataEHora(p.criadoEm)}</span>
        </span>
        {cancelamento && <SeloDeCancelado />}
        {p.teste && <SeloDeTeste />}
      </h1>

      <section className="cartao grid gap-4 p-5 sm:grid-cols-2">
        <div className="grid gap-1 text-sm">
          <h2 className="sobretitulo">Cliente</h2>
          <p className="font-semibold">{p.dados.nomeCompleto}</p>
          <p className="text-muted-foreground">{p.dados.email}</p>
          {/* o número fica como texto: o link da conversa é só o "Entrar em contato" */}
          <p className="numeros text-muted-foreground">{p.dados.whatsapp}</p>
          {link && !naLixeira && (
            <BotaoDoWhatsApp link={link} tamanho="sm" className="mt-1 w-fit">
              Entrar em contato
            </BotaoDoWhatsApp>
          )}
        </div>
        <div className="grid gap-1 text-sm">
          <h2 className="sobretitulo">Entrega</h2>
          {p.entrega && <p className="numeros font-semibold">{emFrase(rotuloDaEntrega(p.entrega))}</p>}
          {p.entrega?.tipo === 'retirada' ? enderecoRetirada && <p className="whitespace-pre-line text-muted-foreground">{enderecoRetirada}</p> : e && <LinhasDoEndereco endereco={e} />}
        </div>
        {/* preferência de horário (não é horário confirmado) e quem recebe; pedidos antigos não têm */}
        <RecebimentoDoPedido pedido={p} className="sm:col-span-2 sm:grid-cols-2" />
        {/* a observação que o cliente escreveu no pagamento (10/11/2026); sem ela, nada aparece */}
        {p.observacoes && (
          <div className="grid gap-1 text-sm sm:col-span-2">
            <h2 className="sobretitulo">Observação</h2>
            <p className="whitespace-pre-line break-words">{p.observacoes}</p>
          </div>
        )}
      </section>

      <section className="cartao grid gap-4 p-5">
        <ul className="grid gap-3 text-sm">
          {p.itens.map((item) => (
            <li key={`${item.produtoId}:${item.modo}:${item.pesoEscolhido ?? ''}`} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-semibold">{emFrase(item.nome)}</span>
                <span className="text-muted-foreground">{emFrase(rotuloDaQuantidade(item))}</span>
              </span>
              <span className="numeros font-semibold">{formatarReais(item.valor)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-1 border-t border-border/80 pt-3 text-sm">
          <p className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="numeros">{formatarReais(p.subtotal)}</span>
          </p>
          {/* o cupom de desconto (04/11/2026): o desconto da hora do pedido, só nos produtos */}
          {p.cupom && (
            <p className="flex items-baseline justify-between gap-4">
              <span className="text-muted-foreground">Desconto ({p.cupom.codigo})</span>
              <span className="numeros">{formatarReais(-p.cupom.desconto)}</span>
            </p>
          )}
          {/* o frete guardado na hora do pedido (nunca recalculado); pedido de antes do frete: "A Combinar" */}
          <p className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Frete</span>
            <span className="numeros">{textoDoFrete(p.frete, p.entrega?.tipo === 'retirada', formatarReais)}</span>
          </p>
          {/* o frete próprio (valor fixo, 04/11/2026) não tem regra: só o valor */}
          {p.frete?.situacao === 'calculado' && p.frete.regra && (
            <p className="numeros text-[12px] text-muted-foreground">
              Calculado em {new Date(p.frete.calculadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: {formatarReais(p.frete.regra.taxaDeSaida)} até{' '}
              {p.frete.regra.kmIncluidos} km e {formatarReais(p.frete.regra.valorPorKm)} por km a mais{p.frete.regra.veiculo === 'carro' ? `, carro × ${String(p.frete.regra.multiplicadorDoCarro).replace('.', ',')}` : ', moto'}.
            </p>
          )}
        </div>
        <p className="flex items-baseline justify-between gap-4 border-t border-border/80 pt-3">
          <span className="font-semibold">Total</span>
          <span className="numeros text-lg font-semibold">{formatarReais(p.total)}</span>
        </p>
      </section>

      <section className="cartao grid gap-3 p-5 text-sm">
        <div>
          <h2 className="sobretitulo">Forma de pagamento</h2>
          <p className="mt-1 font-semibold">{emFrase(nomeDaForma(p.formaDePagamento))}</p>
        </div>
        <div>
          <h2 className="sobretitulo">Comprovante</h2>
          {comprovante ? (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <p>
                <span className="block font-semibold">{comprovante.nomeDoArquivo}</span>
                <span className="numeros text-muted-foreground">{dataEHora(comprovante.enviadoEm)}</span>
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setAvisoDoArquivo(abrirComprovante(comprovante.conteudo, comprovante.tipo))}>
                Ver comprovante
              </Button>
            </div>
          ) : (
            <p className="mt-1 text-muted-foreground">Ainda não enviado</p>
          )}
          {avisoDoArquivo && <Alerta className="mt-2 mb-0">{avisoDoArquivo}</Alerta>}
        </div>
      </section>

      <section className="cartao grid gap-4 p-5">
        <p className="text-[13px]">
          <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">Regra a conectar</span>
        </p>
        {/* REGRA PENDENTE: regras de aprovação do pagamento (hoje a troca é manual). */}
        <SeletorDeSituacao
          id="situacao-do-pagamento"
          rotulo="Situação do pagamento"
          opcoes={SITUACOES_DO_PAGAMENTO}
          valor={p.situacaoDoPagamento}
          salvo={salvo === 'situacaoDoPagamento'}
          desativado={travado}
          aoMudar={(valor) => trocar.mutate({ campo: 'situacaoDoPagamento', valor })}
        />
        <SeletorDeSituacao
          id="situacao-da-entrega"
          rotulo="Situação da entrega"
          opcoes={SITUACOES_DA_ENTREGA}
          valor={p.situacaoDaEntrega}
          salvo={salvo === 'situacaoDaEntrega'}
          desativado={travado || aguardandoPagamento}
          aoMudar={mudarEntrega}
          nome={(o) => textoDaSituacaoDaEntrega(o as SituacaoDaEntrega, retirada)}
        />
        {aguardandoPagamento && <p className="-mt-2 text-[13px] text-muted-foreground">{emFrase(MENSAGEM_AGUARDANDO_CONFIRMACAO)}</p>}
        {!retirada && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 text-sm">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <Bike className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
              <span className="sobretitulo">Quem leva</span>
              <span className="numeros min-w-0 break-words font-semibold">{rotuloDaAtribuicao(p, veiculos.data, entregadores.data) ?? 'Sem atribuição'}</span>
            </p>
            <Button variant="ghost" size="sm" disabled={travado} onClick={() => setAtribuindo(true)}>
              Atribuir entrega
            </Button>
          </div>
        )}
        {p.situacaoDaEntrega === 'Pronto' && p.prontoPelaProducao && (
          <p className="-mt-2 text-[13px] text-muted-foreground">
            Pronto em <span className="numeros">{dataEHora(p.prontoPelaProducao.em)}</span> pela cozinha (comanda concluída).
          </p>
        )}
        {p.situacaoDaEntrega === 'Entregue' && p.entregaConfirmada && (
          <p className="-mt-2 text-[13px] text-muted-foreground">
            Entregue em <span className="numeros">{dataEHora(p.entregaConfirmada.em)}</span> por {p.entregaConfirmada.porNome}.
          </p>
        )}
        {/* o veículo à parte só no pedido de antes; no Entregador Particular ele vem em "Quem Leva" */}
        {!retirada && perguntaVeiculo(p.atribuicao) && (p.situacaoDaEntrega === 'Em transporte' || p.veiculoId) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 text-sm">
            <p className="flex min-w-0 items-center gap-2">
              <Car className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
              <span className="sobretitulo">Veículo</span>
              <span className="numeros truncate font-semibold">{nomeDoVeiculo(p.veiculoId, veiculos.data) ?? 'Sem veículo'}</span>
            </p>
            <Button variant="ghost" size="sm" disabled={travado} onClick={() => setEscolhendo('trocar')}>
              Trocar veículo
            </Button>
          </div>
        )}
        {trocar.isError && <Alerta>Não foi possível salvar.</Alerta>}
      </section>
      <AtribuirEntrega pedido={atribuindo ? p : null} aoFechar={() => setAtribuindo(false)} />
      <Dialog open={cancelando} onOpenChange={(aberta) => !aberta && setCancelando(false)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Cancelar o pedido {numeroDoPedido(p.numero)}?</DialogTitle>
            <DialogDescription>O pedido sai das entregas, da produção e da lista de compras. É possível reabri-lo depois.</DialogDescription>
          </DialogHeader>
          <CampoDeTexto rotulo="Motivo (opcional)" autoComplete="off" maxLength={MAXIMO_DO_MOTIVO_DO_CANCELAMENTO} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          {cancelar.isError && <Alerta className="mb-0">{mensagemDoErro(cancelar.error, 'Não foi possível cancelar o pedido.')}</Alerta>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelando(false)}>
              Voltar
            </Button>
            <Button variant="destructive" disabled={cancelar.isPending} onClick={() => cancelar.mutate()}>
              Cancelar pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {NOTIFICACOES_POR_EMAIL_LIGADAS && <NotificacoesDoPedido pedido={p} />}
      <EscolherVeiculo
        aberta={escolhendo !== null}
        atual={p.veiculoId}
        aoCancelar={() => setEscolhendo(null)}
        aoEscolher={(veiculoId) => {
          trocar.mutate(escolhendo === 'transporte' ? { campo: 'situacaoDaEntrega', valor: 'Em transporte', veiculoId } : { veiculoId });
          setEscolhendo(null);
        }}
      />
    </div>
  );
}
