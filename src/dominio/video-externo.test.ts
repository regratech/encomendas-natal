import { describe, expect, it } from 'vitest';
import { capaDoVideoExterno, enderecoDoPlayer, lerLinkDoVideo, linkDoVideoExterno, MENSAGEM_LINK_DO_VIDEO, videoExternoValido } from './video-externo';

const ID = 'dQw4w9WgXcQ';

describe('vídeo por link: leitura do link do YouTube e do Vimeo', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}&t=42s&list=PL123`],
    [`youtube.com/watch?v=${ID}`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://youtu.be/${ID}?si=abc`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/embed/${ID}`],
    [`https://www.youtube-nocookie.com/embed/${ID}`],
    [`  https://youtu.be/${ID}  `],
  ])('YouTube: %s', (link) => {
    expect(lerLinkDoVideo(link)).toEqual({ provedor: 'youtube', id: ID });
  });

  it.each([
    ['https://vimeo.com/76979871', { provedor: 'vimeo', id: '76979871' }],
    ['vimeo.com/76979871', { provedor: 'vimeo', id: '76979871' }],
    ['https://vimeo.com/76979871/8272103f6e', { provedor: 'vimeo', id: '76979871', hash: '8272103f6e' }],
    ['https://player.vimeo.com/video/76979871?h=8272103f6e', { provedor: 'vimeo', id: '76979871', hash: '8272103f6e' }],
    ['https://vimeo.com/channels/staffpicks/76979871', { provedor: 'vimeo', id: '76979871' }],
  ])('Vimeo: %s', (link, esperado) => {
    expect(lerLinkDoVideo(link)).toEqual(esperado);
  });

  it.each([
    [''],
    ['não é link'],
    ['https://www.youtube.com/watch?v=curto'],
    ['https://www.youtube.com/channel/UC123'],
    ['https://youtu.be/'],
    ['https://vimeo.com/sobre'],
    ['https://www.tiktok.com/@buffet/video/123'],
    ['https://example.com/watch?v=dQw4w9WgXcQ'],
    ['javascript:alert(1)'],
    ['ftp://youtube.com/watch?v=dQw4w9WgXcQ'],
  ])('não reconhece: "%s"', (link) => {
    expect(lerLinkDoVideo(link)).toBeNull();
  });

  it('a mensagem do link não reconhecido', () => {
    expect(MENSAGEM_LINK_DO_VIDEO).toBe('Link de vídeo não reconhecido. Use um link do YouTube ou do Vimeo.');
  });

  it('o player usa os domínios que respeitam a privacidade, já tocando; a capa do YouTube vem do i.ytimg.com e o Vimeo não tem capa', () => {
    expect(enderecoDoPlayer({ provedor: 'youtube', id: ID })).toBe(`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0&playsinline=1`);
    expect(enderecoDoPlayer({ provedor: 'vimeo', id: '76979871', hash: 'abc123' })).toBe('https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=abc123');
    expect(capaDoVideoExterno({ provedor: 'youtube', id: ID })).toBe(`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`);
    expect(capaDoVideoExterno({ provedor: 'vimeo', id: '1' })).toBeUndefined();
    expect(linkDoVideoExterno({ provedor: 'youtube', id: ID })).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(lerLinkDoVideo(linkDoVideoExterno({ provedor: 'vimeo', id: '76979871', hash: 'abc123' }))).toEqual({ provedor: 'vimeo', id: '76979871', hash: 'abc123' });
  });

  it('o servidor só aceita o vídeo guardado no formato certo (nada de link solto nem campos a mais)', () => {
    expect(videoExternoValido({ provedor: 'youtube', id: ID })).toBe(true);
    expect(videoExternoValido({ provedor: 'vimeo', id: '123', hash: 'abcdef' })).toBe(true);
    expect(videoExternoValido({ provedor: 'youtube', id: 'curto' })).toBe(false);
    expect(videoExternoValido({ provedor: 'youtube', id: ID, hash: 'abcdef' })).toBe(false);
    expect(videoExternoValido({ provedor: 'vimeo', id: '123', url: 'https://evil.example' })).toBe(false);
    expect(videoExternoValido({ provedor: 'dailymotion', id: ID })).toBe(false);
    expect(videoExternoValido(`https://youtu.be/${ID}`)).toBe(false);
    expect(videoExternoValido(null)).toBe(false);
  });
});
