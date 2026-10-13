import type { EntregaDoPedido } from './agenda';
import type { DadosPessoais, Endereco } from './contas';
import { arredondar } from './dinheiro';
import type { FormaDePagamentoId } from './pagamentos';
import { valorPorPessoa, valorUnitario } from './precificacao';
import type { Embalagem, Produto } from './produtos';

export type ModoDeQuantidade = 'unidades' | 'pessoas';

export const SITUACOES_DA_ENTREGA = ['A preparar', 'Em preparação', 'Pronto', 'Em transporte', 'Entregue'] as const;
export type SituacaoDaEntrega = (typeof SITUACOES_DA_ENTREGA)[number];

export const SITUACOES_DO_PAGAMENTO = ['Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado'] as const;
export type SituacaoDoPagamento = (typeof SITUACOES_DO_PAGAMENTO)[number];

export interface ItemDoPedido {
  produtoId: string;
  nome: string;
  modo: ModoDeQuantidade;
  quantidade: number;
  precoAplicado: number;
  valor: number;
}

export interface Comprovante {
  nomeDoArquivo: string;
  tipo: string;
  conteudo: string; // dataURL
  enviadoEm: string;
}

export interface Pedido {
  id: string;
  numero: number;
  contaId: string;
  criadoEm: string;
  itens: ItemDoPedido[];
  subtotal: number;
  total: number;
  formaDePagamento: FormaDePagamentoId;
  situacaoDoPagamento: SituacaoDoPagamento;
  situacaoDaEntrega: SituacaoDaEntrega;
  dados: DadosPessoais;
  /** Só quando o cliente recebe em casa (na retirada no local não há). */
  endereco?: Endereco;
  /** Receber em casa ou retirar, com a data e o horário escolhidos; pedidos antigos não têm. */
  entrega?: EntregaDoPedido;
  comprovante?: Comprovante;
  /** O que o cliente escreveu no pagamento ("sem castanhas"); sem o campo, não escreveu nada. */
  observacoes?: string;
  /** Quando o ADM mandou o pedido para a lixeira; sem o campo, o pedido está ativo. */
  excluidoEm?: string;
  /** Veículo que leva o pedido (escolhido ao ir para "Em transporte"); pode apontar para um veículo já removido. */
  veiculoId?: string;
}

export type NovoPedido = Omit<Pedido, 'id' | 'numero' | 'criadoEm'>;

export const MAXIMO_DAS_OBSERVACOES = 300;

/** Observações sem espaços nas pontas e com no máximo 300 caracteres; vazias viram `undefined` (o pedido não guarda o campo). */
export function observacoesLimpas(texto: string): string | undefined {
  const limpo = texto.trim().slice(0, MAXIMO_DAS_OBSERVACOES).trim();
  return limpo || undefined;
}

export const TAMANHO_MAXIMO_DO_COMPROVANTE = 2 * 1024 * 1024;
export const TIPOS_DO_COMPROVANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const GRUPOS_DE_PEDIDOS = ['Aguardando pagamento', 'Pagamento feito', 'Em transporte', 'Finalizado'] as const;
export type GrupoDePedidos = (typeof GRUPOS_DE_PEDIDOS)[number];

/** Em que grupo o pedido aparece: a entrega manda; sem entrega em curso, vale o pagamento. */
export function grupoDoPedido(p: Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'>): GrupoDePedidos {
  if (p.situacaoDaEntrega === 'Entregue') return 'Finalizado';
  if (p.situacaoDaEntrega === 'Em transporte') return 'Em transporte';
  return p.situacaoDoPagamento === 'Confirmado' ? 'Pagamento feito' : 'Aguardando pagamento';
}

export function numeroDoPedido(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}

export function montarItem(p: Produto, e: Embalagem | undefined, modo: ModoDeQuantidade, quantidade: number): ItemDoPedido {
  const precoAplicado = arredondar(modo === 'unidades' ? valorUnitario(p, e) : valorPorPessoa(p, e));
  return { produtoId: p.id, nome: p.nome, modo, quantidade, precoAplicado, valor: arredondar(precoAplicado * quantidade) };
}

export function totais(itens: ItemDoPedido[]): { subtotal: number; total: number } {
  const subtotal = arredondar(itens.reduce((soma, i) => soma + i.valor, 0));
  // REGRA PENDENTE: a taxa de entrega ("a combinar") não entra no total.
  return { subtotal, total: subtotal };
}

export function rotuloDaQuantidade(item: Pick<ItemDoPedido, 'modo' | 'quantidade'>): string {
  if (item.modo === 'pessoas') return `${item.quantidade} pessoas`;
  return `${item.quantidade} ${item.quantidade === 1 ? 'unidade' : 'unidades'}`;
}

export function comComprovante(pedido: Pedido, c: Comprovante): Pedido {
  if (pedido.situacaoDoPagamento !== 'Aguardando pagamento' && pedido.situacaoDoPagamento !== 'Comprovante enviado') {
    throw new Error(
      pedido.situacaoDoPagamento === 'Confirmado' ? 'O pagamento deste pedido já foi confirmado.' : 'O pagamento já está em análise.',
    );
  }
  return { ...pedido, comprovante: c, situacaoDoPagamento: 'Comprovante enviado' };
}

/** Mensagem curta quando o pedido tenta sair de "A preparar" antes do pagamento confirmado. */
export const MENSAGEM_AGUARDANDO_CONFIRMACAO = 'Aguardando confirmação do pagamento.';
/** O pedido por PIX só nasce com o comprovante (decisão da dona de 07/10/2026). */
export const MENSAGEM_PIX_SEM_COMPROVANTE = 'Anexe o comprovante do PIX para confirmar.';

/** O preparo só começa com o pagamento confirmado: antes disso o pedido não sai de "A preparar". */
export function podeMudarEntrega(p: Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'>, nova: SituacaoDaEntrega): boolean {
  return p.situacaoDaEntrega !== 'A preparar' || nova === 'A preparar' || p.situacaoDoPagamento === 'Confirmado';
}

/** Troca a situação do pagamento; ao confirmar, um pedido ainda "A preparar" vai para "Em preparação". */
export function comPagamento(p: Pedido, situacao: SituacaoDoPagamento): Pedido {
  const comecaPreparo = situacao === 'Confirmado' && p.situacaoDaEntrega === 'A preparar';
  return { ...p, situacaoDoPagamento: situacao, ...(comecaPreparo && { situacaoDaEntrega: 'Em preparação' as const }) };
}

/** Como o cliente lê o pagamento: em análise (com ou sem comprovante) ou confirmado, já em preparo. */
export function rotuloDoPagamentoAoCliente(s: SituacaoDoPagamento): string {
  if (s === 'Confirmado') return 'Pagamento confirmado — em preparo';
  if (s === 'Aguardando pagamento') return 'Aguardando pagamento';
  return 'Pagamento em análise';
}
