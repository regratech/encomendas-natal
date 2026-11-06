import { describe, expect, it } from 'vitest';
import { caminhoNoLinkNovo, levarChavesDaLoja, textoDoLinkNovo } from './link-novo';

/** Um armazenamento do navegador na memória. */
function guardado(inicial: Record<string, string>): Storage {
  const mapa = new Map(Object.entries(inicial));
  return {
    get length() {
      return mapa.size;
    },
    key: (i) => [...mapa.keys()][i] ?? null,
    getItem: (k) => mapa.get(k) ?? null,
    setItem: (k, v) => void mapa.set(k, v),
    removeItem: (k) => void mapa.delete(k),
    clear: () => mapa.clear(),
  };
}

describe('o link novo do buffet', () => {
  it('a mesma página no link novo, com a busca e o #', () => {
    expect(caminhoNoLinkNovo('/novo', { pathname: '/velho/sacola', search: '?x=1', hash: '#fim' })).toBe('/novo/sacola?x=1#fim');
    expect(caminhoNoLinkNovo('/novo', { pathname: '/velho', search: '', hash: '' })).toBe('/novo');
    expect(caminhoNoLinkNovo('/novo', { pathname: '/velho/', search: '', hash: '' })).toBe('/novo');
    expect(caminhoNoLinkNovo('/novo', { pathname: '/velho/adm/configuracoes', search: '?aba=frete', hash: '' })).toBe('/novo/adm/configuracoes?aba=frete');
  });

  it('a sacola e as cores da loja antiga vão para a nova e saem da antiga; o que a nova já tem fica; as outras lojas não mudam', () => {
    const g = guardado({
      'encomendas:sacola@velho': '[1]',
      'encomendas:identidade@velho': '{"a":1}',
      'encomendas:identidade@novo': '{"a":2}',
      'encomendas:sacola@outra': '[9]',
    });
    levarChavesDaLoja('velho', 'novo', g);
    expect(g.getItem('encomendas:sacola@novo')).toBe('[1]');
    expect(g.getItem('encomendas:identidade@novo')).toBe('{"a":2}');
    expect(g.getItem('encomendas:sacola@velho')).toBeNull();
    expect(g.getItem('encomendas:identidade@velho')).toBeNull();
    expect(g.getItem('encomendas:sacola@outra')).toBe('[9]');
  });

  it('a confirmação mostra o link sem o https://', () => {
    expect(textoDoLinkNovo('https://menu.festasalva.com.br/casa-da-ana')).toBe(
      'O link da vitrine vai mudar para menu.festasalva.com.br/casa-da-ana. O link antigo continua levando para o novo por 5 dias.',
    );
  });
});
