import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Car, Pencil, Phone, Trash2, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useVeiculos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { normalizarPlaca, type Veiculo } from '@/dominio/veiculos';

function FormularioVeiculo({ inicial, aoSalvar, aoCancelar, salvando }: { inicial?: Veiculo; aoSalvar(v: Veiculo): void; aoCancelar(): void; salvando: boolean }) {
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [placa, setPlaca] = useState(inicial?.placa ?? '');
  const [motorista, setMotorista] = useState(inicial?.motorista ?? '');
  const [whatsapp, setWhatsapp] = useState(inicial?.whatsappMotorista ?? '');
  const [erros, setErros] = useState<{ nome?: string; whatsapp?: string }>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const digitos = whatsapp.replace(/\D/g, '').length;
    const novos = {
      nome: nome.trim() ? undefined : 'Informe o Nome ou Modelo.',
      whatsapp: digitos === 0 || digitos >= 10 ? undefined : 'WhatsApp Incompleto.',
    };
    setErros(novos);
    if (novos.nome || novos.whatsapp) return;
    aoSalvar({
      id: inicial?.id ?? globalThis.crypto.randomUUID(),
      nome: nome.trim(),
      placa: normalizarPlaca(placa),
      motorista: motorista.trim(),
      whatsappMotorista: whatsapp,
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <Campo rotulo="Nome ou Modelo" value={nome} erro={erros.nome} placeholder="Ex.: Fiorino Branca" onChange={(e) => setNome(e.target.value)} />
      <Campo rotulo="Placa" value={placa} className="numeros uppercase" placeholder="ABC1D23" onChange={(e) => setPlaca(normalizarPlaca(e.target.value))} />
      <Campo rotulo="Motorista" value={motorista} onChange={(e) => setMotorista(e.target.value)} />
      <Campo
        rotulo="WhatsApp do Motorista"
        value={whatsapp}
        erro={erros.whatsapp}
        inputMode="tel"
        className="numeros"
        placeholder="(11) 91234-5678"
        onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={salvando}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Janela "Veículos" da página Entregas: o cadastro dos veículos com motorista (antes era a aba Veículos). */
export function JanelaDeVeiculos({ aberta, aoMudar }: { aberta: boolean; aoMudar(aberta: boolean): void }) {
  return (
    <Dialog open={aberta} onOpenChange={aoMudar}>
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>Veículos</DialogTitle>
        </DialogHeader>
        <Veiculos />
      </DialogContent>
    </Dialog>
  );
}

/** Veículos com motorista, para escolher qual leva cada pedido: cadastrar, editar e remover. */
function Veiculos() {
  const { veiculos } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useVeiculos();
  // `null` = fechado; `'novo'` = cadastro; senão, o veículo em edição.
  const [aberto, setAberto] = useState<Veiculo | 'novo' | null>(null);
  const [aRemover, setARemover] = useState<Veiculo | null>(null);
  const atualizar = () => void consultas.invalidateQueries({ queryKey: ['veiculos'] });
  const salvar = useMutation({ mutationFn: (v: Veiculo) => veiculos.salvar(v), onSuccess: atualizar });
  const remover = useMutation({ mutationFn: (id: string) => veiculos.remover(id), onSuccess: atualizar });

  return (
    <>
      <Button className="w-fit" onClick={() => (salvar.reset(), setAberto('novo'))}>
        Novo Veículo
      </Button>
      {(salvar.isError || remover.isError) && <Alerta>Não Foi Possível Salvar.</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.data?.length ? (
        <ul className="grid gap-3">
          {lista.data.map((v) => (
            <li key={v.id} className="cartao flex items-start gap-4 p-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent/60 text-primary-forte">
                <Car className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{v.nome}</p>
                {v.placa && <p className="numeros mt-0.5 w-fit rounded-sm border border-border/80 px-1.5 text-[12px] font-semibold tracking-wider">{v.placa}</p>}
                {v.motorista && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-muted-foreground">
                    <UserRound className="h-3.5 w-3.5" aria-hidden />
                    {v.motorista}
                  </p>
                )}
                {v.whatsappMotorista && (
                  <p className="numeros flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" aria-hidden />
                    {v.whatsappMotorista}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" aria-label={`Editar ${v.nome}`} onClick={() => (salvar.reset(), setAberto(v))}>
                  <Pencil aria-hidden />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Remover ${v.nome}`} onClick={() => setARemover(v)}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
          <Car className="h-6 w-6 text-primary-forte" aria-hidden />
          Nenhum Veículo Ainda.
        </div>
      )}

      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>{aberto === 'novo' ? 'Novo Veículo' : 'Editar Veículo'}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <FormularioVeiculo
              inicial={aberto === 'novo' ? undefined : aberto}
              salvando={salvar.isPending}
              aoCancelar={() => setAberto(null)}
              aoSalvar={(v) => salvar.mutate(v, { onSuccess: () => setAberto(null) })}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!aRemover} onOpenChange={(o) => !o && setARemover(null)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Remover {aRemover?.nome}?</DialogTitle>
            <DialogDescription>Os Pedidos que Já Usaram Este Veículo Continuam como Estão.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setARemover(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remover.isPending}
              onClick={() => aRemover && remover.mutate(aRemover.id, { onSuccess: () => setARemover(null) })}
            >
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
