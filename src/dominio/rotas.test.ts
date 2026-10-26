import { describe, expect, it } from 'vitest';
import type { Endereco } from './contas';
import { destinoDaRota, enderecoCompletoParaRota, linkDoGoogleMaps, linkDoWaze } from './rotas';

const ENDERECO: Endereco = {
  cep: '01234-567',
  logradouro: 'Rua das Flores',
  numero: '10',
  complemento: 'Apto 22',
  bairro: 'Centro',
  cidade: 'São Paulo',
  uf: 'SP',
  referencia: 'Ao lado da padaria',
};

describe('rota da entrega', () => {
  it('o destino usa rua, número, bairro, cidade, estado e CEP; o complemento e o ponto de referência ficam fora', () => {
    expect(destinoDaRota(ENDERECO)).toBe('Rua das Flores, 10, Centro, São Paulo, SP, 01234-567');
    expect(destinoDaRota(ENDERECO)).not.toContain('Apto');
    expect(destinoDaRota(ENDERECO)).not.toContain('padaria');
  });

  it('Google Maps e Waze com o destino codificado', () => {
    const codificado = 'Rua%20das%20Flores%2C%2010%2C%20Centro%2C%20S%C3%A3o%20Paulo%2C%20SP%2C%2001234-567';
    expect(linkDoGoogleMaps(ENDERECO)).toBe(`https://www.google.com/maps/dir/?api=1&destination=${codificado}`);
    expect(linkDoWaze(ENDERECO)).toBe(`https://waze.com/ul?q=${codificado}&navigate=yes`);
  });

  it('caracteres especiais não quebram o endereço (&, #, /, ?) e os espaços sobrando somem', () => {
    const e = { ...ENDERECO, logradouro: '  Rua  A & B #2 / Bloco?  ', bairro: '' };
    expect(destinoDaRota(e)).toBe('Rua A & B #2 / Bloco?, 10, São Paulo, SP, 01234-567');
    const link = new URL(linkDoGoogleMaps(e)!);
    expect(link.searchParams.get('api')).toBe('1');
    expect(link.searchParams.get('destination')).toBe('Rua A & B #2 / Bloco?, 10, São Paulo, SP, 01234-567');
    const waze = new URL(linkDoWaze(e)!);
    expect(waze.searchParams.get('q')).toBe('Rua A & B #2 / Bloco?, 10, São Paulo, SP, 01234-567');
    expect(waze.searchParams.get('navigate')).toBe('yes');
  });

  it('sem rua, sem número ou sem cidade: incompleto, sem link', () => {
    for (const falta of ['logradouro', 'numero', 'cidade'] as const) {
      const e = { ...ENDERECO, [falta]: '   ' };
      expect(destinoDaRota(e), falta).toBeNull();
      expect(enderecoCompletoParaRota(e), falta).toBe(false);
      expect(linkDoGoogleMaps(e), falta).toBeNull();
      expect(linkDoWaze(e), falta).toBeNull();
    }
    expect(destinoDaRota(undefined)).toBeNull();
    expect(linkDoWaze(null)).toBeNull();
    // sem bairro, estado ou CEP ainda dá rota
    expect(destinoDaRota({ logradouro: 'Rua A', numero: '1', cidade: 'Campinas' })).toBe('Rua A, 1, Campinas');
    expect(enderecoCompletoParaRota(ENDERECO)).toBe(true);
  });
});
