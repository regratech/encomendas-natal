import { describe, expect, it } from 'vitest';
import { ALTURA_DO_ALTO, fatorDaAltura, LARGURA_MAXIMA_DO_LOGO, medidasDoLogo } from './medidas-do-logo';

describe('o tamanho do logo na tela (10/11/2026): cada formato legível, com o destaque do logo do sistema', () => {
  it('largo um pouco acima da altura do lugar; quadrado 1,35 vez; alto 1,75 vez; sem distorcer', () => {
    const largo = medidasDoLogo(900, 220, 24)!;
    expect(largo.altura).toBeCloseTo(24 * 1.1, 5);
    expect(largo.largura / largo.altura).toBeCloseTo(900 / 220, 5);
    expect(medidasDoLogo(500, 500, 24)!.altura).toBeCloseTo(24 * 1.35, 5);
    expect(medidasDoLogo(300, 900, 24)!.altura).toBeCloseTo(24 * ALTURA_DO_ALTO, 5);
  });

  it('entre os formatos a altura muda aos poucos: quanto mais alto o formato, maior', () => {
    const fatores = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.3].map(fatorDaAltura);
    for (let i = 1; i < fatores.length; i++) expect(fatores[i]).toBeGreaterThanOrEqual(fatores[i - 1]);
  });

  it('um muito largo fica mais baixo para não passar de 7 alturas de largura', () => {
    const m = medidasDoLogo(3000, 200, 24)!; // 15:1
    expect(m.largura).toBeCloseTo(LARGURA_MAXIMA_DO_LOGO * 24, 5);
    expect(m.altura).toBeCloseTo(m.largura / 15, 5);
  });

  it('sem as medidas do arquivo (ainda carregando), nada a calcular', () => {
    expect(medidasDoLogo(0, 0, 24)).toBeUndefined();
  });
});
