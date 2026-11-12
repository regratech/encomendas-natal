import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Clock, LogOut, MapPin, MapPinned, MessageCircle, Navigation, PackageCheck, Phone, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSessaoDaEquipe } from '@/autenticacao/sessao';
import { useGuardaDaEquipe } from '@/cliente/entrar-da-equipe';
import { BotaoDoTema, useTema } from '@/componentes/botao-do-tema';
import { ImagemDoLogoDoBuffet, Logo } from '@/componentes/logo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { LinhasDoEndereco } from '@/componentes/recebimento-do-pedido';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { LogoDoInicio } from '@/componentes/topo';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Voltar } from '@/componentes/voltar';
import { useRepositorios } from '@/dados/contexto';
import type { ContatoDoBuffet, EntregaDoEntregador } from '@/dominio/atribuicao';
import { linkDeContatoComCliente } from '@/dominio/aviso-ao-cliente';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { enderecoDoLogo, logoParaOFundo } from '@/dominio/identidade-visual';
import { numeroDoPedido, rotuloDaQuantidade } from '@/dominio/pedidos';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { podeAcessar } from '@/dominio/permissoes';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { linkDoGoogleMaps, linkDoWaze, MENSAGEM_ENDERECO_INCOMPLETO } from '@/dominio/rotas';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

/** "tel:+5511912345678" para o celular ligar com um toque; `null` se o número não tem DDD. */
export function linkParaLigar(telefone: string): string | null {
  const d = telefone.replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? `tel:+55${d}` : null;
}

/**
 * O telefone escrito e, ao lado, os botões de um toque: ligar e abrir a conversa no WhatsApp. `de`: de quem é (o nome
 * que os botões dizem); `marca`: "Principal" ou "Reserva", nos telefones do buffet.
 */
