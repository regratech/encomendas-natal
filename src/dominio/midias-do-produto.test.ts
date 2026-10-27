import { describe, expect, it } from 'vitest';
import { erroDaFoto, erroDoVideo, errosDoProduto, MENSAGEM_MAXIMO_DE_FOTOS, MENSAGEM_MAXIMO_DE_VIDEOS, MENSAGEM_TIPO_DA_FOTO, MENSAGEM_TIPO_DO_VIDEO, MENSAGEM_TAMANHO_DO_VIDEO } from './cadastro-de-produto';
import { fotosDaVitrine, MAXIMO_DE_FOTOS, MAXIMO_DE_VIDEOS, TAMANHO_MAXIMO_DO_VIDEO, videoDaVitrine, type Midia, type Produto } from './produtos';
import { MENSAGEM_LINK_DO_VIDEO } from './video-externo';
import { produtoDaVitrine } from './vitrine';

const BASE: Produto = {
  id: 'p',
  nome: 'Produto',
  categoria: 'Tortas',
  unidade: '',
  porPax: 0,
  pesoUnitario: 0,
  pesoReceita: 0,
  custo: 0,
  percentualVenda: 0,
  embalagemId: 'e',
  modoDePreco: 'informado',
  precoInformado: 10,
};
const guardada = (id: string, tipo = 'image/jpeg'): Midia => ({ id, tipo });
const nova = (tipo = 'image/jpeg', extra: Partial<Midia> = {}): Midia => ({ id: 'novo', tipo, conteudo: `data:${tipo};base64,QUJD`, ...extra });
const varias = (n: number, f: (i: number) => Midia) => Array.from({ length: n }, (_, i) => f(i));

describe('mídias do produto: os limites de 26/10/2026', () => {
  it('4 fotos e 1 vídeo; vídeo até 20 MB, só MP4 ou WEBM', () => {
    expect(MAXIMO_DE_FOTOS).toBe(4);
    expect(MAXIMO_DE_VIDEOS).toBe(1);
    expect(TAMANHO_MAXIMO_DO_VIDEO).toBe(20 * 1024 * 1024);
    expect(erroDoVideo('video/mp4', TAMANHO_MAXIMO_DO_VIDEO)).toBeUndefined();
    expect(erroDoVideo('video/webm', 1)).toBeUndefined();
    expect(erroDoVideo('video/mp4', TAMANHO_MAXIMO_DO_VIDEO + 1)).toBe(MENSAGEM_TAMANHO_DO_VIDEO);
    expect(MENSAGEM_TAMANHO_DO_VIDEO).toBe('O vídeo pode ter até 20 MB.');
    expect(erroDoVideo('video/quicktime', 1)).toBe(MENSAGEM_TIPO_DO_VIDEO);
    expect(erroDaFoto('image/gif', 1)).toBe(MENSAGEM_TIPO_DA_FOTO);
  });

  it('gravação com arquivo novo: no máximo 4 fotos e 1 vídeo (arquivo OU link)', () => {
    expect(errosDoProduto({ ...BASE, fotos: varias(4, () => nova()) })).toEqual([]);
    expect(errosDoProduto({ ...BASE, fotos: varias(5, () => nova()) })).toContain(MENSAGEM_MAXIMO_DE_FOTOS);
    expect(errosDoProduto({ ...BASE, fotos: [...varias(4, (i) => guardada(`g${i}`)), nova()] })).toContain(MENSAGEM_MAXIMO_DE_FOTOS);
    expect(errosDoProduto({ ...BASE, videos: [nova('video/mp4')] })).toEqual([]);
    expect(errosDoProduto({ ...BASE, videos: [nova('video/mp4'), nova('video/mp4')] })).toContain(MENSAGEM_MAXIMO_DE_VIDEOS);
    expect(errosDoProduto({ ...BASE, videoExterno: { provedor: 'youtube', id: 'dQw4w9WgXcQ' } })).toEqual([]);
    expect(errosDoProduto({ ...BASE, videos: [guardada('v', 'video/mp4')], videoExterno: { provedor: 'youtube', id: 'dQw4w9WgXcQ' } })).toContain(MENSAGEM_MAXIMO_DE_VIDEOS);
    expect(MENSAGEM_MAXIMO_DE_VIDEOS).toBe('Um produto pode ter 1 vídeo: um arquivo ou um link.');
  });

  it('o link guardado precisa estar no formato certo', () => {
    expect(errosDoProduto({ ...BASE, videoExterno: { provedor: 'youtube', id: 'x' } })).toContain(MENSAGEM_LINK_DO_VIDEO);
    expect(errosDoProduto({ ...BASE, videoExterno: 'https://youtu.be/dQw4w9WgXcQ' as never })).toContain(MENSAGEM_LINK_DO_VIDEO);
  });

  it('produto antigo com mais (até 8 fotos e 3 vídeos) grava como está, sem arquivo novo: nada se apaga sozinho; só pode diminuir', () => {
    const antigo = { ...BASE, fotos: varias(6, (i) => guardada(`f${i}`)), videos: varias(3, (i) => guardada(`v${i}`, 'video/mp4')) };
    expect(errosDoProduto(antigo)).toEqual([]);
    expect(errosDoProduto({ ...antigo, fotos: antigo.fotos.slice(0, 5) })).toEqual([]);
    expect(errosDoProduto({ ...antigo, fotos: varias(9, (i) => guardada(`f${i}`)) })).toContain(MENSAGEM_MAXIMO_DE_FOTOS);
    expect(errosDoProduto({ ...antigo, videos: varias(4, (i) => guardada(`v${i}`, 'video/mp4')) })).toContain(MENSAGEM_MAXIMO_DE_VIDEOS);
    // com arquivo novo, o limite novo vale
    expect(errosDoProduto({ ...antigo, fotos: [...antigo.fotos.slice(0, 5), nova()] })).toContain(MENSAGEM_MAXIMO_DE_FOTOS);
    expect(errosDoProduto({ ...antigo, videos: [...antigo.videos, nova('video/mp4')] })).toContain(MENSAGEM_MAXIMO_DE_VIDEOS);
  });

  it('a versão pequena da foto é conferida como foto e só vem com a foto nova', () => {
    expect(errosDoProduto({ ...BASE, fotos: [nova('image/webp', { conteudoDaMiniatura: 'data:image/webp;base64,QUJD' })] })).toEqual([]);
    expect(errosDoProduto({ ...BASE, fotos: [nova('image/webp', { conteudoDaMiniatura: 'data:text/html;base64,QUJD' })] })).toContain(MENSAGEM_TIPO_DA_FOTO);
    expect(errosDoProduto({ ...BASE, fotos: [{ ...guardada('g'), conteudoDaMiniatura: 'data:image/webp;base64,QUJD' }] })).toContain(MENSAGEM_TIPO_DA_FOTO);
  });
});

