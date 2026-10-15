/**
 * Quem leva cada entrega (etapa 2): a modalidade e os dados dela, guardados no pedido (`atribuicao`). São duas:
 * Entregador Particular (uma pessoa do cadastro de Entregadores, do buffet ou de fora, com o tipo de veículo, Moto ou
 * Carro, e, se quiser, um veículo do cadastro desse tipo) e Serviço de Entrega (Uber, 99 ou outro, só como registro).
 * A atribuição a um entregador com acesso é o que faz o pedido aparecer na tela dele (`/entregador`).
 *
 * Dados de antes: o pedido só com `veiculoId` (sem `atribuicao`) continua mostrando o veículo; o "Carro do Próprio
 * Buffet" e a "Moto do Próprio Buffet" (`{ modalidade: 'carro' | 'moto' }`) são lidos como Entregador Particular com
 * aquele tipo de veículo (`atribuicaoLida`), sem mudar o que está guardado.
 *
 * REGRA PENDENTE (frete): nada aqui calcula frete. Falta a dona decidir como medir a distância, qual serviço de mapas
 * usar, os valores e as faixas, e se o valor muda entre carro, moto e aplicativo. Até lá o frete continua "A Combinar"
 * (como na sacola do cliente) e nenhuma tela mostra frete estimado como se fosse o valor final.
 */
import type { Endereco } from './contas';
import { NOME_DO_TIPO_DE_VEICULO, type Entregador, type TipoDeVeiculo } from './entregadores';
import type { ModoDeQuantidade, SituacaoDaEntrega } from './pedidos';
import type { HorarioParaReceber, ResponsavelPeloRecebimento } from './recebimento';
import { rotuloDoVeiculo, type Veiculo } from './veiculos';

export const MODALIDADES_DE_ENTREGA = ['entregador', 'aplicativo'] as const;
export type ModalidadeDeEntrega = (typeof MODALIDADES_DE_ENTREGA)[number];

export const NOME_DA_MODALIDADE: Record<ModalidadeDeEntrega, string> = {
  entregador: 'Entregador Particular',
  aplicativo: 'Serviço de Entrega',
};

/** Os aplicativos da lista; "Outro" abre o campo para escrever o nome. Nenhum deles é integrado ao sistema. */
export const APLICATIVOS_DE_ENTREGA = ['Uber', '99'] as const;
export const MAXIMO_DAS_OBSERVACOES_DA_ENTREGA = 200;

/**
 * A atribuição como as telas usam. No Entregador Particular, o veículo do cadastro (quando escolhido) fica em
 * `pedido.veiculoId`, o mesmo campo de sempre. `entregadorId` só falta nos pedidos de antes, do carro ou da moto do
 * buffet; `tipoDeVeiculo` só falta nas atribuições de antes do tipo.
 */
export type AtribuicaoDaEntrega =
  | { modalidade: 'entregador'; entregadorId?: string; tipoDeVeiculo?: TipoDeVeiculo }
  | { modalidade: 'aplicativo'; aplicativo: string; observacoes?: string };

/** O que pode estar guardado no pedido: a de hoje e o carro ou a moto do buffet de antes. */
export type AtribuicaoGuardada = AtribuicaoDaEntrega | { modalidade: 'carro' | 'moto' };

/** A atribuição guardada no formato de hoje: o carro e a moto do buffet viram Entregador Particular com aquele tipo. */
export function atribuicaoLida(a: AtribuicaoGuardada | undefined): AtribuicaoDaEntrega | undefined {
  if (!a) return undefined;
  if (a.modalidade === 'carro' || a.modalidade === 'moto') return { modalidade: 'entregador', tipoDeVeiculo: a.modalidade };
  return a as AtribuicaoDaEntrega;
}

/**
 * O que o administrador escolhe na janela "Quem Leva a Entrega?"; `null` tira a atribuição (e o veículo). No
 * Entregador Particular, `tipoDeVeiculo` é Moto ou Carro (a janela sempre pede) e `veiculoId`: `null` tira o veículo e
 * `undefined` deixa o que o pedido já tem.
 */
export type NovaAtribuicao =
  | { modalidade: 'entregador'; entregadorId: string; tipoDeVeiculo?: TipoDeVeiculo; veiculoId?: string | null }
  | { modalidade: 'aplicativo'; aplicativo: string; observacoes?: string }
  | null;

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

/**
 * O que a tela do entregador recebe de uma vez: as entregas dele, o contato do buffet (`null` = não configurado) e a
 * identificação do buffet para o topo da tela (o nome de Configurações e o logo, quando há), vinda do servidor para a
 * sessão de quem entrou.
 */
export interface PainelDoEntregador {
  entregas: EntregaDoEntregador[];
  contatoDoBuffet: ContatoDoBuffet | null;
  buffet: IdentificacaoDoBuffet;
}

/** O nome do buffet (vazio = não configurado) e os dados do logo (sem o campo = sem logo). */
export interface IdentificacaoDoBuffet {
  nome: string;
  logo?: { tipo: string; versao: string };
}

export const MENSAGEM_ENTREGA_DE_OUTRO = 'Este Pedido Não Está Atribuído a Você.';

/** O cartão das Entregas mostra o veículo? Sem atribuição (pedido de antes) e no Entregador Particular. */
export const usaVeiculo = (a: AtribuicaoGuardada | undefined) => !a || atribuicaoLida(a)?.modalidade === 'entregador';

/**
 * Ao ir para "Em Transporte", pergunta o veículo? Só como antes: sem atribuição e no carro ou na moto do buffet de antes
 * (o Entregador Particular de hoje escolhe o veículo na própria atribuição, se quiser).
 */
export const perguntaVeiculo = (a: AtribuicaoGuardada | undefined) => !a || a.modalidade === 'carro' || a.modalidade === 'moto';

/**
 * A atribuição num texto para o cartão, o detalhe e a comanda: "Entregador Particular · João · Moto · CG · ABC1D23",
 * "Serviço de Entrega · Uber · Código 123". Sem atribuição, `null` (o pedido antigo mostra só o veículo).
 */
export function rotuloDaAtribuicao(
  pedido: { atribuicao?: AtribuicaoGuardada; veiculoId?: string },
  veiculos: readonly Veiculo[] | undefined,
  entregadores: readonly Pick<Entregador, 'id' | 'nome' | 'ativo'>[] | undefined,
): string | null {
  const a = atribuicaoLida(pedido.atribuicao);
  if (!a) return null;
  if (a.modalidade === 'aplicativo') return [NOME_DA_MODALIDADE.aplicativo, a.aplicativo, a.observacoes].filter(Boolean).join(' · ');
  let quem: string | null = null;
  if (a.entregadorId) {
    const achado = entregadores?.find((m) => m.id === a.entregadorId);
    quem = !entregadores ? '…' : !achado ? 'Entregador Removido' : achado.ativo ? achado.nome : `${achado.nome} (Desativado)`;
  }
  const veiculo = pedido.veiculoId && veiculos ? veiculos.find((v) => v.id === pedido.veiculoId) : undefined;
  const nomeDoVeiculo = !pedido.veiculoId ? null : !veiculos ? '…' : veiculo ? rotuloDoVeiculo(veiculo) : 'Veículo Removido';
  return [NOME_DA_MODALIDADE.entregador, quem, a.tipoDeVeiculo && NOME_DO_TIPO_DE_VEICULO[a.tipoDeVeiculo], nomeDoVeiculo].filter(Boolean).join(' · ');
}
