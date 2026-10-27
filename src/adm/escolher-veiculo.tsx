import { Car, Check, PackageOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useVeiculos } from '@/dados/consultas';
import { rotuloDoVeiculo, type Veiculo } from '@/dominio/veiculos';
import { cn } from '@/lib/utils';

const OPCAO =
  'flex w-full items-center gap-3 rounded-lg border border-border/80 bg-card px-3.5 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * "Qual veículo leva?": um toque escolhe (um veículo ou "Sem veículo", que vira `null`).
 * Fechar ou "Cancelar" não muda nada.
 */
export function EscolherVeiculo(props: { aberta: boolean; atual?: string; aoEscolher(veiculoId: string | null): void; aoCancelar(): void }) {
  const { aberta, atual, aoEscolher, aoCancelar } = props;
  const veiculos = useVeiculos();
  const lista = veiculos.data ?? [];
  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && aoCancelar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>Qual veículo leva?</DialogTitle>
          <DialogDescription>
            {lista.length === 0 && !veiculos.isLoading ? (
              <>
                Nenhum veículo cadastrado. Cadastre em{' '}
                <Link to="/adm/entregas?veiculos=1" onClick={aoCancelar} className="font-medium text-primary-forte underline-offset-4 hover:underline">
                  {/* padrão-dos-textos: manter (nome de tela) */}
                  Entregas › Veículos
                </Link>
                .
              </>
            ) : (
              'Toque no veículo da entrega.'
            )}
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {lista.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                aria-current={atual === v.id || undefined}
                className={cn(OPCAO, atual === v.id && 'border-primary bg-accent/60')}
                onClick={() => aoEscolher(v.id)}
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/70 text-primary-forte">
                  <Car className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{rotuloDoVeiculo(v)}</span>
                  {v.motorista && <span className="block truncate text-muted-foreground">{v.motorista}</span>}
                </span>
                {atual === v.id && <Check className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className={cn(OPCAO, 'border-dashed')} onClick={() => aoEscolher(null)}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                <PackageOpen className="h-4 w-4" aria-hidden />
              </span>
              <span className="font-semibold">Sem veículo</span>
            </button>
          </li>
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={aoCancelar}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Nome e placa do veículo do pedido; "Veículo excluído" se o id não existe mais; nada se o pedido não tem veículo. */
export function nomeDoVeiculo(veiculoId: string | undefined, veiculos: Veiculo[] | undefined): string | null {
  if (!veiculoId || !veiculos) return null;
  const v = veiculos.find((x) => x.id === veiculoId);
  return v ? rotuloDoVeiculo(v) : 'Veículo excluído';
}