describe('mídias na vitrine', () => {
  const antigo: Produto = {
    ...BASE,
    fotos: varias(6, (i) => ({ ...guardada(`f${i}`), miniatura: `m${i}` })),
    videos: varias(3, (i) => guardada(`v${i}`, 'video/mp4')),
  };

  it('a vitrine mostra as 4 primeiras fotos e um vídeo: o link, se houver; senão, o primeiro arquivo', () => {
    expect(fotosDaVitrine(antigo).map((f) => f.id)).toEqual(['f0', 'f1', 'f2', 'f3']);
    expect(videoDaVitrine(antigo)).toEqual({ tipo: 'arquivo', midia: guardada('v0', 'video/mp4') });
    expect(videoDaVitrine({ videoExterno: { provedor: 'vimeo', id: '1' } })).toEqual({ tipo: 'link', video: { provedor: 'vimeo', id: '1' } });
    expect(videoDaVitrine({ video: guardada('antigo', 'video/mp4') })).toEqual({ tipo: 'arquivo', midia: guardada('antigo', 'video/mp4') });
    expect(videoDaVitrine({})).toBeUndefined();
  });

  it('o produto que sai do servidor para a loja leva só isso (com a versão pequena), nunca o arquivo', () => {
    const daLoja = produtoDaVitrine({ ...antigo, fotos: [{ ...antigo.fotos![0], conteudo: 'data:image/jpeg;base64,QUJD' }, ...antigo.fotos!.slice(1)] }, [], {}, []);
    expect(daLoja.fotos).toEqual(varias(4, (i) => ({ ...guardada(`f${i}`), miniatura: `m${i}` })));
    expect(daLoja.videos).toEqual([guardada('v0', 'video/mp4')]);
    expect(daLoja.video).toBeUndefined();
    expect(daLoja.videoExterno).toBeUndefined();
    const comLink = produtoDaVitrine({ ...BASE, videoExterno: { provedor: 'youtube', id: 'dQw4w9WgXcQ' } }, [], {}, []);
    expect(comLink.videoExterno).toEqual({ provedor: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(comLink.videos).toBeUndefined();
    expect(comLink.fotos).toBeUndefined();
  });
});
