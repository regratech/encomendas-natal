import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, LogOut, MessageCircle, PackageCheck, Phone } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useSessaoDaEquipe } from '@/autenticacao/sessao';
import { CartaoDeAcesso } from '@/cliente/area-de-acesso';
import { Campo } from '@/componentes/campo';
import { Logo } from '@/componentes/logo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { LinhasDoEndereco } from '@/componentes/recebimento-do-pedido';
import { SeloDeSituacao } from '@/componentes/selo-de-situacao';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useRepositorios } from '@/dados/contexto';
import type { EntregaDoEntregador } from '@/dominio/atribuicao';
import { linkDeContatoComCliente } from '@/dominio/aviso-ao-cliente';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { numeroDoPedido, rotuloDaQuantidade } from '@/dominio/pedidos';
import { podeAcessar } from '@/dominio/permissoes';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

/** "tel:+5511912345678" para o celular ligar com um toque; `null` se o número não tem DDD. */
export function linkParaLigar(telefone: string): string | null {
  const d = telefone.replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? `tel:+55${d}` : null;
}

/** O telefone escrito e, ao lado, os botões de um toque: ligar e abrir a conversa no WhatsApp. */
function Contato({ telefone, de }: { telefone: string; de: string }) {
  const ligar = linkParaLigar(telefone);
  const whatsapp = linkDeContatoComCliente(telefone);
  const botao = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-10 flex-1 sm:flex-none');
  return (
    <div className="grid gap-2">
      <p className="numeros font-semibold">{telefone}</p>
      {(ligar || whatsapp) && (
        <div className="flex gap-2">
          {ligar && (
            <a href={ligar} aria-label={`Ligar Para ${de}`} className={botao}>
              <Phone aria-hidden />
              Ligar
            </a>
          )}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" aria-label={`WhatsApp De ${de}`} className={botao}>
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
    <div className="grid gap-1 border-t border-border/70 pt-3">
      <h3 className="sobretitulo">{titulo}</h3>
      {children}
    </div>
  );
}

/** Uma entrega a fazer: só o que o entregador precisa (sem valores, sem pagamento) e o botão da única ação dele. */
function CartaoDaEntrega({ entrega: e, ocupado, aoMarcar }: { entrega: EntregaDoEntregador; ocupado: boolean; aoMarcar(): void }) {
  const numero = numeroDoPedido(e.numero);
  return (
    <li>
      <article aria-label={`Pedido ${numero}`} className="cartao grid gap-3 p-4 text-sm">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="sobretitulo">Número Do Pedido</p>
            <h2 className="numeros text-xl font-semibold">{numero}</h2>
          </div>
          <SeloDeSituacao situacao={e.situacaoDaEntrega} tipo="entrega" />
        </header>
        <Parte titulo="Nome Do Cliente">
          <p className="break-words font-semibold">{e.cliente.nome}</p>
        </Parte>
        {e.cliente.contato && (
          <Parte titulo="Contato Do Cliente">
            <Contato telefone={e.cliente.contato} de={e.cliente.nome} />
          </Parte>
        )}
        {e.endereco && (
          <Parte titulo="Endereço">
            <LinhasDoEndereco endereco={e.endereco} />
          </Parte>
        )}
        {/* é a preferência que o cliente informou, não um horário confirmado */}
        {e.horarioParaReceber && (
          <Parte titulo="Horário Para Receber">
            <p className="numeros">
              Preferência: <span className="font-semibold">{rotuloDoHorario(e.horarioParaReceber)}</span>
            </p>
          </Parte>
        )}
        {e.responsavelPeloRecebimento && (
          <Parte titulo="Responsável Pelo Recebimento">
            <p className="break-words font-semibold">{e.responsavelPeloRecebimento.nome}</p>
            <Contato telefone={e.responsavelPeloRecebimento.contato} de={e.responsavelPeloRecebimento.nome} />
          </Parte>
        )}
        {!!e.itens?.length && (
          <Parte titulo="Itens Do Pedido">
            <ul className="grid gap-1.5">
              {e.itens.map((item, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 break-words font-semibold">{item.nome}</span>
                  <span className="numeros shrink-0">{emTitulo(rotuloDaQuantidade(item))}</span>
                </li>
              ))}
            </ul>
          </Parte>
        )}
        <Button size="lg" className="mt-1 w-full" disabled={ocupado} onClick={aoMarcar}>
          <PackageCheck aria-hidden />
          Marcar Como Entregue
        </Button>
      </article>
    </li>
  );
}

const mensagemDoErro = (erro: unknown, padrao: string) => (erro instanceof ErroDeAcesso ? erro.message : padrao);

/** As entregas de quem entrou: a fazer (com "Marcar Como Entregue"), o contato do buffet e as já entregues. */
function MinhasEntregas({ membro, sair }: { membro: ContaDaEquipe; sair(): void }) {
  const { entregador } = useRepositorios();
  const consultas = useQueryClient();
  const painel = useQuery({ queryKey: ['entregador', membro.id], queryFn: () => entregador.painel(membro.id), retry: false });
  const [confirmando, setConfirmando] = useState<EntregaDoEntregador | null>(null);
  const [feito, setFeito] = useState('');
  const marcar = useMutation({
    mutationFn: (e: EntregaDoEntregador) => entregador.marcarComoEntregue(membro.id, e.id),
    onSuccess: (e) => setFeito(`Pedido ${numeroDoPedido(e.numero)} Marcado Como Entregue.`),
    // deu certo ou não, a lista é relida (o pedido pode ter mudado de mãos)
    onSettled: () => consultas.invalidateQueries({ queryKey: ['entregador', membro.id] }),
  });

  if (painel.isLoading) return <Carregando texto="Carregando As Entregas…" />;
  if (painel.isError || !painel.data) {
    // conta desativada ou sem acesso: o servidor recusa e só resta sair
    const recusa = painel.error instanceof ErroDeAcesso;
    return (
      <div className="mt-6 grid gap-3">
        <Alerta className="mb-0">{mensagemDoErro(painel.error, 'Não Foi Possível Carregar As Entregas.')}</Alerta>
        {recusa ? (
          <Button variant="outline" className="w-fit" onClick={sair}>
            Sair
          </Button>
        ) : (
          <Button variant="outline" className="w-fit" onClick={() => void painel.refetch()}>
            Tentar De Novo
          </Button>
        )}
      </div>
    );
  }

  const { entregas, contatoDoBuffet } = painel.data;
  const aFazer = entregas.filter((e) => e.situacaoDaEntrega !== 'Entregue');
  const feitas = entregas.filter((e) => e.situacaoDaEntrega === 'Entregue');

  return (
    <>
      <div className="mb-5 mt-6">
        <h1 className="text-[26px] font-semibold leading-tight">Minhas Entregas</h1>
        <p className="mt-1 break-words text-muted-foreground">{membro.nome}</p>
      </div>
      {feito && !marcar.isError && (
        <Alerta tipo="aviso">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            {feito}
          </span>
        </Alerta>
      )}
      {marcar.isError && <Alerta>{mensagemDoErro(marcar.error, 'Não Foi Possível Salvar. Tente De Novo.')}</Alerta>}

      <section aria-label="Entregas A Fazer">
        {aFazer.length === 0 ? (
          <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <PackageCheck className="h-6 w-6 text-primary-forte" aria-hidden />
            Nenhuma Entrega Atribuída A Você No Momento.
          </div>
        ) : (
          <ul className="grid gap-4">
            {aFazer.map((e) => (
              <CartaoDaEntrega key={e.id} entrega={e} ocupado={marcar.isPending} aoMarcar={() => (marcar.reset(), setFeito(''), setConfirmando(e))} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-contato-do-buffet" className="cartao mt-6 grid gap-2 p-4 text-sm">
        <h2 id="titulo-contato-do-buffet" className="sobretitulo">
          Contato Do Responsável Pelo Buffet
        </h2>
        <p className="text-[13px] text-muted-foreground">Para Quando O Cliente Não For Encontrado.</p>
        {contatoDoBuffet ? (
          <>
            <p className="break-words font-semibold">{contatoDoBuffet.nome}</p>
            <Contato telefone={contatoDoBuffet.telefone} de={contatoDoBuffet.nome} />
          </>
        ) : (
          <p className="font-semibold">Contato Não Configurado. Peça Ao Administrador Para Cadastrar Em Configurações.</p>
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
                  <span className="numeros font-semibold">{numeroDoPedido(e.numero)}</span> · {e.cliente.nome}
                </span>
                <span className="numeros text-[13px] text-muted-foreground">{e.entregaConfirmada ? `Entregue Em ${dataEHora(e.entregaConfirmada.em)}` : 'Entregue'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={!!confirmando} onOpenChange={(o) => !o && setConfirmando(null)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Marcar O Pedido {confirmando && numeroDoPedido(confirmando.numero)} Como Entregue?</DialogTitle>
            <DialogDescription>Confirme Só Depois De Entregar. O Horário E O Seu Nome Ficam Registrados.</DialogDescription>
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
              Confirmar Entrega
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** O acesso do entregador: e-mail ou usuário e a senha cadastrados pelo administrador em Equipe. */
function EntrarDoEntregador() {
  const { entrar } = useSessaoDaEquipe();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEntrando(true);
    try {
      await entrar(login, senha);
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'Não Foi Possível Entrar. Tente De Novo.'));
      setEntrando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Acesso Do Entregador">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        {erro && <Alerta>{erro}</Alerta>}
        <Campo rotulo="E-mail Ou Usuário" autoCapitalize="none" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} />
        <Campo rotulo="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <Button type="submit" size="lg" className="w-full" disabled={entrando}>
          Entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}

/**
 * `/entregador`: a tela própria do entregador, fora do ADM e da loja, pensada para o celular. Sem conta, mostra o
 * acesso; com conta de outro perfil, avisa que não há acesso (quem decide é `permissoes.ts`); com conta de entregador,
 * mostra só as entregas atribuídas a ela. Nada do ADM aparece aqui.
 */
export function AreaDoEntregador() {
  const { membro, carregando, sair } = useSessaoDaEquipe();
  const podeVer = !!membro && podeAcessar(membro.perfil, 'entregas-do-entregador');
  return (
    <>
      <header className="sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-xl items-center gap-3 px-4">
          <Logo altura={22} />
          <span className="min-w-0 truncate rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Entregas</span>
          {membro && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={sair} aria-label="Sair">
              <LogOut aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 pb-16">
        {carregando ? (
          <Carregando />
        ) : !membro ? (
          <EntrarDoEntregador />
        ) : !podeVer ? (
          <Alerta className="mt-8">Você Não Tem Acesso A Esta Área.</Alerta>
        ) : (
          <MinhasEntregas membro={membro} sair={sair} />
        )}
      </main>
    </>
  );
}
