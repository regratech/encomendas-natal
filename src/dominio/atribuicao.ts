/**
 * Quem leva cada entrega (etapa 2): a modalidade e os dados dela, guardados no pedido (`atribuicao`). A atribuição a um
 * Entregador Particular é o que faz o pedido aparecer no acesso daquela pessoa (`/entregador`); as outras modalidades
 * são só registro. Pedidos antigos têm só `veiculoId` (sem `atribuicao`) e continuam mostrando o veículo como antes.
 *
 * REGRA PENDENTE (frete): nada aqui calcula frete. Falta a dona decidir como medir a distância, qual serviço de mapas
 * usar, os valores e as faixas, e se o valor muda entre carro, moto e aplicativo. Até lá o frete continua "A Combinar"
 * (como na sacola do cliente) e nenhuma tela mostra frete estimado como se fosse o valor final.
 */
import type { Endereco } from './contas';
import type { ContaDaEquipe } from './usuarios';
import type { ModoDeQuantidade, SituacaoDaEntrega } from './pedidos';
import type { HorarioParaReceber, ResponsavelPeloRecebimento } from './recebimento';
import { rotuloDoVeiculo, type Veiculo } from './veiculos';

export const MODALIDADES_DE_ENTREGA = ['entregador', 'aplicativo', 'carro', 'moto'] as const;
export type ModalidadeDeEntrega = (typeof MODALIDADES_DE_ENTREGA)[number];

export const NOME_DA_MODALIDADE: Record<ModalidadeDeEntrega, string> = {
  entregador: 'Entregador Particular',
  aplicativo: 'Serviço de Entrega por Aplicativo',
  carro: 'Carro do Próprio Buffet',
  moto: 'Moto do Próprio Buffet',
};

/** Os aplicativos da lista; "Outro" abre o campo para escrever o nome. Nenhum deles é integrado ao sistema. */
export const APLICATIVOS_DE_ENTREGA = ['Uber', '99'] as const;
export const MAXIMO_DAS_OBSERVACOES_DA_ENTREGA = 200;

/**
 * A atribuição guardada no pedido. No carro e na moto do buffet, o veículo (com o motorista) continua em
 * `pedido.veiculoId`, o mesmo campo de sempre.
 */
export type AtribuicaoDaEntrega =
  | { modalidade: 'entregador'; entregadorId: string }
  | { modalidade: 'aplicativo'; aplicativo: string; observacoes?: string }
  | { modalidade: 'carro' | 'moto' };

/**
 * O que o administrador escolhe na janela "Quem Leva A Entrega?"; `null` tira a atribuição (e o veículo). No carro e na
 * moto, `veiculoId`: `null` tira o veículo e `undefined` deixa o que o pedido já tem.
 */
export type NovaAtribuicao = (AtribuicaoDaEntrega & { veiculoId?: string | null }) | null;

/** O registro da entrega feita pelo entregador: quando e quem. */
export interface EntregaConfirmada {
  em: string;
  porId: string;
  porNome: string;
}

/**
 * O contato do responsável pelo buffet (Configurações), para o entregador chamar quando não encontra o cliente. Pode ter
 * mais de um telefone: o primeiro é o Principal e os outros são Reserva, na ordem em que o administrador deixou.
 */
export interface ContatoDoBuffet {
  nome: string;
  /** Os telefones com máscara; pelo menos um. */
  telefones: string[];
}

/** Quantos telefones o contato do buffet pode ter (o principal e os de reserva). */
export const MAXIMO_DE_TELEFONES_DO_BUFFET = 5;

/**
 * O contato como foi guardado, no formato de hoje: o guardado antes (`{ nome, telefone }`, um telefone só) vira a lista
 * de um telefone. `null` quando não há contato.
 */
export function contatoDoBuffetLido(guardado: unknown): ContatoDoBuffet | null {
  if (!guardado || typeof guardado !== 'object') return null;
  const g = guardado as { nome?: unknown; telefone?: unknown; telefones?: unknown };
  const nome = typeof g.nome === 'string' ? g.nome : '';
  const telefones = Array.isArray(g.telefones)
    ? g.telefones.filter((t): t is string => typeof t === 'string' && t.trim() !== '')
    : typeof g.telefone === 'string' && g.telefone.trim()
      ? [g.telefone]
      : [];
  if (!nome && !telefones.length) return null;
  return { nome, telefones };
}

/**
 * Uma entrega como o entregador recebe: só o necessário para entregar. Sem valores, sem pagamento, sem e-mail do
 * cliente. Depois de entregue, o endereço, os contatos e os itens não vêm mais.
 */
export interface EntregaDoEntregador {
  id: string;
  numero: number;
  situacaoDaEntrega: SituacaoDaEntrega;
  cliente: { nome: string; contato?: string };
  endereco?: Endereco;
  horarioParaReceber?: HorarioParaReceber;
  responsavelPeloRecebimento?: ResponsavelPeloRecebimento;
  itens?: { nome: string; modo: ModoDeQuantidade; quantidade: number }[];
  entregaConfirmada?: Pick<EntregaConfirmada, 'em' | 'porNome'>;
}

/** O que a tela do entregador recebe de uma vez: as entregas dele e o contato do buffet (`null` = não configurado). */
export interface PainelDoEntregador {
  entregas: EntregaDoEntregador[];
  contatoDoBuffet: ContatoDoBuffet | null;
}

export const MENSAGEM_ENTREGA_DE_OUTRO = 'Este Pedido Não Está Atribuído a Você.';

/** A modalidade usa o cadastro de veículos? (sem atribuição, o pedido antigo também usa) */
export const usaVeiculo = (a: Pick<AtribuicaoDaEntrega, 'modalidade'> | undefined) => !a || a.modalidade === 'carro' || a.modalidade === 'moto';

/**
 * A atribuição num texto para o cartão, o detalhe e a comanda: "Entregador Particular · João", "Aplicativo · Uber ·
 * Código 123", "Moto Do Próprio Buffet · CG · ABC1D23". Sem atribuição, `null` (o pedido antigo mostra só o veículo).
 */
export function rotuloDaAtribuicao(
  pedido: { atribuicao?: AtribuicaoDaEntrega; veiculoId?: string },
  veiculos: readonly Veiculo[] | undefined,
  equipe: readonly Pick<ContaDaEquipe, 'id' | 'nome' | 'ativo'>[] | undefined,
): string | null {
  const a = pedido.atribuicao;
  if (!a) return null;
  if (a.modalidade === 'entregador') {
    const quem = equipe?.find((m) => m.id === a.entregadorId);
    const nome = !equipe ? '…' : !quem ? 'Entregador Removido' : quem.ativo ? quem.nome : `${quem.nome} (Desativado)`;
    return `${NOME_DA_MODALIDADE.entregador} · ${nome}`;
  }
  if (a.modalidade === 'aplicativo') return ['Aplicativo', a.aplicativo, a.observacoes].filter(Boolean).join(' · ');
  const veiculo = pedido.veiculoId && veiculos ? veiculos.find((v) => v.id === pedido.veiculoId) : undefined;
  const nome = !pedido.veiculoId ? null : !veiculos ? '…' : veiculo ? rotuloDoVeiculo(veiculo) : 'Veículo Removido';
  return [NOME_DA_MODALIDADE[a.modalidade], nome].filter(Boolean).join(' · ');
}
