import { describe, expect, it } from 'vitest';
import { emailValido, errosDoEndereco, errosDosDados, mascararCep, mascararTelefone } from './contas';

describe('contas', () => {
  it('máscaras', () => {
    expect(mascararTelefone('11987654321')).toBe('(11) 98765-4321');
    expect(mascararTelefone('1134567890')).toBe('(11) 3456-7890');
    expect(mascararCep('01234567')).toBe('01234-567');
  });
  it('e-mail', () => {
    expect(emailValido('ana@ex.com')).toBe(true);
    expect(emailValido('ana@ex')).toBe(false);
  });
  it('dados pessoais', () => {
    expect(errosDosDados({ nomeCompleto: 'Ana', email: 'x', whatsapp: '119' })).toEqual({
      nomeCompleto: 'Informe seu nome completo.', email: 'E-mail inválido.', whatsapp: 'WhatsApp com DDD.',
    });
    expect(errosDosDados({ nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' })).toEqual({});
  });
  it('endereço: complemento é opcional', () => {
    const ok = { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
    expect(errosDoEndereco(ok)).toEqual({});
    expect(errosDoEndereco({ ...ok, cep: '0123', uf: '' })).toEqual({ cep: 'CEP com 8 números.', uf: 'Escolha o estado.' });
  });
  it('máscaras funcionam enquanto digita', () => {
    expect(mascararTelefone('')).toBe('');
    expect(mascararTelefone('1')).toBe('(1');
    expect(mascararTelefone('119')).toBe('(11) 9');
    expect(mascararTelefone('11987')).toBe('(11) 987');
    expect(mascararTelefone('119876543210000')).toBe('(11) 98765-4321');
    expect(mascararCep('0123')).toBe('0123');
    expect(mascararCep('012345')).toBe('01234-5');
  });
});
