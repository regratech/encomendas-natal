import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { Midia } from '@/dominio/produtos';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

// a loja só abre com a conta do cliente (26/10/2026)
beforeEach(() => entrarComoCliente());

const BEEF = 'beef-wellington';
const arquivo = (tipo: string): Midia => ({ id: 'novo', tipo, conteudo: `data:${tipo};base64,QUJD` });

async function comProdutoCompleto() {
  const repositorios = criarRepositoriosLocais(localStorage);
  const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
  await repositorios.produtos.salvar({
    ...beef,
    descricao: 'Filé mignon em massa folhada.\nAcompanha molho.',
    pesoOuQuantidade: '1,5 kg',
    servePessoas: 8,
    fotos: [arquivo('image/jpeg'), arquivo('image/png'), arquivo('image/webp')],
    videos: [arquivo('video/mp4')],
  });
  const guardado = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
  return { repositorios, guardado };
}

describe('loja: apresentação do produto', () => {
  it('na lista: a primeira foto em miniatura (carregada sob demanda, com tamanho fixo), a descrição, o preço por unidade e, embaixo, o peso e "serve N pessoas"', async () => {
    const { repositorios, guardado } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    const miniatura = linha.querySelector('img')!;
    expect(miniatura).toHaveAttribute('src', `/api/midia/${guardado.fotos![0].id}`);
    expect(miniatura).toHaveAttribute('loading', 'lazy');
    expect(miniatura).toHaveAttribute('width');
    expect(miniatura).toHaveAttribute('height');
    expect(linha.querySelectorAll('img')).toHaveLength(1); // a lista continua leve: só a capa
    expect(linha.querySelector('video')).toBeNull();
    expect(within(linha).getByText(/Filé mignon em massa folhada/)).toBeInTheDocument();
    expect(within(linha).getByText('1,5 kg · serve 8 pessoas')).toBeInTheDocument();
    // sem unidade de venda no cadastro, o preço mostra "/ un." (decisão da dona de 26/11/2026)
    expect(within(linha).getByText('/ un.')).toBeInTheDocument();
    expect(within(linha).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });

  it('a foto tem lugar de destaque e fixo na linha: deitada (4 por 3, o desenho da dona de 12/11/2026), carregada só quando aparece e sem empurrar o texto; produto sem foto mostra um espaço neutro do mesmo tamanho', async () => {
    const { repositorios } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    const comFoto = (await screen.findByText('Beef Wellington')).closest('article')!;
    const semFoto = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    const lugar = (linha: Element) => linha.querySelector('[data-foto-do-produto]')!;
    expect(lugar(comFoto)).toHaveAttribute('data-foto-do-produto', 'foto');
    expect(lugar(semFoto)).toHaveAttribute('data-foto-do-produto', 'sem-foto');
    // o mesmo tamanho nos dois, para a lista ficar uniforme
    expect(lugar(semFoto).className).toBe(lugar(comFoto).className);
    expect(lugar(comFoto)).toHaveClass('aspect-[4/3]', 'w-[104px]', 'sm:w-[148px]', 'overflow-hidden');
    const foto = lugar(comFoto).querySelector('img')!;
    expect(foto).toHaveAttribute('loading', 'lazy');
    expect(foto).toHaveAttribute('width', '148');
    expect(foto).toHaveAttribute('height', '111');
    expect(foto).toHaveClass('object-cover');
    expect(lugar(semFoto).querySelector('img')).toBeNull();
  });

  it('produto sem foto, vídeo, descrição, peso nem pessoas continua uma linha limpa: o espaço neutro da foto, nome, preço e Adicionar', async () => {
    const { repositorios } = await comProdutoCompleto();
    // a dona apagou a descrição que veio da semente
    const torta = (await repositorios.produtos.listar()).find((p) => p.id === 'torta-mousse-de-alho-poro')!;
    await repositorios.produtos.salvar({ ...torta, descricao: undefined });
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(linha.querySelector('img, video')).toBeNull();
    expect(linha).not.toHaveTextContent(/Serve/);
    expect(linha.querySelectorAll('p')).toHaveLength(1); // só o preço
    expect(within(linha).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });

  it('os detalhes: o carrossel começa pela foto de capa, com setas e pontinhos; descrição inteira, preço, e dá para adicionar dali', async () => {
    const u = userEvent.setup();
    const { repositorios, guardado } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    // a mídia fica no alto da janela, antes do nome
    const regiao = within(janela).getByRole('region', { name: 'Fotos e vídeos de Beef Wellington' });
    expect(regiao.compareDocumentPosition(within(janela).getByRole('heading', { name: 'Beef Wellington' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const carrossel = within(regiao);
    const atual = () => carrossel.getAllByRole('group').find((g) => g.getAttribute('aria-hidden') !== 'true')!;
    // 3 fotos e 1 vídeo: 4 partes, a primeira é sempre a foto de capa
    expect(carrossel.getAllByRole('group', { hidden: true }).map((g) => g.getAttribute('aria-label'))).toEqual(['1 de 4', '2 de 4', '3 de 4', '4 de 4']);
    const grande = within(atual()).getByRole('img', { name: 'Foto 1 de Beef Wellington' });
    expect(grande).toHaveAttribute('src', `/api/midia/${guardado.fotos![0].id}`);
    expect(carrossel.getAllByRole('button', { name: /^Ver Foto \d de 3$/ })).toHaveLength(3);
    expect(carrossel.getAllByRole('button', { name: /^Ver Vídeo$/ })).toHaveLength(1);
    expect(carrossel.getByRole('button', { name: 'Ver Foto 1 de 3' })).toHaveAttribute('aria-current', 'true');
    expect(carrossel.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await u.click(carrossel.getByRole('button', { name: 'Próxima' }));
    expect(within(atual()).getByRole('img', { name: 'Foto 2 de Beef Wellington' })).toBeInTheDocument();
    await u.click(carrossel.getByRole('button', { name: 'Ver Foto 3 de 3' }));
    expect(within(atual()).getByRole('img', { name: 'Foto 3 de Beef Wellington' })).toHaveAttribute('src', `/api/midia/${guardado.fotos![2].id}`);
    // as setas do teclado também andam
    fireEvent.keyDown(carrossel.getByRole('button', { name: 'Ver Foto 3 de 3' }), { key: 'ArrowLeft' });
    expect(within(atual()).getByRole('img', { name: 'Foto 2 de Beef Wellington' })).toBeInTheDocument();
    expect(within(janela).getByText(/Acompanha molho/)).toBeInTheDocument();
    const informacoes = within(within(janela).getByRole('region', { name: 'Informações' }));
    expect(informacoes.getAllByRole('term').map((t) => t.textContent)).toEqual(['Peso ou quantidade', 'Serve']);
    expect(informacoes.getAllByRole('definition').map((d) => d.textContent)).toEqual(['1,5 kg', '8 pessoas']);
    expect(within(janela).getByText('/ un.')).toBeInTheDocument();
    expect(janela).toHaveTextContent(/R\$\s880,37/); // o preço de hoje, igual à planilha

    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    expect(await within(janela).findByLabelText('Quantidade de Beef Wellington')).toHaveValue('1');
  });

  it('o vídeo vem depois das fotos; só entra na página quando a parte dele aparece, nada carrega antes do play (capa = primeira foto) e sai ao passar', async () => {
    const u = userEvent.setup();
    const { repositorios, guardado } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    const carrossel = within(janela).getByRole('region', { name: 'Fotos e vídeos de Beef Wellington' });
    expect(janela.querySelector('video')).toBeNull();
    await u.click(within(carrossel).getByRole('button', { name: 'Ver Foto 3 de 3' }));
    expect(janela.querySelector('video')).toBeNull();
    // deslizar o dedo para a esquerda vai para a próxima parte (o vídeo)
    fireEvent.touchStart(carrossel, { touches: [{ clientX: 300, clientY: 100 }], changedTouches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(carrossel, { changedTouches: [{ clientX: 120, clientY: 110 }] });
    const video = janela.querySelector('video')!;
    expect(janela.querySelectorAll('video')).toHaveLength(1);
    expect(video).toHaveAttribute('aria-label', 'Vídeo de Beef Wellington');
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('playsinline');
    expect(video).toHaveAttribute('preload', 'none');
    expect(video).toHaveAttribute('poster', `/api/midia/${guardado.fotos![0].id}`);
    expect(video).not.toHaveAttribute('autoplay');
    expect(video.querySelector('source')).toHaveAttribute('src', `/api/midia/${guardado.videos![0].id}`);
    expect(video.querySelector('source')).toHaveAttribute('type', 'video/mp4');
    expect(within(carrossel).getByRole('button', { name: 'Próxima' })).toBeDisabled();
    // para a direita volta; o vídeo sai da página (e para)
    fireEvent.touchStart(carrossel, { touches: [{ clientX: 100, clientY: 100 }], changedTouches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(carrossel, { changedTouches: [{ clientX: 260, clientY: 100 }] });
    expect(janela.querySelector('video')).toBeNull();
    await u.click(within(carrossel).getByRole('button', { name: 'Ver Vídeo' }));
    expect(janela.querySelector('video')).not.toBeNull();
    await u.click(within(carrossel).getByRole('button', { name: 'Ver Foto 1 de 3' }));
    expect(janela.querySelector('video')).toBeNull();
  });

  it('produto só com uma foto mostra a foto sem setas nem pontinhos', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, fotos: [arquivo('image/jpeg')] });
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    expect(within(janela).getByRole('img', { name: 'Foto 1 de Beef Wellington' })).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Próxima' })).toBeNull();
    expect(within(janela).queryByRole('button', { name: /^Ver / })).toBeNull();
  });

  it('o vídeo único dos dados antigos (campo `video`) continua aparecendo no carrossel', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, fotos: [arquivo('image/jpeg')] });
    const comFoto = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    const antigo = { ...comFoto, video: { id: 'video-antigo', tipo: 'video/mp4' } };
    localStorage.setItem('encomendas:produtos', JSON.stringify((await repositorios.produtos.listar()).map((p) => (p.id === BEEF ? antigo : p))));
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    await u.click(within(janela).getByRole('button', { name: 'Ver Vídeo' }));
    expect(janela.querySelector('video source')).toHaveAttribute('src', '/api/midia/video-antigo');
  });

  it('os detalhes de um produto sem foto: o mesmo espaço neutro da lista no alto da janela, nome, preço e Adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await u.click(await screen.findByRole('button', { name: 'Torta Mousse de Alho Poró' }));
    const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
    expect(janela.querySelector('img, video')).toBeNull();
    expect(within(janela).queryByRole('region', { name: /^Fotos e vídeos/ })).toBeNull();
    // a janela sempre tem a área da imagem: sem foto, o espaço neutro (o mesmo desenho da lista), antes do nome
    const espaco = within(janela).getByRole('img', { name: 'Sem foto de Torta Mousse de Alho Poró' });
    expect(espaco).toHaveAttribute('data-foto-do-produto', 'sem-foto');
    expect(espaco.compareDocumentPosition(within(janela).getByRole('heading', { name: 'Torta Mousse de Alho Poró' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(janela).toHaveTextContent(/R\$\s164,40/);
    expect(within(janela).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });
});

describe('loja: as informações para comprar (16/10/2026)', () => {
  it('a unidade de venda do cadastro aparece no preço, na lista e na janela; a janela mostra "Vendido por" e o tamanho da embalagem', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    const embalagem = (await repositorios.embalagens.listar()).find((e) => e.id === beef.embalagemId)!;
    await repositorios.embalagens.salvar({ ...embalagem, tamanho: '30 x 20 cm' });
    await repositorios.produtos.salvar({ ...beef, pesoOuQuantidade: '1,5 kg', servePessoas: 8, unidadeDeVenda: 'bandeja' });
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(linha).getByText('/ bandeja')).toBeInTheDocument();
    expect(within(linha).queryByText('/ un.')).toBeNull();
    // o cartão fica com o essencial; o resto vai para a janela
    expect(within(linha).getByText('1,5 kg · serve 8 pessoas')).toBeInTheDocument();
    expect(linha).not.toHaveTextContent('30 x 20 cm');

    await u.click(within(linha).getByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    expect(within(janela).getByText('/ bandeja')).toBeInTheDocument();
    const informacoes = within(within(janela).getByRole('region', { name: 'Informações' }));
    expect(informacoes.getAllByRole('term').map((t) => t.textContent)).toEqual(['Peso ou quantidade', 'Serve', 'Vendido por', 'Embalagem']);
    expect(informacoes.getAllByRole('definition').map((d) => d.textContent)).toEqual(['1,5 kg', '8 pessoas', 'bandeja', '30 x 20 cm']);
  });

  it('só o que está preenchido aparece: só as pessoas no cartão ("Serve 1 pessoa"); sem nada preenchido, a janela não tem o bloco Informações', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, servePessoas: 1 });
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(linha).getByText('Serve 1 pessoa')).toBeInTheDocument();
    await u.click(within(linha).getByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    expect(within(within(janela).getByRole('region', { name: 'Informações' })).getAllByRole('term').map((t) => t.textContent)).toEqual(['Serve']);
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const torta = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(torta.querySelector('[data-resumo-do-produto]')).toBeNull();
    await u.click(within(torta).getByRole('button', { name: 'Torta Mousse de Alho Poró' }));
    const daTorta = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
    expect(within(daTorta).queryByRole('region', { name: 'Informações' })).toBeNull();
    expect(within(daTorta).queryByText('Vendido por')).toBeNull();
  });
});

describe('loja: Esgotado visível', () => {
  async function comBeefEsgotado() {
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    return repositorios;
  }

  it('fica na loja, apagado e marcado "Esgotado", sem Adicionar, na lista e nos detalhes', async () => {
    const u = userEvent.setup();
    renderizarApp('/', { repositorios: await comBeefEsgotado() });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(linha).getByText('Esgotado')).toBeInTheDocument();
    expect(within(linha).queryByRole('button', { name: /^Adicionar/ })).toBeNull();
    expect(linha.querySelector('.opacity-55')).not.toBeNull();
    // continua na sua categoria, e a categoria continua no filtro
    expect(screen.getByRole('button', { name: 'Pratos Principais' })).toBeInTheDocument();

    await u.click(within(linha).getByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    expect(within(janela).getByText('Esgotado')).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Adicionar' })).toBeNull();
  });

  it('a sacola guardada solta o item esgotado, com aviso', async () => {
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: BEEF, modo: 'unidades', quantidade: 2 },
        { produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 },
      ]),
    );
    renderizarApp('/', { repositorios: await comBeefEsgotado() });
    expect(await screen.findByText('Alguns itens esgotaram e saíram da sacola.')).toBeInTheDocument();
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem('encomendas:sacola')!)).toEqual([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
  });

  it('tela velha: "Adicionar" num produto que acabou de ficar Esgotado visível é recusado', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    await u.click(within(linha).getByRole('button', { name: /^Adicionar/ }));
    expect(await screen.findByText('Este produto acabou de esgotar.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
    // a loja relê e a linha passa a mostrar "Esgotado"
    expect(await within((await screen.findByText('Beef Wellington')).closest('article')!).findByText('Esgotado')).toBeInTheDocument();
  });

});

describe('loja: descrições curtas dos produtos da planilha', () => {
  it('na lista, a descrição fica em até duas linhas; na janela do produto, inteira', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios });
    const texto = 'Torta de 20 cm com base doce, creme de limão e merengue tostado.';
    const linha = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(linha).getByText(texto)).toHaveClass('line-clamp-2');
    await u.click(screen.getByRole('button', { name: 'Torta de Limão com Merengue Tostado - 20cm' }));
    const janela = await screen.findByRole('dialog', { name: 'Torta de Limão com Merengue Tostado - 20cm' });
    expect(within(janela).getByText(texto)).not.toHaveClass('line-clamp-2');
  });
});
