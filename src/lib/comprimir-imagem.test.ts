import { describe, expect, it } from 'vitest';
import { LARGURA_MAXIMA_DA_FOTO_DO_BANNER, medidasPelaLargura } from './comprimir-imagem';

/** As fotos do banner (10/11/2026): reduzidas pela largura, como as dos produtos, para a foto do celular passar. */
describe('a medida da foto do banner', () => {
  it('reduz para no máximo 2400 px de largura, mantendo a proporção; a menor fica como está', () => {
    expect(LARGURA_MAXIMA_DA_FOTO_DO_BANNER).toBe(2400);
    expect(medidasPelaLargura(4000, 3000, 2400)).toEqual({ largura: 2400, altura: 1800 });
    expect(medidasPelaLargura(3024, 4032, 2400)).toEqual({ largura: 2400, altura: 3200 });
    expect(medidasPelaLargura(1600, 400, 2400)).toEqual({ largura: 1600, altura: 400 });
  });
});
