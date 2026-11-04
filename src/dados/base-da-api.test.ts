import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseDaApi, chaveDaLoja, enderecoDaApi } from './base-da-api';

const naPagina = (pathname: string) => vi.stubGlobal('location', { pathname });

afterEach(() => vi.unstubAllGlobals());

describe('a API da loja aberta pela barra (pedido da dona de 03/11/2026)', () => {
  it('dentro de uma loja, a API é a da barra dela; no Regra 3 e nas páginas do sistema, a de sempre', () => {
    naPagina('/fulano/finalizar');
    expect(baseDaApi()).toBe('/fulano/api');
    naPagina('/fulano');
    expect(baseDaApi()).toBe('/fulano/api');
    naPagina('/adm');
    expect(baseDaApi()).toBe('/api');
    naPagina('/');
    expect(baseDaApi()).toBe('/api');
  });

  it('/sacola e /perfil, no Regra 3, usam a API da raiz e o nome Regra 3 (não são loja)', () => {
    for (const pagina of ['/sacola', '/perfil']) {
      naPagina(pagina);
      expect(baseDaApi()).toBe('/api');
      expect(chaveDaLoja('sacola')).toBe('sacola');
    }
  });

  it('com o nome em maiúsculas, a API é a do nome em minúsculas', () => {
    naPagina('/Fulano/entrar');
    expect(baseDaApi()).toBe('/fulano/api');
  });

  it('o endereço de um caminho da API', () => {
    naPagina('/fulano/meus-pedidos');
    expect(enderecoDaApi('/midia/x')).toBe('/fulano/api/midia/x');
    naPagina('/meus-pedidos');
    expect(enderecoDaApi('/midia/x')).toBe('/api/midia/x');
  });

  it('fora do navegador (o servidor), a API de sempre', () => {
    vi.stubGlobal('location', undefined);
    expect(baseDaApi()).toBe('/api');
    expect(enderecoDaApi('/midia/x')).toBe('/api/midia/x');
  });

  it('as chaves do navegador de uma loja levam o nome dela no fim; as do Regra 3 ficam as de hoje', () => {
    naPagina('/fulano');
    expect(chaveDaLoja('encomendas:sacola')).toBe('encomendas:sacola@fulano');
    naPagina('/');
    expect(chaveDaLoja('encomendas:sacola')).toBe('encomendas:sacola');
  });
});
