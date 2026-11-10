import { describe, expect, it } from 'vitest';
import { LADO_MAXIMO_DO_LOGO, limitesDoConteudo, medidasDoLogoAparado } from './aparar-logo';

/** Uma imagem RGBA de `l`×`a` com fundo `fundo` e um retângulo `cor` de (x0,y0) a (x1,y1), inclusive. */
function imagem(l: number, a: number, fundo: number[], cor: number[], [x0, y0, x1, y1]: number[]) {
  const dados = new Uint8ClampedArray(l * a * 4);
  for (let y = 0; y < a; y++)
    for (let x = 0; x < l; x++) dados.set(x >= x0 && x <= x1 && y >= y0 && y <= y1 ? cor : fundo, (y * l + x) * 4);
  return dados;
}
const TRANSPARENTE = [0, 0, 0, 0];
const BRANCO = [255, 255, 255, 255];
const PRETO = [20, 20, 20, 255];

describe('aparar as margens vazias do logo (10/11/2026)', () => {
  it('fundo transparente: corta só o transparente em volta, com uma folga pequena', () => {
    const d = imagem(100, 100, TRANSPARENTE, PRETO, [30, 40, 69, 59]);
    expect(limitesDoConteudo(d, 100, 100)).toEqual({ x: 28, y: 38, largura: 44, altura: 24 });
  });

  it('logo branco em fundo transparente (o de fundo escuro): nada do branco é cortado', () => {
    const d = imagem(100, 100, TRANSPARENTE, BRANCO, [10, 10, 89, 89]);
    expect(limitesDoConteudo(d, 100, 100)).toEqual({ x: 8, y: 8, largura: 84, altura: 84 });
  });

  it('fundo branco (ou quase branco) sem transparência: corta a margem branca', () => {
    const d = imagem(200, 100, [250, 250, 250, 255], PRETO, [50, 20, 149, 79]);
    expect(limitesDoConteudo(d, 200, 100)).toEqual({ x: 46, y: 16, largura: 108, altura: 68 });
  });

  it('fundo colorido (um logo num quadro de cor): não corta nada', () => {
    const d = imagem(100, 100, [200, 30, 30, 255], PRETO, [30, 30, 69, 69]);
    expect(limitesDoConteudo(d, 100, 100)).toBeNull();
  });

  it('imagem toda vazia ou sem margem: nada a cortar', () => {
    expect(limitesDoConteudo(imagem(10, 10, TRANSPARENTE, TRANSPARENTE, [0, 0, 0, 0]), 10, 10)).toBeNull();
    expect(limitesDoConteudo(imagem(10, 10, PRETO, PRETO, [0, 0, 9, 9]), 10, 10)).toBeNull();
  });

  it('o lado maior fica em até 1200 px, sem aumentar', () => {
    expect(LADO_MAXIMO_DO_LOGO).toBe(1200);
    expect(medidasDoLogoAparado(2400, 600)).toEqual({ largura: 1200, altura: 300 });
    expect(medidasDoLogoAparado(300, 200)).toEqual({ largura: 300, altura: 200 });
  });
});
