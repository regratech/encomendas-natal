import { describe, expect, it } from 'vitest';
import { NOMES_DO_SISTEMA, nomeDaLojaNoCaminho, prefixoDaLoja, semPrefixoDaLoja } from './endereco-da-loja';

describe('o nome da loja no caminho', () => {
  it('o primeiro pedaço do caminho é o nome da loja, em minúsculas', () => {
    expect(nomeDaLojaNoCaminho('/fulano/finalizar')).toBe('fulano');
    expect(nomeDaLojaNoCaminho('/Fulano')).toBe('fulano');
    expect(nomeDaLojaNoCaminho('/fulano')).toBe('fulano');
  });

  it('páginas do sistema, a raiz e nomes fora da regra não são loja', () => {
    expect(nomeDaLojaNoCaminho('/adm/pedidos')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/entrar')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/api/versao')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/a')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/logo-regra3-claro.png')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/-fulano')).toBeUndefined();
    for (const nome of NOMES_DO_SISTEMA) expect(nomeDaLojaNoCaminho(`/${nome}`)).toBeUndefined();
  });

  it('o prefixo e o caminho sem o prefixo', () => {
    expect(prefixoDaLoja('/fulano/adm')).toBe('/fulano');
    expect(prefixoDaLoja('/adm')).toBe('');
    expect(prefixoDaLoja('/')).toBe('');
    expect(semPrefixoDaLoja('/fulano/adm')).toBe('/adm');
    expect(semPrefixoDaLoja('/fulano')).toBe('/');
    expect(semPrefixoDaLoja('/fulano/')).toBe('/');
    expect(semPrefixoDaLoja('/adm')).toBe('/adm');
  });
});
