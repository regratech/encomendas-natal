import type { Repositorios } from '@/dados/repositorios';
import type { NovoPedido, Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from './comprovante';

export const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
export const RECEITA_DO_LIMAO = 'torta-de-limao-e-merengue';
/** Os preparos da receita da torta de limão (índices dos blocos). */
export const ETAPA = { montagem: 0, base: 1, creme: 2, merengue: 3 };
/** Os insumos da Base doce (para 1 torta: 400 g × 1050 ÷ 1800 = 233,33 g de base → fator 0,58333). */
export const INSUMOS_DA_BASE = ['Farinha de trigo', 'Açúcar refinado', 'Sal refinado', 'Ovos', 'Manteiga sem sal'];
export const FATOR_DA_BASE = 1050 / 1800;

let conta = 0;
/** Um pedido de tortas de limão, já com o pagamento confirmado (entra na produção). */
export async function pedidoDeLimao(repos: Repositorios, unidades: number, extra: Partial<NovoPedido> = {}): Promise<Pedido> {
  return repos.pedidos.criar({
    contaId: `conta-${++conta}`,
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: unidades, precoAplicado: 100, valor: 100 * unidades }],
    subtotal: 100 * unidades,
    total: 100 * unidades,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Em preparação',
    dados: { nomeCompleto: 'Ana Souza Sigilosa', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    entrega: { tipo: 'retirada' },
    ...extra,
  });
}

let operacao = 0;
/** Põe saldo nos insumos (pelo nome), em gramas. */
export async function abastecer(repos: Repositorios, gramas: Record<string, number>) {
  const insumos = await repos.insumos.listar();
  for (const [nome, quantidade] of Object.entries(gramas)) {
    const insumo = insumos.find((i) => i.nome === nome);
    if (!insumo) throw new Error(`Insumo de teste não encontrado: ${nome}`);
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade, unidade: 'g', chaveDaOperacao: `abastecer-${++operacao}` });
  }
}

/** Saldo de um insumo, em gramas. */
export async function saldoEmGramas(repos: Repositorios, nome: string): Promise<number> {
  const insumo = (await repos.insumos.listar()).find((i) => i.nome === nome)!;
  return insumo.unidade === 'kg' ? insumo.saldo * 1000 : insumo.saldo;
}
