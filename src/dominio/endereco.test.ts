import { describe, expect, it } from 'vitest';
import { ENDERECO_VAZIO, enderecoDoTextoAntigo, enderecoVazio, formatarEndereco } from './contas';

describe('endereço em texto', () => {
  it('formata em duas linhas e pula o que está vazio', () => {
    const completo = { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: 'Fundos', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
    expect(formatarEndereco(completo)).toBe('Rua do Buffet, 100, Fundos\nCentro · São Paulo/SP · CEP 01001-000');
    expect(formatarEndereco({ ...completo, complemento: '', bairro: ' ', cep: '' })).toBe('Rua do Buffet, 100\nSão Paulo/SP');
    expect(formatarEndereco({ ...ENDERECO_VAZIO, logradouro: ' Rua Antiga, 5 ' })).toBe('Rua Antiga, 5');
    expect(formatarEndereco(ENDERECO_VAZIO)).toBe('');
  });

  it('endereço vazio: nenhum campo preenchido (espaços não contam)', () => {
    expect(enderecoVazio(ENDERECO_VAZIO)).toBe(true);
    expect(enderecoVazio({ ...ENDERECO_VAZIO, numero: '  ' })).toBe(true);
    expect(enderecoVazio({ ...ENDERECO_VAZIO, cidade: 'Santos' })).toBe(false);
  });

  it('o texto único antigo vai inteiro para o campo Endereço (as linhas viram uma só)', () => {
    expect(enderecoDoTextoAntigo('Rua do Buffet, 100 - Centro')).toEqual({ ...ENDERECO_VAZIO, logradouro: 'Rua do Buffet, 100 - Centro' });
    expect(enderecoDoTextoAntigo(' Rua A, 1,\r\n  Centro \n\nSantos ').logradouro).toBe('Rua A, 1, Centro, Santos');
    expect(enderecoVazio(enderecoDoTextoAntigo('  '))).toBe(true);
  });
});
