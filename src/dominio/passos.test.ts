import { describe, expect, it } from 'vitest';
import { semNumeroInicial } from './passos';

describe('semNumeroInicial', () => {
  it('tira o número do começo do passo', () => {
    expect(semNumeroInicial('1. Cortar o tomate')).toBe('Cortar o tomate');
    expect(semNumeroInicial('2) Misturar')).toBe('Misturar');
    expect(semNumeroInicial('3 - Levar ao forno')).toBe('Levar ao forno');
    expect(semNumeroInicial('10) Assar')).toBe('Assar');
    expect(semNumeroInicial('10. Assar')).toBe('Assar');
    expect(semNumeroInicial('  2.  Leve para assar')).toBe('Leve para assar');
    expect(semNumeroInicial('1.Misturar os secos')).toBe('Misturar os secos');
    expect(semNumeroInicial('5 .Assar')).toBe('Assar');
    expect(semNumeroInicial('7. 5. Assar')).toBe('Assar');
  });
  it('não mexe em passos que começam com quantidade ou sem número', () => {
    expect(semNumeroInicial('Assar a 180')).toBe('Assar a 180');
    expect(semNumeroInicial('180 g de farinha')).toBe('180 g de farinha');
    expect(semNumeroInicial('1,5 kg de carne')).toBe('1,5 kg de carne');
    expect(semNumeroInicial('1.5 kg de carne')).toBe('1.5 kg de carne');
    expect(semNumeroInicial('3 - 5 minutos no forno')).toBe('3 - 5 minutos no forno');
  });
});
