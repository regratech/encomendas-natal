import { describe, expect, it } from 'vitest';
import { iconeComALetra, TITULO_DA_PLATAFORMA, tituloDaAba } from './aba-do-navegador';
import { CONJUNTOS_DE_CORES } from './identidade-visual';

describe('a aba do navegador', () => {
  it('o título: Regra 3 no Regra 3; "Festa salva" fora de um buffet; senão o nome do buffet (sem nome, "Festa salva")', () => {
    expect(tituloDaAba({ ehRegra3: true, comBuffet: true, nome: 'Outro' })).toBe('Regra 3');
    expect(tituloDaAba({ ehRegra3: false, comBuffet: false, nome: '' })).toBe(TITULO_DA_PLATAFORMA);
    expect(TITULO_DA_PLATAFORMA).toBe('Festa salva');
    expect(tituloDaAba({ ehRegra3: false, comBuffet: true, nome: ' Gastrôh ' })).toBe('Gastrôh');
    expect(tituloDaAba({ ehRegra3: false, comBuffet: true, nome: '' })).toBe(TITULO_DA_PLATAFORMA);
  });

  it('o ícone sem logo: a primeira letra do nome, em maiúscula, sobre a cor principal do conjunto (tema claro)', () => {
    const vinho = CONJUNTOS_DE_CORES.find((c) => c.id === 'vinho')!;
    const svg = decodeURIComponent(iconeComALetra('ébano buffet', vinho).replace('data:image/svg+xml,', ''));
    expect(iconeComALetra('x', vinho).startsWith('data:image/svg+xml,')).toBe(true);
    expect(svg).toContain('>É</text>');
    expect(svg).toContain('fill="hsl(352,49%,36%)"');
    expect(svg).toContain('fill="hsl(0,0%,100%)"');
  });

  it('o ícone sem letra (nome vazio ou só símbolos): só o quadrado na cor', () => {
    const ocre = CONJUNTOS_DE_CORES[0];
    expect(decodeURIComponent(iconeComALetra('', ocre))).not.toContain('<text');
    expect(decodeURIComponent(iconeComALetra('&<>', ocre))).not.toContain('<text');
  });
});
