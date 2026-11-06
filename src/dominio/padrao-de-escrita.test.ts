import { describe, expect, it } from 'vitest';
import { noPadraoDeEscrita } from './padrao-de-escrita';

describe('noPadraoDeEscrita (o padrão de escrita da dona nos textos que entram da planilha)', () => {
  it('só a primeira letra maiúscula: as palavras comuns vão para minúscula, com os acentos', () => {
    expect(noPadraoDeEscrita('Farinha De Trigo')).toBe('Farinha de trigo');
    expect(noPadraoDeEscrita('FARINHA DE TRIGO')).toBe('Farinha de trigo');
    expect(noPadraoDeEscrita('BEBIDAS NÃO ALC')).toBe('Bebidas não alc');
    expect(noPadraoDeEscrita('LATICÍNIOS')).toBe('Laticínios');
    expect(noPadraoDeEscrita('Pão De Açúcar Orgânico')).toBe('Pão de açúcar orgânico');
    expect(noPadraoDeEscrita('chás variados')).toBe('Chás variados');
  });

  it('marcas, nomes próprios, lugares e variedades que a dona escolheu ficam com maiúscula', () => {
    expect(noPadraoDeEscrita('Queijo Pepper Jack')).toBe('Queijo pepper Jack');
    expect(noPadraoDeEscrita('QUEIJO PEPPER JACK')).toBe('Queijo pepper Jack');
    expect(noPadraoDeEscrita('Queijo Grana Padano')).toBe('Queijo Grana Padano');
    expect(noPadraoDeEscrita('Batata Argentina')).toBe('Batata Argentina');
    expect(noPadraoDeEscrita('Cogumelo Porto Belo')).toBe('Cogumelo Porto Belo');
    expect(noPadraoDeEscrita('Bife Ancho Seleção 200g (Wessel)')).toBe('Bife ancho Seleção 200g (Wessel)');
    expect(noPadraoDeEscrita('Vinho Branco Anduco Chardonnay 2020, Argentina')).toBe('Vinho branco Anduco Chardonnay 2020, Argentina');
    expect(noPadraoDeEscrita('Torta De Frango 1,6 KG Biscoito Fino')).toBe('Torta de frango 1,6 KG Biscoito Fino');
    expect(noPadraoDeEscrita('Petit Four Biscoito Amareto 500g')).toBe('Petit four biscoito amareto 500g');
    expect(noPadraoDeEscrita('LEITE CONDENSADO NESTLÉ')).toBe('Leite condensado Nestlé');
    expect(noPadraoDeEscrita('Chocolate Sonho De Valsa')).toBe('Chocolate Sonho de Valsa');
    expect(noPadraoDeEscrita('Linguiça Sicao')).toBe('Linguiça Sicao');
    expect(noPadraoDeEscrita('Licor Stock Curaçao Blue 720ml')).toBe('Licor Stock Curaçao blue 720ml');
  });

  it('siglas e unidades como na conversão dos dados: "Kg" vira "kg"; sigla em maiúsculas e letra de tamanho ficam', () => {
    expect(noPadraoDeEscrita('Gelo Seco Kg')).toBe('Gelo seco kg');
    expect(noPadraoDeEscrita('GELO SECO KG')).toBe('Gelo seco kg');
    expect(noPadraoDeEscrita('Suco do Chef BAG')).toBe('Suco do chef BAG');
    expect(noPadraoDeEscrita('Camarão Cinza M Limpo')).toBe('Camarão cinza M limpo');
    expect(noPadraoDeEscrita('Forno E Fogão')).toBe('Forno e fogão');
    expect(noPadraoDeEscrita('Pão S/ Glúten')).toBe('Pão s/ glúten');
    expect(noPadraoDeEscrita('Suco Cramberry 1L')).toBe('Suco cramberry 1L');
    expect(noPadraoDeEscrita('MIlho Chico Bento')).toBe('Milho Chico Bento');
  });

  it('o que já está no padrão não muda, e texto vazio fica vazio', () => {
    for (const t of ['Itens das receitas', 'Leite condensado Nestlé', 'Açúcar', '', 'Mini cheesecake Veggy 55g']) expect(noPadraoDeEscrita(t)).toBe(t);
    expect(noPadraoDeEscrita(noPadraoDeEscrita('QUEIJO PEPPER JACK'))).toBe('Queijo pepper Jack');
  });
});
