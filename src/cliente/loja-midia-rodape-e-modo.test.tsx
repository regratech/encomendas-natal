import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS, type Produto } from '@/dominio/produtos';
import type { ModoDaVitrine } from '@/dominio/vitrine-publica';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

const BEEF = 'beef-wellington';

/** Grava o Beef Wellington com o que o teste quiser, direto no armazenamento (como os dados antigos). */
async function comBeef(mudanca: Partial<Produto>) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const todos = await repositorios.produtos.listar();
  localStorage.setItem('encomendas:produtos', JSON.stringify(todos.map((p) => (p.id === BEEF ? { ...p, ...mudanca } : p))));
  return repositorios;
}

async function abrirBeef(repositorios: ReturnType<typeof criarRepositoriosLocais>) {
  const u = userEvent.setup();
  await entrarComoCliente(repositorios);
  renderizarApp('/', { repositorios });
  await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
  const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
  return { u, janela, carrossel: within(janela).getByRole('region', { name: 'Fotos e vídeos de Beef Wellington' }) };
}

describe('loja: o vídeo por link (26/10/2026)', () => {
  it('YouTube: primeiro só a capa (i.ytimg.com) com o play; o player (youtube-nocookie.com) só entra depois do toque', async () => {
    const repositorios = await comBeef({ fotos: [{ id: 'f1', tipo: 'image/jpeg' }], videoExterno: { provedor: 'youtube', id: 'dQw4w9WgXcQ' } });
    const { u, janela, carrossel } = await abrirBeef(repositorios);
    expect(janela.querySelector('iframe')).toBeNull();
    await u.click(within(carrossel).getByRole('button', { name: 'Ver Vídeo' }));
    expect(janela.querySelector('iframe')).toBeNull();
    const tocar = within(carrossel).getByRole('button', { name: 'Tocar o vídeo de Beef Wellington (YouTube)' });
    expect(tocar.querySelector('img')).toHaveAttribute('src', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(tocar.querySelector('img')).toHaveAttribute('loading', 'lazy');
    await u.click(tocar);
    const player = janela.querySelector('iframe')!;
    expect(player).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1');
    expect(player).toHaveAttribute('title', 'Vídeo de Beef Wellington (YouTube)');
    expect(player).toHaveAttribute('allowfullscreen');
    // passar para a foto tira o player da página (e para o vídeo)
    await u.click(within(carrossel).getByRole('button', { name: 'Ver Foto 1 de 1' }));
    expect(janela.querySelector('iframe')).toBeNull();
  });

  it('Vimeo: capa neutra com o play (nada do Vimeo carrega antes); depois do toque, o player com dnt=1', async () => {
    const repositorios = await comBeef({ videoExterno: { provedor: 'vimeo', id: '76979871' } });
    const { u, janela, carrossel } = await abrirBeef(repositorios);
    const tocar = within(carrossel).getByRole('button', { name: 'Tocar o vídeo de Beef Wellington (Vimeo)' });
    expect(tocar.querySelector('img')).toBeNull();
    expect(janela.querySelector('iframe')).toBeNull();
    await u.click(tocar);
    expect(janela.querySelector('iframe')).toHaveAttribute('src', 'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1');
  });
});

describe('loja: produto antigo com mais fotos e vídeos', () => {
  it('a vitrine mostra só as 4 primeiras fotos e o primeiro vídeo; a lista carrega a versão pequena da capa', async () => {
    const fotos = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, tipo: 'image/jpeg', ...(i === 0 && { miniatura: 'pequena-0' }) }));
    const videos = [{ id: 'v0', tipo: 'video/mp4' }, { id: 'v1', tipo: 'video/mp4' }];
    const repositorios = await comBeef({ fotos, videos });
    const { janela, carrossel } = await abrirBeef(repositorios);
    expect(within(carrossel).getAllByRole('group', { hidden: true })).toHaveLength(5);
    expect(within(carrossel).getAllByRole('button', { name: /^Ver Foto \d de 4$/ })).toHaveLength(4);
    expect(within(carrossel).getAllByRole('button', { name: /^Ver Vídeo$/ })).toHaveLength(1);
    // a janela mostra a foto grande; a lista, a pequena
    expect(within(janela).getByRole('img', { name: 'Foto 1 de Beef Wellington' })).toHaveAttribute('src', '/api/midia/f0');
    const linha = screen.getAllByText('Beef Wellington').map((t) => t.closest('article')).find(Boolean)!;
    expect(linha.querySelector('img')).toHaveAttribute('src', '/api/midia/pequena-0');
    expect(localStorage.getItem(PREFIXO_DAS_MIDIAS + 'f5')).toBeNull(); // nada se apagou nem se criou
  });
});

