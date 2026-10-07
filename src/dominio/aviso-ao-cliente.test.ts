import { describe, expect, it } from 'vitest';
import { linkDeAcompanhar, linkDeContatoComCliente } from './aviso-ao-cliente';

describe('contato com o cliente', () => {
  it('o link de acompanhar aponta para /acompanhar/<id>', () => {
    expect(linkDeAcompanhar('https://loja.exemplo', 'p-1')).toBe('https://loja.exemplo/acompanhar/p-1');
  });
  it('"Entrar em contato" abre a conversa com o WhatsApp do cliente, sem mensagem pronta', () => {
    expect(linkDeContatoComCliente('(11) 98765-4321')).toBe('https://wa.me/5511987654321');
    expect(linkDeContatoComCliente('5511987654321')).toBe('https://wa.me/5511987654321');
  });
  it('sem número que sirva, não há link', () => {
    expect(linkDeContatoComCliente('123')).toBeNull();
    expect(linkDeContatoComCliente('')).toBeNull();
  });
});