function Contato({ telefone, de, marca }: { telefone: string; de: string; marca?: string }) {
  const ligar = linkParaLigar(telefone);
  const whatsapp = linkDeContatoComCliente(telefone);
  const botao = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-10 flex-1 sm:flex-none');
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-center gap-2">
        <span className="numeros font-semibold">{telefone}</span>
        {marca && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{marca}</span>}
      </p>
      {(ligar || whatsapp) && (
        <div className="flex gap-2">
          {ligar && (
            <a href={ligar} aria-label={`Ligar para ${de}`} className={botao}>
              <Phone aria-hidden />
              Ligar
            </a>
          )}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${de}`} className={botao}>
              <MessageCircle aria-hidden />
              WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border/70 pt-3 text-sm">
      <h2 className="sobretitulo">{titulo}</h2>
      {children}
    </div>
  );
}

/** "Rua das Flores, 10 · Centro": o endereço curto do cartão. */
const enderecoCurto = (e: NonNullable<EntregaDoEntregador['endereco']>) => [`${e.logradouro}, ${e.numero}`, e.bairro].filter(Boolean).join(' · ');

/**
 * A rota até o endereço (pedido da dona de 26/10/2026): "Abrir no Google Maps" e "Abrir no Waze", grandes para o
 * celular. Endereço incompleto (sem rua e número, ou sem cidade): nada de botão quebrado, o aviso para falar com o
 * buffet e o botão do contato.
 */
function RotaDaEntrega({ entrega: e, aoPedirContato }: { entrega: EntregaDoEntregador; aoPedirContato(): void }) {
  const google = linkDoGoogleMaps(e.endereco);
  const waze = linkDoWaze(e.endereco);
  const numero = numeroDoPedido(e.numero);
  const botao = cn(buttonVariants({ variant: 'outline' }), 'h-12 min-w-0 whitespace-normal px-3 text-center text-[15px] leading-tight');
  if (!google || !waze)
    return (
      <div className="grid gap-2 rounded-md border border-border bg-muted/60 p-3 text-sm">
        <p className="flex items-start gap-2 font-semibold">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {MENSAGEM_ENDERECO_INCOMPLETO}
        </p>
        <Button variant="outline" className="h-12 w-full text-[15px]" aria-label={`Contato da loja: endereço incompleto no pedido ${numero}`} onClick={aoPedirContato}>
          <Phone aria-hidden />
          Contato da loja
        </Button>
      </div>
    );
  return (
    <div className="grid grid-cols-2 gap-2" aria-label={`Rota até o endereço do pedido ${numero}`} role="group">
      <a href={google} target="_blank" rel="noreferrer" className={botao}>
        <MapPinned aria-hidden />
        {/* padrão-dos-textos: manter (nome do aplicativo) */}
        Abrir no Google Maps
      </a>
      <a href={waze} target="_blank" rel="noreferrer" className={botao}>
        <Navigation aria-hidden />
        {/* padrão-dos-textos: manter (nome do aplicativo) */}
        Abrir no Waze
      </a>
    </div>
  );
}

/**
 * O cartão compacto de uma entrega em transporte: número, nome de quem recebe, endereço curto e horário (tocar abre a
 * comanda) e, embaixo, a rota até o endereço.
 */
function CartaoDaEntrega({ entrega: e, aoAbrir, aoPedirContato }: { entrega: EntregaDoEntregador; aoAbrir(): void; aoPedirContato(): void }) {
  const numero = numeroDoPedido(e.numero);
  return (
    <li className="cartao overflow-hidden">
      <button
        type="button"
        onClick={aoAbrir}
        aria-label={`Abrir a comanda do pedido ${numero}, ${e.quemRecebe}`}
        className="flex w-full items-center gap-3 p-4 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="inline-flex items-center gap-2">
              <span className="numeros text-lg font-semibold leading-tight">{numero}</span>
              {e.teste && <SeloDeTeste />}
            </span>
            {e.horarioParaReceber && (
              <span className="numeros inline-flex items-center gap-1 text-[13px] text-muted-foreground">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{rotuloDoHorario(e.horarioParaReceber)}</span>
              </span>
            )}
          </span>
          <span className="truncate font-semibold">{e.quemRecebe}</span>
          {e.endereco && (
            <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{enderecoCurto(e.endereco)}</span>
            </span>
          )}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <div className="border-t border-border/70 p-3">
        <RotaDaEntrega entrega={e} aoPedirContato={aoPedirContato} />
      </div>
    </li>
  );
}

/** A janela com o contato do responsável pelo buffet (o botão "Contato" do topo e o do endereço incompleto). */
function JanelaDoContatoDoBuffet({ aberta, aoMudar, contato }: { aberta: boolean; aoMudar(aberta: boolean): void; contato: ContatoDoBuffet | null }) {
  return (
    <Dialog open={aberta} onOpenChange={aoMudar}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>Contato do responsável pela loja</DialogTitle>
          <DialogDescription>Para quando o cliente não for encontrado ou houver algum problema na entrega.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 text-sm">
          <ContatoDoBuffetDoEntregador contato={contato} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** O contato do responsável pelo buffet, para quando o cliente não for encontrado: todos os telefones, o principal primeiro. */
function ContatoDoBuffetDoEntregador({ contato }: { contato: ContatoDoBuffet | null }) {
  if (!contato) return <p className="font-semibold">Contato não configurado. Peça ao administrador para cadastrar em Configurações.{/* padrão-dos-textos: manter (nome de tela) */}</p>;
  return (
    <>
      <p className="break-words font-semibold">{contato.nome}</p>
      <ul className="grid gap-3">
        {contato.telefones.map((telefone, i) => (
          <li key={i}>
            <Contato
              telefone={telefone}
              de={i === 0 ? contato.nome : `${contato.nome}, reserva ${i}`}
              marca={contato.telefones.length > 1 ? (i === 0 ? 'Principal' : 'Reserva') : undefined}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * A comanda do entregador: o mesmo jeito da comanda do ADM (`src/adm/comanda.tsx`), só com o que ele precisa para
 * entregar. Nunca mostra dinheiro: sem preços, total, pagamento ou custo; nem telefone ou e-mail do cliente (26/10/2026):
 * de quem recebe, só o nome. O servidor nem manda esses dados. Problema na entrega: o contato do buffet.
 */
function ComandaDoEntregador({
  entrega: e,
  contatoDoBuffet,
  ocupado,
  aoMarcar,
  aoPedirContato,
}: {
  entrega: EntregaDoEntregador;
  contatoDoBuffet: ContatoDoBuffet | null;
  ocupado: boolean;
  aoMarcar(): void;
  aoPedirContato(): void;
}) {
  const numero = numeroDoPedido(e.numero);
  return (
    <div className="mt-6 grid gap-4">
      <Voltar destino="/entregador" />
      <article aria-label={`Comanda do pedido ${numero}`} className="cartao grid gap-3 p-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-titulo text-xl font-semibold">
            Comanda <span className="numeros">{numero}</span>
          </h1>
          {e.teste && <SeloDeTeste />}
          <SeloDeSituacao situacao={e.situacaoDaEntrega} tipo="entrega" />
        </header>

        <Parte titulo="Quem recebe">
          <p className="break-words font-semibold">{e.quemRecebe}</p>
        </Parte>
        <Parte titulo="Endereço">
          {e.endereco && (
            <div className="grid gap-1 break-words">
              <LinhasDoEndereco endereco={e.endereco} />
            </div>
          )}
          <div className="mt-2">
            <RotaDaEntrega entrega={e} aoPedirContato={aoPedirContato} />
          </div>
        </Parte>
        {/* é a preferência que o cliente informou, não um horário confirmado */}
        {e.horarioParaReceber && (
          <Parte titulo="Horário para receber o pedido">
            <p className="numeros">
              Preferência: <span className="font-semibold">{rotuloDoHorario(e.horarioParaReceber)}</span>
            </p>
          </Parte>
        )}
        {!!e.itens?.length && (
          <Parte titulo="Itens">
            <ul className="grid gap-1.5">
              {e.itens.map((item, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 break-words font-semibold">{emFrase(item.nome)}</span>
                  <span className="numeros shrink-0">{emFrase(rotuloDaQuantidade(item))}</span>
                </li>
              ))}
            </ul>
          </Parte>
        )}
        <Parte titulo="Contato do responsável pela loja">
          <p className="text-[13px] text-muted-foreground">Para quando o cliente não for encontrado ou houver algum problema na entrega.</p>
          <ContatoDoBuffetDoEntregador contato={contatoDoBuffet} />
        </Parte>

        <Button size="lg" className="mt-2 w-full" disabled={ocupado} onClick={aoMarcar}>
          <PackageCheck aria-hidden />
          Marcar como entregue
        </Button>
      </article>
    </div>
  );
}

const mensagemDoErro = (erro: unknown, padrao: string) => (erro instanceof ErroDeAcesso ? erro.message : padrao);

/**
 * As entregas de quem entrou: os cartões das que estão Em Transporte (tocar abre a comanda, com "Marcar como
 * Entregue"), o contato do buffet e as já entregues. A comanda aberta fica no endereço (`?pedido=`), para o "Voltar"
 * do celular voltar aos cartões.
 */
function MinhasEntregas({ membro, sair }: { membro: ContaDaEquipe; sair(): void }) {
  const { entregador } = useRepositorios();
  const consultas = useQueryClient();
  const [busca, setBusca] = useSearchParams();
  const painel = useQuery({ queryKey: ['entregador', membro.id], queryFn: () => entregador.painel(membro.id), retry: false });
  const [confirmando, setConfirmando] = useState<EntregaDoEntregador | null>(null);
  const [feito, setFeito] = useState('');
  // o contato do buffet, aberto pelo aviso do endereço incompleto
  const [contatoAberto, setContatoAberto] = useState(false);
  const marcar = useMutation({
    mutationFn: (e: EntregaDoEntregador) => entregador.marcarComoEntregue(membro.id, e.id),
    onSuccess: (e) => {
      setFeito(`Pedido ${numeroDoPedido(e.numero)} marcado como entregue.`);
      setBusca({}, { replace: true }); // entregue: volta aos cartões
    },
    // deu certo ou não, a lista é relida (o pedido pode ter mudado de mãos)
    onSettled: () => consultas.invalidateQueries({ queryKey: ['entregador', membro.id] }),
  });

  if (painel.isLoading) return <Carregando texto="Carregando as entregas…" />;
  if (painel.isError || !painel.data) {
    // conta desativada ou sem acesso: o servidor recusa e só resta sair
    const recusa = painel.error instanceof ErroDeAcesso;
    return (
      <div className="mt-6 grid gap-3">
        <Alerta className="mb-0">{mensagemDoErro(painel.error, 'Não foi possível carregar as entregas.')}</Alerta>
        {recusa ? (
          <Button variant="outline" className="w-fit" onClick={sair}>
            Sair
          </Button>
        ) : (
          <Button variant="outline" className="w-fit" onClick={() => void painel.refetch()}>
            Tentar novamente
          </Button>
        )}
      </div>
    );
  }

  const { entregas, contatoDoBuffet } = painel.data;
  // o contato do buffet fica no botão "Contato" do topo (pedido da dona de 16/10/2026); aqui, só dentro da comanda
  const emTransporte = entregas.filter((e) => e.situacaoDaEntrega === 'Em transporte');
  const feitas = entregas.filter((e) => e.situacaoDaEntrega === 'Entregue');
  // a comanda aberta; se o pedido saiu da lista (entregue, mudou de mãos), voltam os cartões
  const aberta = emTransporte.find((e) => e.id === busca.get('pedido'));

  const avisos = (
    <>
      {feito && !marcar.isError && (
        <Alerta tipo="aviso">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            {feito}
          </span>
        </Alerta>
      )}
      {marcar.isError && <Alerta>{mensagemDoErro(marcar.error, 'Não foi possível salvar. Tente novamente.')}</Alerta>}
    </>
  );

  const janela = (
    <Dialog open={!!confirmando} onOpenChange={(o) => !o && setConfirmando(null)}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>Marcar o pedido {confirmando && numeroDoPedido(confirmando.numero)} como entregue?</DialogTitle>
          <DialogDescription>Confirme só depois de entregar. O horário e o seu nome ficam registrados.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirmando(null)}>
            Cancelar
          </Button>
          <Button
            disabled={marcar.isPending}
            onClick={() => {
              if (confirmando) marcar.mutate(confirmando);
              setConfirmando(null);
            }}
          >
            Confirmar entrega
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const janelaDoContato = <JanelaDoContatoDoBuffet aberta={contatoAberto} aoMudar={setContatoAberto} contato={contatoDoBuffet} />;
  const pedirContato = () => setContatoAberto(true);

  if (aberta)
    return (
      <>
        <div className="mt-4">{avisos}</div>
        <ComandaDoEntregador
          entrega={aberta}
          contatoDoBuffet={contatoDoBuffet}
          ocupado={marcar.isPending}
          aoMarcar={() => (marcar.reset(), setFeito(''), setConfirmando(aberta))}
          aoPedirContato={pedirContato}
        />
        {janela}
        {janelaDoContato}
      </>
    );

  return (
    <>
      <div className="mb-5 mt-6">
        <h1 className="text-[26px] font-semibold leading-tight">Minhas entregas</h1>
        <p className="mt-1 break-words text-muted-foreground">{membro.nome}</p>
      </div>
      {avisos}

      <section aria-labelledby="titulo-em-transporte">
        <h2 id="titulo-em-transporte" className="sobretitulo mb-2">
          Em transporte
        </h2>
        {emTransporte.length === 0 ? (
          <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <PackageCheck className="h-6 w-6 text-primary-forte" aria-hidden />
            Nenhuma entrega em transporte no momento.
          </div>
        ) : (
          <ul aria-label="Entregas em transporte" className="grid gap-3">
            {emTransporte.map((e) => (
              <CartaoDaEntrega key={e.id} entrega={e} aoAbrir={() => (marcar.reset(), setFeito(''), setBusca({ pedido: e.id }))} aoPedirContato={pedirContato} />
            ))}
          </ul>
        )}
      </section>

      {feitas.length > 0 && (
        <section aria-labelledby="titulo-entregues" className="mt-6">
          <h2 id="titulo-entregues" className="sobretitulo mb-2">
            Entregues
          </h2>
          <ul className="grid gap-2">
            {feitas.map((e) => (
              <li key={e.id} className="cartao flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="min-w-0 break-words">
                  <span className="numeros font-semibold">{numeroDoPedido(e.numero)}</span> · {e.quemRecebe}
                </span>
                <span className="numeros text-[13px] text-muted-foreground">{e.entregaConfirmada ? `Entregue em ${dataEHora(e.entregaConfirmada.em)}` : 'Entregue'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {janela}
      {janelaDoContato}
    </>
  );
}

/**
 * "Contato" no topo, ao lado de "Entregas" (pedido da dona de 16/10/2026, no lugar do cartão no fim da lista): abre a
 * janela com o responsável pelo buffet, para quando o cliente não for encontrado. No celular, só o ícone (com nome).
 */
function BotaoDoContatoDoBuffet({ membro }: { membro: ContaDaEquipe }) {
  const { entregador } = useRepositorios();
  // a mesma consulta das entregas: uma leitura só
  const painel = useQuery({ queryKey: ['entregador', membro.id], queryFn: () => entregador.painel(membro.id), retry: false });
  const [aberto, setAberto] = useState(false);
  if (!painel.data) return null;
  return (
    <>
      <Button variant="outline" size="sm" className="shrink-0" aria-label="Contato do responsável pela loja" aria-haspopup="dialog" onClick={() => setAberto(true)}>
        <Phone aria-hidden />
        <span className="hidden sm:inline">Contato</span>
      </Button>
      <JanelaDoContatoDoBuffet aberta={aberto} aoMudar={setAberto} contato={painel.data.contatoDoBuffet} />
    </>
  );
}

/**
 * O buffet de quem entrou, no topo fixo da tela (pedido da dona de 14/10/2026): o logo e o nome que o servidor manda no
 * painel desta sessão (não o que o navegador guardou). Sem nome, só o logo; sem logo, só o nome; sem os dois, o logo
 * do sistema.
 */
function IdentificacaoDoBuffetNoTopo({ membro }: { membro: ContaDaEquipe }) {
  const { entregador } = useRepositorios();
  // a mesma consulta das entregas: uma leitura só
  const painel = useQuery({ queryKey: ['entregador', membro.id], queryFn: () => entregador.painel(membro.id), retry: false });
  const buffet = painel.data?.buffet;
  const tema = useTema();
  const [falharam, setFalharam] = useState<string[]>([]);
  if (!buffet) return <Logo altura={22} semLogo="nome" />;
  // no Modo Escuro, o logo para fundo escuro (sem ele, o de fundo claro sobre a etiqueta clara)
  const endereco = (src: string | undefined) => (src && !falharam.includes(src) ? src : undefined);
  const logo = logoParaOFundo(
    tema,
    endereco(buffet.logo && enderecoDoLogo(buffet.logo)),
    endereco(buffet.logoEscuro && enderecoDoLogo(buffet.logoEscuro, 'escuro')),
  );
  if (!logo && !buffet.nome) return <Logo altura={22} semLogo="nome" />;
  return (
    <div data-identificacao-do-buffet className="flex min-w-0 items-center gap-2">
      {logo && <ImagemDoLogoDoBuffet src={logo.src} etiqueta={logo.etiqueta} altura={26} decorativa={!!buffet.nome} aoFalhar={() => setFalharam((f) => [...f, logo.src])} className="shrink-0" />}
      {buffet.nome && <span className="min-w-0 truncate font-titulo text-[15px] font-semibold leading-tight">{buffet.nome}</span>}
    </div>
  );
}

/**
 * `/entregador`: a tela própria do entregador, fora do ADM e da loja, pensada para o celular. Sem conta, mostra a
 * página de entrar própria do entregador ali mesmo (06/11/2026; antes, a página única de entrar); com conta de outro
 * perfil, ao início da tela dela (quem decide é `permissoes.ts`); com conta de entregador, mostra só as entregas atribuídas a ela que estão Em Transporte. Nada do ADM aparece aqui.
 */
export function AreaDoEntregador() {
  const { membro, carregando, sair } = useSessaoDaEquipe();
  const podeVer = !!membro && podeAcessar(membro.perfil, 'entregas-do-entregador');
  const { guarda, propria } = useGuardaDaEquipe(podeVer, 'entregador');
  // sem a conta do entregador: a página de entrar própria, sozinha (06/11/2026)
  if (propria) return guarda;
  return (
    <>
      <header className="sticky top-0 z-30 h-14 border-b border-border/80 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-xl items-center gap-3 px-4">
          {/* o logo (ou o do buffet) leva ao início da tela de quem está usando */}
          <LogoDoInicio rotulo="Início" classeDoLink="min-w-0 shrink">{podeVer ? <IdentificacaoDoBuffetNoTopo membro={membro} /> : <Logo altura={22} decorativa semLogo="nome" />}</LogoDoInicio>
          <span className="shrink-0 rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Entregas</span>
          {podeVer && membro && <BotaoDoContatoDoBuffet membro={membro} />}
          <BotaoDoTema className="ml-auto" />
          {membro && (
            <Button variant="ghost" size="sm" className="shrink-0" onClick={sair} aria-label="Sair">
              <LogOut aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 pb-16">
        {carregando && !podeVer ? (
          <Carregando />
        ) : !podeVer || !membro ? (
          guarda
        ) : (
          <MinhasEntregas membro={membro} sair={sair} />
        )}
      </main>
    </>
  );
}
