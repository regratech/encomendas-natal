import { describe, expect, it } from 'vitest';
import {
  acharCupom,
  aplicarCupom,
  cupomParaGuardar,
  MENSAGEM_CUPOM_ESGOTADO,
  MENSAGEM_CUPOM_NAO_ENCONTRADO,
  MENSAGEM_CUPOM_VENCIDO,
  mensagemDoPedidoMinimo,
  normalizarCodigo,
  type Cupom,
} from './cupons';
import { totais, type ItemDoPedido } from './pedidos';

const AGORA = new Date('2026-11-04T15:00:00-03:00');
const cupom = (c: Partial<Cupom> = {}): Cupom => ({ id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0, ...c });

describe('o desconto do cupom (só nos produtos)', () => {
  it('porcentagem: a parte do subtotal dos produtos, em centavos', () => {
    expect(aplicarCupom(cupom(), 200, AGORA)).toEqual({ desconto: 20 });
    expect(aplicarCupom(cupom({ desconto: 15 }), 99.99, AGORA)).toEqual({ desconto: 15 });
  });

  it('valor fixo: o próprio valor', () => {
    expect(aplicarCupom(cupom({ tipo: 'valor', desconto: 25 }), 200, AGORA)).toEqual({ desconto: 25 });
  });

  it('o desconto nunca passa do subtotal dos produtos', () => {
    expect(aplicarCupom(cupom({ tipo: 'valor', desconto: 80 }), 50, AGORA)).toEqual({ desconto: 50 });
    expect(aplicarCupom(cupom({ desconto: 100 }), 50, AGORA)).toEqual({ desconto: 50 });
  });

  it('vale até o fim do dia de "Válido até" (no horário de São Paulo); depois, venceu', () => {
    expect(aplicarCupom(cupom({ validoAte: '2026-11-04' }), 100, AGORA)).toEqual({ desconto: 10 });
    expect(aplicarCupom(cupom({ validoAte: '2026-11-03' }), 100, AGORA)).toEqual({ recusa: MENSAGEM_CUPOM_VENCIDO });
    // 01:00 em Brasília do dia 5 ainda é dia 4 em UTC: vale o dia do buffet
    expect(aplicarCupom(cupom({ validoAte: '2026-11-04' }), 100, new Date('2026-11-05T01:00:00-03:00'))).toEqual({ recusa: MENSAGEM_CUPOM_VENCIDO });
  });

  it('abaixo do pedido mínimo: recusa com o valor mínimo', () => {
    // o valor em reais como as telas mostram (com o espaço que não quebra a linha depois do R$)
    const texto = `Este cupom vale para pedidos a partir de R$${String.fromCharCode(160)}150,00.`;
    expect(aplicarCupom(cupom({ pedidoMinimo: 150 }), 149.99, AGORA)).toEqual({ recusa: texto });
    expect(mensagemDoPedidoMinimo(150)).toBe(texto);
    expect(aplicarCupom(cupom({ pedidoMinimo: 150 }), 150, AGORA)).toEqual({ desconto: 15 });
  });

  it('limite de usos atingido: recusa', () => {
    expect(aplicarCupom(cupom({ limiteDeUsos: 3, usos: 2 }), 100, AGORA)).toEqual({ desconto: 10 });
    expect(aplicarCupom(cupom({ limiteDeUsos: 3, usos: 3 }), 100, AGORA)).toEqual({ recusa: MENSAGEM_CUPOM_ESGOTADO });
  });

  it('inativo ou inexistente: "Cupom não encontrado."', () => {
    expect(aplicarCupom(cupom({ ativo: false }), 100, AGORA)).toEqual({ recusa: MENSAGEM_CUPOM_NAO_ENCONTRADO });
    expect(aplicarCupom(undefined, 100, AGORA)).toEqual({ recusa: MENSAGEM_CUPOM_NAO_ENCONTRADO });
  });
});

describe('o código do cupom', () => {
  it('sem diferença de maiúsculas nem espaços', () => {
    expect(normalizarCodigo('  natal 10 ')).toBe('NATAL10');
    expect(acharCupom([cupom()], 'natal10')?.id).toBe('c1');
    expect(acharCupom([cupom()], '')).toBeUndefined();
  });
});

describe('o cupom para guardar', () => {
  it('guarda o código normalizado e confere desconto, porcentagem até 100, pedido mínimo e limite', () => {
    expect(cupomParaGuardar(cupom({ codigo: ' natal10 ' }), [])).toEqual({ cupom: cupom() });
    expect(cupomParaGuardar(cupom({ desconto: 0 }), [])).toEqual({ erro: 'Use um valor maior que zero.' });
    expect(cupomParaGuardar(cupom({ desconto: 101 }), [])).toHaveProperty('erro');
    expect(cupomParaGuardar(cupom({ tipo: 'valor', desconto: 101 }), [])).toHaveProperty('cupom');
    expect(cupomParaGuardar(cupom({ limiteDeUsos: 1.5 }), [])).toEqual({ erro: 'Use um número inteiro maior que zero.' });
    expect(cupomParaGuardar(cupom({ pedidoMinimo: -1 }), [])).toEqual({ erro: 'Use um valor maior que zero.' });
    expect(cupomParaGuardar(cupom({ validoAte: '04/11/2026' }), [])).toHaveProperty('erro');
  });

  it('o código é único (sem diferença de maiúsculas) e não fica vazio', () => {
    expect(cupomParaGuardar(cupom({ id: 'c2', codigo: 'Natal10' }), [cupom()])).toEqual({ erro: 'Já existe um cupom com esse código.' });
    expect(cupomParaGuardar(cupom({ id: 'c2', codigo: ' natal 10 ' }), [cupom()])).toEqual({ erro: 'Já existe um cupom com esse código.' });
    expect(cupomParaGuardar(cupom({ codigo: '  ' }), [])).toHaveProperty('erro');
    // o mesmo cupom, editado, continua com o código dele
    expect(cupomParaGuardar(cupom({ desconto: 12 }), [cupom()])).toHaveProperty('cupom');
  });

  it('os usos são sempre os guardados (a tela não muda a contagem); o cupom novo começa em zero', () => {
    expect(cupomParaGuardar(cupom({ usos: 0 }), [cupom({ usos: 7 })])).toEqual({ cupom: cupom({ usos: 7 }) });
    expect(cupomParaGuardar(cupom({ id: 'novo', usos: 9 }), [])).toEqual({ cupom: cupom({ id: 'novo', usos: 0 }) });
  });
});

describe('o total com o desconto', () => {
  const itens: ItemDoPedido[] = [{ produtoId: 'p', nome: 'P', modo: 'unidades', quantidade: 2, precoAplicado: 50, valor: 100 }];
  it('o desconto sai dos produtos; o frete entra inteiro', () => {
    const frete = { situacao: 'calculado' as const, valor: 20, calculadoEm: '' };
    expect(totais(itens, frete as never, 15)).toEqual({ subtotal: 100, total: 105 });
    expect(totais(itens, undefined, 15)).toEqual({ subtotal: 100, total: 85 });
  });
});
