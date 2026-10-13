import { describe, expect, it } from 'vitest';
import { emTitulo } from './titulo';

describe('emTitulo', () => {
  it('põe a primeira letra de cada palavra em maiúscula, com as preposições', () => {
    expect(emTitulo('Informe o nome.')).toBe('Informe O Nome.');
    expect(emTitulo('Saldo insuficiente: a saída é maior que o saldo em estoque.')).toBe('Saldo Insuficiente: A Saída É Maior Que O Saldo Em Estoque.');
  });
  it('unidades, siglas, extensões de arquivo e o que a dona digitou (entre aspas) ficam como são', () => {
    expect(emTitulo('Informe a unidade (g, kg, ml, L ou und).')).toBe('Informe A Unidade (g, kg, ml, L Ou und).');
    expect(emTitulo('Unidade desconhecida: "caixa grande" (use g, kg, ml, L ou und).')).toBe('Unidade Desconhecida: "caixa grande" (Use g, kg, ml, L Ou und).');
    expect(emTitulo('Pagamento por PIX')).toBe('Pagamento Por PIX');
    expect(emTitulo('Escolha um arquivo .xlsx ou .csv.')).toBe('Escolha Um Arquivo .xlsx Ou .csv.');
  });
});
