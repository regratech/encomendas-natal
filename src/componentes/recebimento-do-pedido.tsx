import type { Endereco } from '@/dominio/contas';
import type { Pedido } from '@/dominio/pedidos';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { cn } from '@/lib/utils';

/**
 * O que o cliente informou sobre o recebimento: a preferência de horário (sempre escrita como preferência, nunca como
 * horário confirmado) e, se outra pessoa recebe, o nome e o contato dela. Pedidos antigos não têm nenhum dos dois:
 * nada aparece. `compacto`: uma linha para cada, para o cartão das Entregas.
 */
export function RecebimentoDoPedido({ pedido, compacto, className }: { pedido: Pick<Pedido, 'horarioParaReceber' | 'responsavelPeloRecebimento'>; compacto?: boolean; className?: string }) {
  const horario = pedido.horarioParaReceber;
  const responsavel = pedido.responsavelPeloRecebimento;
  if (!horario && !responsavel) return null;
  if (compacto) {
    return (
      <div className={cn('grid gap-0.5 text-[12px] text-muted-foreground', className)}>
        {horario && <p className="numeros truncate">Preferência De Horário: {rotuloDoHorario(horario)}</p>}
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
          <p className="sobretitulo">Horário Para Receber O Pedido</p>
          <p className="numeros">
            Preferência: <span className="font-semibold">{rotuloDoHorario(horario)}</span>
          </p>
        </div>
      )}
      {responsavel && (
        <div className="grid gap-1">
          <p className="sobretitulo">Responsável Pelo Recebimento</p>
          <p className="font-semibold">{responsavel.nome}</p>
          <p className="numeros text-muted-foreground">{responsavel.contato}</p>
        </div>
      )}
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
      {referencia && <p className="text-muted-foreground">Ponto De Referência: {referencia}</p>}
    </>
  );
}
