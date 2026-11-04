import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conjuntoDeCores,
  CONJUNTO_PADRAO,
  CONJUNTOS_DE_CORES,
  CONTRASTE_MINIMO,
  contraste,
  CORES_FIXAS,
  enderecoDaCapa,
  enderecoDoLogo,
  cssDoConjunto,
  erroDoLogo,
  errosDaIdentidade,
  hslParaHex,
  MENSAGEM_CONJUNTO_DESCONHECIDO,
  MENSAGEM_TAMANHO_DO_LOGO,
  MENSAGEM_TIPO_DO_LOGO,
  paresDeContraste,
  problemasDeContraste,
  resolverConjunto,
  TAMANHO_MAXIMO_DO_LOGO,
  type ConjuntoDeCores,
} from './identidade-visual';

describe('contraste (WCAG)', () => {
  it('preto no branco dá 21 e cores iguais dão 1, em qualquer ordem', () => {
    expect(contraste('0 0% 0%', '0 0% 100%')).toBeCloseTo(21, 5);
    expect(contraste('0 0% 100%', '0 0% 0%')).toBeCloseTo(21, 5);
    expect(contraste('36 76% 42%', '36 76% 42%')).toBeCloseTo(1, 5);
  });

  it('bate com valores conhecidos: #767676 no branco fica em 4,54 e #777777 em 4,48', () => {
    expect(contraste('0 0% 46.27%', '0 0% 100%')).toBeCloseTo(4.54, 1);
    expect(contraste('0 0% 46.67%', '0 0% 100%')).toBeLessThan(CONTRASTE_MINIMO);
  });

  it('converte HSL em hexadecimal', () => {
    expect(hslParaHex('0 0% 100%')).toBe('#ffffff');
    expect(hslParaHex('0 100% 50%')).toBe('#ff0000');
    expect(hslParaHex('79 31% 33%')).toBe('#5e6e3a');
  });
});

describe('conjuntos de cores', () => {
  it('há um punhado de conjuntos, com ids e nomes sem repetição, e o padrão é o ocre', () => {
    expect(CONJUNTOS_DE_CORES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(CONJUNTOS_DE_CORES.map((c) => c.id)).size).toBe(CONJUNTOS_DE_CORES.length);
    expect(new Set(CONJUNTOS_DE_CORES.map((c) => c.nome)).size).toBe(CONJUNTOS_DE_CORES.length);
    expect(conjuntoDeCores(CONJUNTO_PADRAO).nome).toBe('Ocre');
    expect(conjuntoDeCores('nao-existe').id).toBe(CONJUNTO_PADRAO);
    expect(conjuntoDeCores(undefined).id).toBe(CONJUNTO_PADRAO);
  });

  it.each(CONJUNTOS_DE_CORES.map((c) => [c.nome, c] as const))('%s: todo texto passa de 4,5:1 no tema claro e no escuro', (_nome, conjunto) => {
    const pares = paresDeContraste(conjunto);
    // 10 pares por tema: botão principal (parado e com o mouse), botão vermelho, links, selo e a cor de destaque como texto
    expect(pares).toHaveLength(20);
    for (const par of pares) expect(par.contraste, `${par.tema}: ${par.uso}`).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
    expect(problemasDeContraste(conjunto)).toEqual([]);
  });

  it('são exatamente seis conjuntos prontos, nesta ordem, e "Grafite" saiu', () => {
    expect(CONJUNTOS_DE_CORES.map((c) => c.nome)).toEqual(['Ocre', 'Verde oliva', 'Vinho', 'Azul petróleo', 'Preto e cinza', 'Roxo']);
    expect(CONJUNTOS_DE_CORES.some((c) => c.id === 'grafite')).toBe(false);
  });

  it('o "grafite" guardado antes vira "Preto e cinza" ao ler (e ainda é aceito ao gravar)', () => {
    expect(conjuntoDeCores('grafite').id).toBe('preto-e-cinza');
    expect(resolverConjunto('grafite').nome).toBe('Preto e cinza');
    expect(errosDaIdentidade({ conjunto: 'grafite' })).toEqual([]);
  });

  it('a conferência acusa um conjunto ilegível (o ocre antigo, 42% de luz, com texto branco no botão)', () => {
    const ocre = conjuntoDeCores('ocre');
    const antigo: ConjuntoDeCores = { ...ocre, claro: { ...ocre.claro, destaque: '36 76% 42%' } };
    const problemas = problemasDeContraste(antigo);
    expect(problemas.map((p) => p.uso)).toContain('Texto do botão principal');
    expect(problemas.every((p) => p.tema === 'claro' && p.contraste < CONTRASTE_MINIMO)).toBe(true);
  });

  it('as cores fixas da conferência são as mesmas de index.css', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const [claro, escuro] = css.split(':root.dark {');
    const variavel = (bloco: string, nome: string) => new RegExp(`--${nome}:\\s*([^;]+);`).exec(bloco)?.[1].trim();
    for (const [tema, bloco] of [['claro', claro], ['escuro', escuro]] as const) {
      for (const [nome, valor] of Object.entries(CORES_FIXAS[tema])) expect(variavel(bloco, nome), `${tema} --${nome}`).toBe(valor);
    }
  });

  it('o conjunto padrão (Ocre) é o que index.css já traz: sem nada salvo, o app abre com as mesmas cores', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const [claro, escuro] = css.split(':root.dark {');
    const variavel = (bloco: string, nome: string) => new RegExp(`--${nome}:\s*([^;]+);`).exec(bloco)?.[1].trim();
    const ocre = conjuntoDeCores(CONJUNTO_PADRAO);
    for (const [bloco, cores] of [[claro, ocre.claro], [escuro, ocre.escuro]] as const) {
      expect(variavel(bloco, 'destaque')).toBe(cores.destaque);
      expect(variavel(bloco, 'destaque-forte')).toBe(cores.destaqueForte);
      expect(variavel(bloco, 'destaque-suave')).toBe(cores.destaqueSuave);
      expect(variavel(bloco, 'sobre-destaque')).toBe(cores.sobreDestaque);
    }
  });

  it('o CSS do conjunto define as quatro variáveis no claro e no escuro, dentro do seletor pedido', () => {
    const vinho = conjuntoDeCores('vinho');
    const css = cssDoConjunto(vinho);
    expect(css).toContain(`:root:root{--destaque:${vinho.claro.destaque};--destaque-forte:${vinho.claro.destaqueForte};--destaque-suave:${vinho.claro.destaqueSuave};--sobre-destaque:${vinho.claro.sobreDestaque}}`);
    expect(css).toContain(`:root:root.dark{--destaque:${vinho.escuro.destaque};`);
    expect(css).not.toContain('prefers-color-scheme');
    expect(cssDoConjunto(vinho, '[data-previa]')).toContain(`.dark [data-previa]{--destaque:${vinho.escuro.destaque};`);
    expect(cssDoConjunto(vinho, '[data-previa]')).toContain(`[data-previa]{--destaque:${vinho.claro.destaque};`);
  });
});