describe('loja: o rodapé com os contatos do buffet', () => {
  it('mostra só o que está preenchido, com os links certos; o Instagram e os links próprios abrem em outra aba', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    await repositorios.configuracao.salvar({
      ...(await repositorios.configuracao.obter()),
      nomeOficial: 'Buffet Regra 3',
      whatsapp: '(11) 98765-4321',
      contatoPublico: { instagram: '@regra3', email: 'oi@regra3.com.br', links: [{ nome: 'Nosso site', endereco: 'regra3.com.br' }] },
    });
    await entrarComoCliente(repositorios);
    renderizarApp('/', { repositorios });
    const rodape = await waitFor(() => {
      const achado = document.querySelector<HTMLElement>('footer[aria-label="Contatos da loja"]');
      if (!achado) throw new Error('sem rodapé');
      return achado;
    });
    expect(within(rodape).getByText('Buffet Regra 3')).toBeInTheDocument();
    const itens = [...rodape.querySelectorAll('[data-item-do-rodape]')].map((a) => a.getAttribute('data-item-do-rodape'));
    expect(itens).toEqual(['whatsapp', 'email', 'instagram', 'link']);
    const instagram = within(rodape).getByRole('link', { name: 'Instagram: @regra3' });
    expect(instagram).toHaveAttribute('href', 'https://instagram.com/regra3');
    expect(instagram).toHaveAttribute('target', '_blank');
    expect(instagram).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(rodape).getByRole('link', { name: 'Nosso site' })).toHaveAttribute('href', 'https://regra3.com.br');
    const email = within(rodape).getByRole('link', { name: 'E-mail: oi@regra3.com.br' });
    expect(email).toHaveAttribute('href', 'mailto:oi@regra3.com.br');
    expect(email).not.toHaveAttribute('target');
    // sem telefone, endereço, Facebook nem TikTok: nada deles aparece (nem o grupo Endereço)
    expect(within(rodape).queryByText('Endereço')).toBeNull();
    expect(within(rodape).queryByRole('link', { name: /^(Telefone|Facebook|TikTok):/ })).toBeNull();
  });

});

