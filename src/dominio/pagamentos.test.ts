import { describe, expect, it } from 'vitest';
import { FORMAS_DE_PAGAMENTO, linkDoWhatsApp, mensagemOutraForma } from './pagamentos';

describe('pagamentos', () => {
  it('só o PIX está ativo', () => {
    expect(FORMAS_DE_PAGAMENTO.filter((f) => f.ativa).map((f) => f.id)).toEqual(['pix']);
  });
  it('mensagem do WhatsApp com pedido e valor', () => {
    expect(mensagemOutraForma('#0001', 328.8).replace(/\s/g, ' ')).toBe(
      'Olá! Gostaria de finalizar minha encomenda #0001 no valor de R$ 328,80 e gostaria de utilizar outra forma de pagamento.',
    );
  });
  it('mensagem sem número de pedido', () => {
    expect(mensagemOutraForma('', 10).replace(/\s/g, ' ')).toBe('Olá! Gostaria de finalizar minha encomenda no valor de R$ 10,00 e gostaria de utilizar outra forma de pagamento.');
  });
  it('link do WhatsApp com DDI 55', () => {
    expect(linkDoWhatsApp('(11) 98765-4321', 'oi')).toBe('https://wa.me/5511987654321?text=oi');
    expect(linkDoWhatsApp('5511987654321', 'oi')).toBe('https://wa.me/5511987654321?text=oi');
    expect(linkDoWhatsApp('123', 'oi')).toBeNull();
  });
});
