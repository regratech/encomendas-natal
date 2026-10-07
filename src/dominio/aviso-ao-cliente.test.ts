import { describe, expect, it } from 'vitest';
import { linkDeAcompanhar, linkDoAvisoAoCliente, mensagemDaSituacao } from './aviso-ao-cliente';

const pedido = { id: 'p-1', numero: 1, situacaoDaEntrega: 'Em transporte' as const, dados: { nomeCompleto: '  Ana Maria Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' } };

describe('aviso ao cliente no WhatsApp', () => {
  it('a mensagem usa o primeiro nome, o número do pedido e uma frase própria de cada situação', () => {
    expect(mensagemDaSituacao(pedido)).toBe('Olá, Ana! Sua encomenda #0001 saiu para entrega.');
    const frase = (situacaoDaEntrega: 'A preparar' | 'Em preparação' | 'Pronto' | 'Entregue') => mensagemDaSituacao({ ...pedido, numero: 12, situacaoDaEntrega });
    expect(frase('A preparar')).toBe('Olá, Ana! Sua encomenda #0012 foi recebida e está na fila de preparo.');
    expect(frase('Em preparação')).toBe('Olá, Ana! Sua encomenda #0012 está sendo preparada.');
    expect(frase('Pronto')).toBe('Olá, Ana! Sua encomenda #0012 está pronta.');
    expect(frase('Entregue')).toBe('Olá, Ana! Sua encomenda #0012 foi entregue.');
  });
  it('com o link de acompanhar, a mensagem termina com "Acompanhe: <link>"', () => {
    const link = linkDeAcompanhar('https://loja.exemplo', 'p-1');
    expect(link).toBe('https://loja.exemplo/acompanhar/p-1');
    expect(mensagemDaSituacao(pedido, link)).toBe('Olá, Ana! Sua encomenda #0001 saiu para entrega. Acompanhe: https://loja.exemplo/acompanhar/p-1');
  });
  it('o link do wa.me vai para o WhatsApp do cliente com a mensagem pronta', () => {
    const link = linkDoAvisoAoCliente(pedido, 'https://loja.exemplo');
    expect(link).toBe(
      `https://wa.me/5511987654321?text=${encodeURIComponent('Olá, Ana! Sua encomenda #0001 saiu para entrega. Acompanhe: https://loja.exemplo/acompanhar/p-1')}`,
    );
    expect(linkDoAvisoAoCliente({ ...pedido, dados: { ...pedido.dados, whatsapp: '123' } }, 'https://loja.exemplo')).toBeNull();
  });
});
