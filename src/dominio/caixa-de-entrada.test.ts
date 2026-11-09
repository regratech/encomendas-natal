import { describe, expect, it } from 'vitest';
import {
  avisosParaOBuffet,
  caixaGuardada,
  comItemNovo,
  comLidas,
  linkDoItem,
  MAXIMO_DE_AVISOS,
  MAXIMO_DE_LIDAS,
  MAXIMO_NA_CAIXA,
  tituloDoItem,
  type AvisoDaPlataforma,
  type ItemDoBuffet,
} from './caixa-de-entrada';

const item = (n: number, mais: Partial<ItemDoBuffet> = {}): ItemDoBuffet => ({ id: `i${n}`, tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: `p${n}`, numero: n, ...mais });

describe('caixa de entrada: os itens do buffet', () => {
  it('os títulos sugeridos no desenho', () => {
    expect(tituloDoItem(item(5401))).toBe('Encomenda nova #5401');
    expect(tituloDoItem(item(5402, { tipo: 'pedido-cancelado' }))).toBe('Encomenda #5402 cancelada');
    expect(tituloDoItem({ id: 'x', tipo: 'produto-esgotado', em: '', produtoId: 'beef', produto: 'Beef Wellington' })).toBe('Beef Wellington esgotou');
  });

  it('cada item leva à encomenda ou ao produto no ADM', () => {
    expect(linkDoItem(item(5401, { pedidoId: 'abc' }))).toBe('/adm/pedidos/abc');
    expect(linkDoItem(item(5401, { tipo: 'pedido-cancelado', pedidoId: 'a b' }))).toBe('/adm/pedidos/a%20b');
    expect(linkDoItem({ id: 'x', tipo: 'produto-esgotado', em: '', produtoId: 'beef', produto: 'Beef' })).toBe('/adm/produtos/beef');
  });

  it('o mais novo vem primeiro e a caixa guarda no máximo os últimos 200', () => {
    let caixa = caixaGuardada(null);
    expect(caixa).toEqual({ itens: [], lidas: [] });
    for (let n = 1; n <= MAXIMO_NA_CAIXA + 5; n++) caixa = comItemNovo(caixa, item(n));
    expect(caixa.itens).toHaveLength(MAXIMO_NA_CAIXA);
    expect(caixa.itens[0].id).toBe(`i${MAXIMO_NA_CAIXA + 5}`);
    expect(caixa.itens.at(-1)!.id).toBe('i6');
  });

  it('um texto guardado estragado vale como caixa vazia', () => {
    expect(caixaGuardada('não é json')).toEqual({ itens: [], lidas: [] });
    expect(caixaGuardada('{"itens":3}')).toEqual({ itens: [], lidas: [] });
  });

  it('as lidas: sem repetir, as mais novas primeiro, até o máximo', () => {
    let caixa = comLidas(caixaGuardada(null), ['a', 'b']);
    caixa = comLidas(caixa, ['b', 'c']);
    expect(caixa.lidas).toEqual(['b', 'c', 'a']);
    const muitas = Array.from({ length: MAXIMO_DE_LIDAS + 10 }, (_, i) => `x${i}`);
    expect(comLidas(caixa, muitas).lidas).toHaveLength(MAXIMO_DE_LIDAS);
  });
});

describe('caixa de entrada: os avisos da plataforma', () => {
  const aviso = (id: string, para?: string[]): AvisoDaPlataforma => ({ id, tipo: 'aviso', titulo: id, texto: '', em: '2026-11-09T10:00:00.000Z', ...(para && { para }) });

  it('sem `para`, vale para todos os buffets; com `para`, só para os da lista', () => {
    const avisos = [aviso('todos'), aviso('so-b', ['b']), aviso('so-c', ['c'])];
    expect(avisosParaOBuffet(avisos, 'b').map((a) => a.id)).toEqual(['todos', 'so-b']);
  });

  it('o limite dos avisos guardados', () => {
    expect(MAXIMO_DE_AVISOS).toBe(200);
  });
});
