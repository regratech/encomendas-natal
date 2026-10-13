import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { Midia } from '@/dominio/produtos';
import { renderizarApp } from '../../testes/renderizar';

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
    video: arquivo('video/mp4'),
  });
  const guardado = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
  return { repositorios, guardado };
}

describe('loja: apresentação do produto', () => {
  it('na lista: a primeira foto em miniatura (carregada sob demanda, com tamanho fixo), a descrição, o peso e "Serve X Pessoas"', async () => {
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
    expect(within(linha).getByText('1,5 kg · Serve 8 Pessoas')).toBeInTheDocument();
    expect(within(linha).getByText('/ Unidade')).toBeInTheDocument();
    expect(within(linha).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });

  it('a foto tem lugar de destaque e fixo na linha: quadrada, carregada só quando aparece e sem empurrar o texto; produto sem foto mostra um espaço neutro do mesmo tamanho', async () => {
    const { repositorios } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    const comFoto = (await screen.findByText('Beef Wellington')).closest('article')!;
    const semFoto = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    const lugar = (linha: Element) => linha.querySelector('[data-foto-do-produto]')!;
    expect(lugar(comFoto)).toHaveAttribute('data-foto-do-produto', 'foto');
    expect(lugar(semFoto)).toHaveAttribute('data-foto-do-produto', 'sem-foto');
    // o mesmo tamanho nos dois, para a lista ficar uniforme
    expect(lugar(semFoto).className).toBe(lugar(comFoto).className);
    expect(lugar(comFoto)).toHaveClass('aspect-square', 'w-[88px]', 'sm:w-[112px]', 'overflow-hidden');
    const foto = lugar(comFoto).querySelector('img')!;
    expect(foto).toHaveAttribute('loading', 'lazy');
    expect(foto).toHaveAttribute('width', '112');
    expect(foto).toHaveAttribute('height', '112');
    expect(foto).toHaveClass('object-cover');
    expect(lugar(semFoto).querySelector('img')).toBeNull();
  });

  it('produto sem foto, vídeo, descrição, peso nem pessoas continua uma linha limpa: o espaço neutro da foto, nome, preço e Adicionar', async () => {
    const { repositorios } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(linha.querySelector('img, video')).toBeNull();
    expect(linha).not.toHaveTextContent(/Serve/);
    expect(linha.querySelectorAll('p')).toHaveLength(1); // só o preço
    expect(within(linha).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });

  it('os detalhes: galeria com miniaturas, descrição inteira, preço, e dá para adicionar dali', async () => {
    const u = userEvent.setup();
    const { repositorios, guardado } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    const grande = within(janela).getByRole('img', { name: 'Foto 1 De Beef Wellington' });
    expect(grande).toHaveAttribute('src', `/api/midia/${guardado.fotos![0].id}`);
    expect(grande).toHaveAttribute('loading', 'lazy');
    expect(within(janela).getAllByRole('button', { name: /^Ver Foto \d De 3$/ })).toHaveLength(3);
    await u.click(within(janela).getByRole('button', { name: 'Ver Foto 3 De 3' }));
    expect(within(janela).getByRole('img', { name: 'Foto 3 De Beef Wellington' })).toHaveAttribute('src', `/api/midia/${guardado.fotos![2].id}`);
    expect(within(janela).getByText(/Acompanha molho/)).toBeInTheDocument();
    expect(within(janela).getByText('1,5 kg · Serve 8 Pessoas')).toBeInTheDocument();
    expect(janela).toHaveTextContent(/R\$\s880,37/); // o preço de hoje, igual à planilha

    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    expect(await within(janela).findByLabelText('Quantidade de Beef Wellington')).toHaveValue('1');
  });

  it('o vídeo só entra na página quando o cliente pede, sem tocar sozinho e sem pré-carregar', async () => {
    const u = userEvent.setup();
    const { repositorios, guardado } = await comProdutoCompleto();
    renderizarApp('/', { repositorios });
    await u.click(await screen.findByRole('button', { name: 'Beef Wellington' }));
    const janela = await screen.findByRole('dialog', { name: 'Beef Wellington' });
    expect(janela.querySelector('video')).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Assistir Ao Vídeo' }));
    const video = janela.querySelector('video')!;
    expect(video).toHaveAttribute('preload', 'none');
    expect(video).toHaveAttribute('controls');
    expect(video).not.toHaveAttribute('autoplay');
    expect(video.querySelector('source')).toHaveAttribute('src', `/api/midia/${guardado.video!.id}`);
    expect(video.querySelector('source')).toHaveAttribute('type', 'video/mp4');
  });

  it('os detalhes de um produto sem nada a mais mostram só nome, preço e Adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await u.click(await screen.findByRole('button', { name: 'Torta Mousse de Alho Poró' }));
    const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
    expect(janela.querySelector('img, video')).toBeNull();
    expect(within(janela).queryByRole('button', { name: 'Assistir Ao Vídeo' })).toBeNull();
    expect(janela).toHaveTextContent(/R\$\s164,40/);
    expect(within(janela).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });
});

describe('loja: Esgotado Visível', () => {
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
    expect(within(linha).queryByRole('button', { name: 'Adicionar' })).toBeNull();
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
    expect(await screen.findByText('Alguns Itens Esgotaram E Saíram Da Sacola.')).toBeInTheDocument();
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 Item')).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem('encomendas:sacola')!)).toEqual([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
  });

  it('tela velha: "Adicionar" num produto que acabou de ficar Esgotado Visível é recusado', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === BEEF)!;
    await repositorios.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    await u.click(within(linha).getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByText('Este Produto Acabou De Esgotar.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
    // a loja relê e a linha passa a mostrar "Esgotado"
    expect(await within((await screen.findByText('Beef Wellington')).closest('article')!).findByText('Esgotado')).toBeInTheDocument();
  });

});
