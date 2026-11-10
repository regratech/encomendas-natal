import { describe, expect, it } from 'vitest';
import { LARGURA_MAXIMA_DO_LOGO, medidasDoLogo } from './medidas-do-logo';

const area = (m: { largura: number; altura: number }) => m.largura * m.altura;

describe('o tamanho do logo na tela (10/11/2026): logos de formatos diferentes ficam com o mesmo peso', () => {
  it('largos, quadrados e altos ocupam a mesma área (dentro dos limites), sem distorcer', () => {
    const largo = medidasDoLogo(800, 200, 24)!; // 4:1, a referência: a altura pedida
    expect(largo).toEqual({ largura: 96, altura: 24 });
    const medio = medidasDoLogo(600, 300, 24)!; // 2:1
    expect(area(medio)).toBeCloseTo(area(largo), 0);
    expect(medio.largura / medio.altura).toBeCloseTo(2, 5);
  });

  it('o quadrado e o alto não passam de 1,5 vez a altura pedida; o muito largo não passa da largura do logo do sistema', () => {
    expect(medidasDoLogo(500, 500, 24)).toEqual({ largura: 36, altura: 36 });
    const alto = medidasDoLogo(300, 900, 24)!;
    expect(alto.altura).toBe(36);
    expect(alto.largura).toBeCloseTo(12, 5);
    const muitoLargo = medidasDoLogo(3000, 300, 24)!; // 10:1
    expect(muitoLargo.largura).toBeCloseTo(LARGURA_MAXIMA_DO_LOGO * 24, 5);
    expect(muitoLargo.altura).toBeCloseTo(muitoLargo.largura / 10, 5);
  });

  it('sem as medidas do arquivo (ainda carregando), nada a calcular', () => {
    expect(medidasDoLogo(0, 0, 24)).toBeUndefined();
  });
});
