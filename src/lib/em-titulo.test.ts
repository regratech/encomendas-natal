import { describe, expect, it } from 'vitest';
import { emTitulo } from './em-titulo';

describe('emTitulo', () => {
  it('põe maiúscula em cada palavra, também nas preposições, e mantém acentos e pontuação', () => {
    expect(emTitulo('Informe o nome da receita.')).toBe('Informe O Nome Da Receita.');
    expect(emTitulo('A quantidade não pode ser menor que a já comprada.')).toBe('A Quantidade Não Pode Ser Menor Que A Já Comprada.');
  });

  it('unidades ficam como são', () => {
    expect(emTitulo('Informe a unidade de cada componente (g, kg, ml, L ou und).')).toBe('Informe A Unidade De Cada Componente (g, kg, ml, L Ou und).');
  });

  it('o que está entre aspas e os dados digitados não mudam', () => {
    expect(emTitulo('Cadastre o insumo "fita de cetim" antes de registrar a entrada no estoque.')).toBe('Cadastre O Insumo "fita de cetim" Antes De Registrar A Entrada No Estoque.');
    expect(emTitulo('farinha de trigo: a unidade ml não combina com a do cadastro (kg).', ['farinha de trigo'])).toBe(
      'farinha de trigo: A Unidade ml Não Combina Com A Do Cadastro (kg).',
    );
  });
});