describe('logo do buffet', () => {
  const dataUrl = (tipo: string, bytes: number) => `data:${tipo};base64,${'A'.repeat(Math.ceil((bytes * 4) / 3))}`;

  it('aceita JPG, PNG e WebP até 500 KB; recusa SVG, PDF e arquivo grande', () => {
    expect(TAMANHO_MAXIMO_DO_LOGO).toBe(500 * 1024);
    for (const tipo of ['image/jpeg', 'image/png', 'image/webp']) expect(erroDoLogo(tipo, TAMANHO_MAXIMO_DO_LOGO)).toBeUndefined();
    expect(erroDoLogo('image/svg+xml', 100)).toBe(MENSAGEM_TIPO_DO_LOGO);
    expect(erroDoLogo('application/pdf', 100)).toBe(MENSAGEM_TIPO_DO_LOGO);
    expect(erroDoLogo('image/png', TAMANHO_MAXIMO_DO_LOGO + 1)).toBe(MENSAGEM_TAMANHO_DO_LOGO);
  });

  it('a identidade só grava com um conjunto da lista e um logo dentro das regras', () => {
    expect(errosDaIdentidade({ conjunto: 'vinho' })).toEqual([]);
    expect(errosDaIdentidade({ conjunto: 'vinho', logo: null })).toEqual([]);
    expect(errosDaIdentidade({ conjunto: 'vinho', logo: dataUrl('image/png', 300) })).toEqual([]);
    expect(errosDaIdentidade({ conjunto: 'rosa-choque' })).toEqual([MENSAGEM_CONJUNTO_DESCONHECIDO]);
    expect(errosDaIdentidade({})).toEqual([MENSAGEM_CONJUNTO_DESCONHECIDO]);
    expect(errosDaIdentidade({ conjunto: 'ocre', logo: dataUrl('image/svg+xml', 300) })).toEqual([MENSAGEM_TIPO_DO_LOGO]);
    expect(errosDaIdentidade({ conjunto: 'ocre', logo: 'isto não é um arquivo' })).toEqual([MENSAGEM_TIPO_DO_LOGO]);
    expect(errosDaIdentidade({ conjunto: 'ocre', logo: 12 })).toEqual([MENSAGEM_TIPO_DO_LOGO]);
    expect(errosDaIdentidade({ conjunto: 'ocre', logo: dataUrl('image/png', TAMANHO_MAXIMO_DO_LOGO + 2000) })).toEqual([MENSAGEM_TAMANHO_DO_LOGO]);
  });
});

// a loja aberta pela barra (03/11/2026): o logo e a capa vêm da API da loja da aba, senão outra loja mostraria os do Regra 3
describe('de onde vêm o logo e a capa', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('dentro de /fulano, da API da barra da loja; no Regra 3, da API de sempre', () => {
    vi.stubGlobal('location', { pathname: '/fulano/sacola' });
    expect(enderecoDaCapa({ tipo: 'image/png', versao: 'v1' })).toBe('/fulano/api/capa-do-buffet?v=v1');
    expect(enderecoDoLogo({ tipo: 'image/png', versao: 'v1' })).toBe('/fulano/api/logo-do-buffet?v=v1');
    vi.stubGlobal('location', { pathname: '/' });
    expect(enderecoDaCapa({ tipo: 'image/png', versao: 'v1' })).toBe('/api/capa-do-buffet?v=v1');
    expect(enderecoDaCapa(undefined)).toBeUndefined();
  });
});