describe('loja: lista ou cartões, no computador e no celular', () => {
  async function lojaCom(modo?: ModoDaVitrine) {
    const repositorios = criarRepositoriosLocais(localStorage);
    if (modo) await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: modo });
    await entrarComoCliente(repositorios);
    renderizarApp('/', { repositorios });
    await screen.findAllByText('Beef Wellington');
    const secao = screen.getByRole('heading', { name: 'Pratos Principais', level: 2 }).closest('section')!;
    return { secao, listas: [...secao.querySelectorAll('ul[data-modo-da-loja]')] };
  }

  it('sem escolha: a lista de sempre, uma vez só, nas duas telas', async () => {
    const { listas } = await lojaCom();
    expect(listas.map((l) => [l.getAttribute('data-modo-da-loja'), l.getAttribute('data-tela')])).toEqual([['lista', 'todas']]);
    expect(listas[0].className).not.toMatch(/hidden/);
  });

  it('cartões nas duas telas: a grade (2 colunas no celular e 4 no computador, o desenho da dona de 12/11/2026), com a foto grande em cima, nome, preço e Adicionar', async () => {
    const { listas } = await lojaCom({ computador: 'cartoes', celular: 'cartoes' });
    expect(listas).toHaveLength(1);
    expect(listas[0]).toHaveAttribute('data-modo-da-loja', 'cartoes');
    expect(listas[0]).toHaveClass('grid', 'grid-cols-2', 'lg:grid-cols-4');
    const cartao = within(listas[0] as HTMLElement).getByText('Beef Wellington').closest('article')!;
    expect(cartao).toHaveAttribute('data-cartao-do-produto');
    expect(cartao.querySelector('[data-foto-do-produto]')).toHaveClass('aspect-[4/3]');
    expect(within(cartao).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });

  it('lista no celular e cartões no computador: os dois na página, cada um só na sua largura (lg), sem medir a tela', async () => {
    const { listas } = await lojaCom({ computador: 'cartoes', celular: 'lista' });
    expect(listas.map((l) => [l.getAttribute('data-modo-da-loja'), l.getAttribute('data-tela')])).toEqual([
      ['lista', 'celular'],
      ['cartoes', 'computador'],
    ]);
    expect(listas[0]).toHaveClass('lg:hidden');
    expect(listas[1]).toHaveClass('hidden', 'lg:grid');
    expect(listas[1]).not.toHaveClass('grid');
  });

  it('cartões no celular e lista no computador', async () => {
    const { listas } = await lojaCom({ computador: 'lista', celular: 'cartoes' });
    expect(listas.map((l) => [l.getAttribute('data-modo-da-loja'), l.getAttribute('data-tela')])).toEqual([
      ['cartoes', 'celular'],
      ['lista', 'computador'],
    ]);
    expect(listas[0]).toHaveClass('grid', 'lg:hidden');
    expect(listas[1]).toHaveClass('hidden', 'lg:block');
    expect(listas[1].className).not.toMatch(/grid-cols/);
  });

  it('o cartão esgotado fica apagado, com o aviso no lugar do botão, e abre a mesma janela do produto', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: { computador: 'cartoes', celular: 'cartoes' } });
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    const u = userEvent.setup();
    await entrarComoCliente(repositorios);
    renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(cartao).getByText('Esgotado')).toBeInTheDocument();
    expect(within(cartao).queryByRole('button', { name: /^Adicionar/ })).toBeNull();
    expect(cartao.querySelector('[data-foto-do-produto]')).toHaveClass('opacity-55');
    await u.click(within(cartao).getByRole('button', { name: 'Beef Wellington' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Beef Wellington' })).toBeInTheDocument());
  });
});

describe('loja: menos margem em telas grandes (04/11/2026)', () => {
  async function abrirLoja(modo?: ModoDaVitrine) {
    const repositorios = criarRepositoriosLocais(localStorage);
    if (modo) await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: modo });
    await entrarComoCliente(repositorios);
    renderizarApp('/', { repositorios });
    await screen.findAllByText('Beef Wellington');
    return screen.getByRole('main');
  }

  it('o main segue com a largura de sempre até xl e passa a max-w-7xl a partir de xl', async () => {
    const main = await abrirLoja();
    expect(main).toHaveClass('max-w-5xl', 'xl:max-w-7xl');
  });

  it('a lista fica em uma coluna em qualquer largura, uma linha embaixo da outra', async () => {
    const main = await abrirLoja();
    const lista = main.querySelector('ul[data-modo-da-loja="lista"]')!;
    expect(lista.className).not.toMatch(/grid/);
    // cada produto no seu cartão, um embaixo do outro, com um espaço entre eles (o desenho da dona, 12/11/2026)
    expect(lista).toHaveClass('space-y-3');
    expect(lista.firstElementChild!.querySelector('article')).toHaveClass('rounded-xl', 'border', 'border-border');
    // a coluna da loja (e a barra de categorias que está dentro dela) ocupa o main inteiro a partir de lg
    const coluna = lista.closest('div.mx-auto')!;
    expect(coluna).toHaveClass('max-w-3xl', 'lg:max-w-none');
    expect(screen.getByRole('navigation', { name: 'Categorias' }).closest('.sticky')!.parentElement).toBe(coluna);
  });

  it('só a vitrine alarga em xl: a sacola continua com max-w-5xl', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    await entrarComoCliente(repositorios);
    renderizarApp('/sacola', { repositorios });
    const main = await screen.findByRole('main');
    expect(main).toHaveClass('max-w-5xl');
    expect(main).not.toHaveClass('xl:max-w-7xl');
  });

  it('a capa e o rodapé acompanham a largura do conteúdo', async () => {
    const main = await abrirLoja();
    expect(main.contains(screen.getByRole('region', { name: 'Capa da loja' }))).toBe(true);
    expect(await screen.findByRole('contentinfo')).toBeInTheDocument();
    const miolo = screen.getByRole('contentinfo').firstElementChild!;
    expect(miolo).toHaveClass('max-w-5xl', 'xl:max-w-7xl');
  });
});
