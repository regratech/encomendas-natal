import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA as e, PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { comComprovante, comPagamento, podeMudarEntrega, rotuloDoPagamentoAoCliente, grupoDoPedido, GRUPOS_DE_PEDIDOS, montarItem, numeroDoPedido, rotuloDaQuantidade, totais, type Pedido } from './pedidos';

const alho = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Torta Mousse de Alho Poró')!;

describe('pedidos', () => {
  it('numera com 4 dígitos', () => expect(numeroDoPedido(7)).toBe('#0007'));
  it('item por unidades usa o valor unitário', () => {
    expect(montarItem(alho, e, 'unidades', 2)).toMatchObject({ precoAplicado: 164.4, valor: 328.8, modo: 'unidades' });
  });
  it('item por pessoas usa o valor por pessoa', () => {
    expect(montarItem(alho, e, 'pessoas', 30)).toMatchObject({ precoAplicado: 16.44, valor: 493.2 });
  });
  it('total = subtotal (entrega a combinar fica fora)', () => {
    const itens = [montarItem(alho, e, 'unidades', 1), montarItem(alho, e, 'pessoas', 10)];
    expect(totais(itens)).toEqual({ subtotal: 328.8, total: 328.8 });
  });
  it('rótulos de quantidade', () => {
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 1 })).toBe('1 unidade');
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 3 })).toBe('3 unidades');
    expect(rotuloDaQuantidade({ modo: 'pessoas', quantidade: 30 })).toBe('30 pessoas');
  });
  it('comprovante muda só o pagamento para "Comprovante enviado"', () => {
    const base = { situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar' } as Pedido;
    const c = { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:', enviadoEm: '2026-12-01T10:00:00Z' };
    expect(comComprovante(base, c)).toMatchObject({ situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar', comprovante: c });
    expect(() => comComprovante({ ...base, situacaoDoPagamento: 'Em análise' }, c)).toThrow('O pagamento já está em análise.');
    expect(() => comComprovante({ ...base, situacaoDoPagamento: 'Confirmado' }, c)).toThrow('O pagamento deste pedido já foi confirmado.');
  });
  it('agrupa o pedido pelo pagamento e pela entrega', () => {
    expect(GRUPOS_DE_PEDIDOS).toEqual(['Aguardando pagamento', 'Pagamento feito', 'Em transporte', 'Finalizado']);
    const g = (situacaoDoPagamento: Pedido['situacaoDoPagamento'], situacaoDaEntrega: Pedido['situacaoDaEntrega']) => grupoDoPedido({ situacaoDoPagamento, situacaoDaEntrega });
    expect(g('Aguardando pagamento', 'A preparar')).toBe('Aguardando pagamento');
    expect(g('Comprovante enviado', 'Em preparação')).toBe('Aguardando pagamento');
    expect(g('Confirmado', 'Pronto')).toBe('Pagamento feito');
    expect(g('Confirmado', 'Em transporte')).toBe('Em transporte');
    expect(g('Aguardando pagamento', 'Em transporte')).toBe('Em transporte');
    expect(g('Confirmado', 'Entregue')).toBe('Finalizado');
    expect(g('Aguardando pagamento', 'Entregue')).toBe('Finalizado');
  });
});

describe('preparo só depois do pagamento confirmado', () => {
  const base = { situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar' } as Pedido;
  it('antes de confirmar, o pedido não sai de "A preparar"; depois, anda livre', () => {
    expect(podeMudarEntrega(base, 'Em preparação')).toBe(false);
    expect(podeMudarEntrega(base, 'Entregue')).toBe(false);
    expect(podeMudarEntrega(base, 'A preparar')).toBe(true);
    expect(podeMudarEntrega({ ...base, situacaoDoPagamento: 'Confirmado' }, 'Pronto')).toBe(true);
    // pedido antigo já adiantado continua andando
    expect(podeMudarEntrega({ ...base, situacaoDaEntrega: 'Pronto' }, 'Em transporte')).toBe(true);
  });
  it('confirmar o pagamento leva o pedido "A preparar" para "Em preparação"; nas outras situações a entrega fica', () => {
    expect(comPagamento(base, 'Confirmado')).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(comPagamento({ ...base, situacaoDaEntrega: 'Pronto' }, 'Confirmado').situacaoDaEntrega).toBe('Pronto');
    expect(comPagamento(base, 'Em análise')).toMatchObject({ situacaoDoPagamento: 'Em análise', situacaoDaEntrega: 'A preparar' });
  });
  it('o cliente lê "Pagamento Em Análise" ou "Pagamento Confirmado, Em Preparo" (sem travessão)', () => {
    expect(rotuloDoPagamentoAoCliente('Comprovante enviado')).toBe('Pagamento Em Análise');
    expect(rotuloDoPagamentoAoCliente('Em análise')).toBe('Pagamento Em Análise');
    expect(rotuloDoPagamentoAoCliente('Confirmado')).toBe('Pagamento Confirmado, Em Preparo');
    expect(rotuloDoPagamentoAoCliente('Aguardando pagamento')).toBe('Aguardando Pagamento');
  });
});
