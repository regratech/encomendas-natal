import type { Endereco } from '@/dominio/contas';
import type { Pedido } from '@/dominio/pedidos';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { rotuloDoHorarioDaRetirada } from '@/dominio/retirada';
import { cn } from '@/lib/utils';

/**
 * O que o cliente informou sobre o recebimento: a preferência de horário (sempre escrita como preferência, nunca como
 * horário confirmado) e, se outra pessoa recebe, o nome e o contato dela. Na retirada (16/10/2026): o Horário da
 * Retirada (o dia e o horário escolhidos, ou "Combinar o Horário com o Buffet") e o Responsável pela Retirada. Pedidos
 * antigos não têm nenhum deles: nada aparece. `compacto`: uma linha para cada, para o cartão das Entregas.
 */
export function RecebimentoDoPedido({
  pedido,
  compacto,
  className,
}: {
  pedido: Pick<Pedido, 'horarioParaReceber' | 'responsavelPeloRecebimento' | 'responsavelPelaRetirada' | 'horarioDaRetirada'> & { entrega?: Pedido['entrega'] };
  compacto?: boolean;
  className?: string;
}) {
  const horario = pedido.horarioParaReceber;
  const responsavel = pedido.responsavelPeloRecebimento;
  const quemRetira = pedido.entrega?.tipo === 'retirada' ? pedido.responsavelPelaRetirada : undefined;
  if (quemRetira) return <RetiradaDoPedido quemRetira={quemRetira} horario={rotuloDoHorarioDaRetirada(pedido.horarioDaRetirada)} compacto={compacto} className={className} />;
  if (!horario && !responsavel) return null;
  if (compacto) {
    return (
      <div className={cn('grid gap-0.5 text-[12px] text-muted-foreground', className)}>
        {horario && <p className="numeros truncate">Preferência de Horário: {rotuloDoHorario(horario)}</p>}
        {responsavel && (
          <p className="truncate">
            Quem Recebe: {responsavel.nome} · <span className="numeros">{responsavel.contato}</span>
          </p>
        )}
      </div>
    );
  }
  return (
    <div className={cn('grid gap-3 text-sm', className)}>
      {horario && (
        <div className="grid gap-1">
          <p className="sobretitulo">Horário para Receber o Pedido</p>
          <p className="numeros">
            Preferência: <span className="font-semibold">{rotuloDoHorario(horario)}</span>
          </p>
        </div>
      )}
      {responsavel && (
        <div className="grid gap-1">
          <p className="sobretitulo">Responsável pelo Recebimento</p>
          <p className="font-semibold">{responsavel.nome}</p>
          <p className="numeros text-muted-foreground">{responsavel.contato}</p>
        </div>
      )}
    </div>
  );
}

/** A retirada do pedido: o horário (escolhido ou a combinar) e quem retira. */
function RetiradaDoPedido({ quemRetira, horario, compacto, className }: { quemRetira: { nome: string; contato: string }; horario: string; compacto?: boolean; className?: string }) {
  if (compacto) {
    return (
      <div className={cn('grid gap-0.5 text-[12px] text-muted-foreground', className)}>
        <p className="numeros truncate">Retirada: {horario}</p>
        <p className="truncate">
          Quem Retira: {quemRetira.nome} · <span className="numeros">{quemRetira.contato}</span>
        </p>
      </div>
    );
  }
  return (
    <div className={cn('grid gap-3 text-sm', className)}>
      <div className="grid gap-1">
        <p className="sobretitulo">Horário da Retirada</p>
        <p className="numeros font-semibold">{horario}</p>
      </div>
      <div className="grid gap-1">
        <p className="sobretitulo">Responsável pela Retirada</p>
        <p className="font-semibold">{quemRetira.nome}</p>
        <p className="numeros text-muted-foreground">{quemRetira.contato}</p>
      </div>
    </div>
  );
}

/** As linhas do endereço de entrega, com o ponto de referência quando o pedido tem um (o que o cliente digitou fica como digitou). */
export function LinhasDoEndereco({ endereco: e }: { endereco: Endereco }) {
  const referencia = e.referencia?.trim();
  return (
    <>
      <p>
        {e.logradouro}, {e.numero}
        {e.complemento ? `, ${e.complemento}` : ''}
      </p>
      <p className="numeros text-muted-foreground">
        {e.bairro} · {e.cidade}/{e.uf} · CEP {e.cep}
      </p>
      {referencia && <p className="text-muted-foreground">Ponto de Referência: {referencia}</p>}
    </>
  );
}
