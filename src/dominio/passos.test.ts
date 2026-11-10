import { describe, expect, it } from 'vitest';
import { comPassoMovido, comPassoNovo, comPassoTrocado, passosParaMostrar, semNumeroInicial, semOPasso } from './passos';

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

describe('um passo de cada vez', () => {
  const guardados = ['1. Assar a base', '', '2) Rechear', '3 - Cobrir'];

  it('os passos que aparecem: na ordem guardada, sem o número digitado, sem os vazios, com a posição guardada', () => {
    expect(passosParaMostrar(guardados)).toEqual([
      { indice: 0, texto: 'Assar a base' },
      { indice: 2, texto: 'Rechear' },
      { indice: 3, texto: 'Cobrir' },
    ]);
    expect(passosParaMostrar(['  ', '4.'])).toEqual([]);
  });

  it('trocar um passo muda só ele (sem o número digitado); os outros ficam como estavam guardados', () => {
    expect(comPassoTrocado(guardados, 2, '5. Rechear com creme ')).toEqual(['1. Assar a base', '', 'Rechear com creme', '3 - Cobrir']);
    expect(comPassoTrocado(guardados, 9, 'Nada')).toEqual(guardados);
  });

  it('remover um passo tira só ele', () => {
    expect(semOPasso(guardados, 2)).toEqual(['1. Assar a base', '', '3 - Cobrir']);
    expect(passosParaMostrar(semOPasso(guardados, 0)).map((p) => p.texto)).toEqual(['Rechear', 'Cobrir']);
  });

  it('subir e descer trocam com o passo vizinho que aparece; nas pontas nada muda', () => {
    expect(comPassoMovido(guardados, 2, -1)).toEqual(['2) Rechear', '', '1. Assar a base', '3 - Cobrir']);
    expect(comPassoMovido(guardados, 2, 1)).toEqual(['1. Assar a base', '', '3 - Cobrir', '2) Rechear']);
    expect(comPassoMovido(guardados, 0, -1)).toEqual(guardados);
    expect(comPassoMovido(guardados, 3, 1)).toEqual(guardados);
  });

  it('o passo novo entra no fim, sem o número digitado; vazio, nada muda', () => {
    expect(comPassoNovo(guardados, ' 4. Servir ')).toEqual([...guardados, 'Servir']);
    expect(comPassoNovo(guardados, '5.')).toEqual(guardados);
  });
});
