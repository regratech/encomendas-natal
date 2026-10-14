import type { TipoDeVeiculo } from './entregadores';

/** Veículo da entrega, com o motorista que costuma levá-lo. */
export interface Veiculo {
  id: string;
  /** Moto ou carro (os cadastrados antes do tipo não têm: servem para os dois). */
  tipo?: TipoDeVeiculo;
  /** Nome ou modelo (ex.: "Fiorino branca"). */
  nome: string;
  /** Em maiúsculas. */
  placa: string;
  motorista: string;
  /** Com máscara, ex.: "(11) 91234-5678". */
  whatsappMotorista: string;
}

/** Placa em maiúsculas, sem espaços, com até 8 caracteres (cabe "ABC-1234" e "ABC1D23"). */
export function normalizarPlaca(v: string): string {
  return v.replace(/\s/g, '').toUpperCase().slice(0, 8);
}

/** Os veículos que servem para o tipo escolhido (os sem tipo servem para qualquer um); sem tipo, todos. */
export const veiculosDoTipo = (veiculos: readonly Veiculo[], tipo: TipoDeVeiculo | undefined) => (tipo ? veiculos.filter((v) => !v.tipo || v.tipo === tipo) : [...veiculos]);

/** "Fiorino · ABC1D23" (ou só o nome, sem placa). */
export function rotuloDoVeiculo(v: Pick<Veiculo, 'nome' | 'placa'>): string {
  return v.placa ? `${v.nome} · ${v.placa}` : v.nome;
}

/** O pedido com outro veículo: `null` tira o veículo; `undefined` deixa como está. */
export function comVeiculo<P extends { veiculoId?: string }>(p: P, veiculoId: string | null | undefined): P {
  if (veiculoId === undefined) return p;
  const { veiculoId: _antigo, ...sem } = p;
  return (veiculoId === null ? sem : { ...sem, veiculoId }) as P;
}
