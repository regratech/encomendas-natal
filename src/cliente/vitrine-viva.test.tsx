/**
 * A vitrine viva (pedido da dona de 11/11/2026): cartões com a foto grande em cima e o botão "Adicionar", a faixa
 * "Destaques" logo abaixo do banner (só com produto marcado), o ícone da categoria na barra, a sacola que pula ao pôr
 * um produto e a entrada suave dos produtos (sem `IntersectionObserver`, como no jsdom, tudo já aparece).
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

async function loja(modo: 'cartoes' | 'lista' = 'cartoes') {
  const repositorios = criarRepositoriosLocais(localStorage);
  await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: { computador: modo, celular: modo } });
  await entrarComoCliente(repositorios);
  return repositorios;
}

const FRANGO = 'Torta de Frango - 20cm';

describe('vitrine viva', () => {
  it('o cartão tem a foto grande em cima e o botão "Adicionar" escrito', async () => {
    const repositorios = await loja();
    renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText(FRANGO)).closest('article')!;
    const foto = cartao.querySelector('[data-foto-do-produto]')!;
    expect(foto).toHaveClass('aspect-[4/3]', 'w-full');
    // a foto vem antes do nome no cartão
    expect(foto.compareDocumentPosition(within(cartao).getByText(FRANGO)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const botao = within(cartao).getByRole('button', { name: `Adicionar ${FRANGO}` });
    expect(botao).toHaveTextContent('Adicionar');
  });

  it('os produtos entram com a entrada suave e, sem o observador da tela, já aparecem', async () => {
    const repositorios = await loja();
    renderizarApp('/', { repositorios });
    const item = (await screen.findByText(FRANGO)).closest('[data-surgir]')!;
    expect(item).toHaveAttribute('data-surgir', 'visto');
  });

  it('sem produto em destaque, a faixa "Destaques" não aparece', async () => {
    const repositorios = await loja();
    renderizarApp('/', { repositorios });
    await screen.findByText(FRANGO);
    expect(screen.queryByRole('region', { name: 'Destaques' })).toBeNull();
  });

  it('o produto em destaque aparece na faixa "Destaques", com o botão de adicionar', async () => {
    const u = userEvent.setup();
    const repositorios = await loja('lista');
    const frango = (await repositorios.produtos.listar()).find((p) => p.nome === FRANGO)!;
    await repositorios.produtos.salvar({ ...frango, destaqueNaVitrine: true });
    renderizarApp('/', { repositorios });
    const faixa = await screen.findByRole('region', { name: 'Destaques' });
    expect(within(faixa).getAllByRole('article')).toHaveLength(1);
    expect(within(faixa).getByText(FRANGO)).toBeInTheDocument();
    await u.click(within(faixa).getByRole('button', { name: `Adicionar ${FRANGO}` }));
    expect(within(faixa).getByLabelText(`Quantidade de ${FRANGO}`)).toHaveValue('1');
  });

  it('a categoria com ícone mostra o ícone ao lado do nome na barra', async () => {
    const repositorios = await loja();
    await repositorios.categorias.definirIcone('Tortas', 'fatia-de-bolo');
    renderizarApp('/', { repositorios });
    const barra = await screen.findByRole('navigation', { name: 'Categorias' });
    const tortas = await within(barra).findByRole('button', { name: 'Tortas' });
    expect(await within(tortas).findByTestId('icone-fatia-de-bolo')).toBeInTheDocument();
    expect(within(barra).getByRole('button', { name: 'Saladas' }).querySelector('svg')).toBeNull();
  });

  it('pôr um produto faz a sacola pular e a bolinha aparecer com o número', async () => {
    const u = userEvent.setup();
    const repositorios = await loja();
    renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText(FRANGO)).closest('article')!;
    const sacola = screen.getByRole('link', { name: 'Sacola' });
    expect(sacola).not.toHaveAttribute('data-pulo');
    await u.click(within(cartao).getByRole('button', { name: `Adicionar ${FRANGO}` }));
    const cheia = await screen.findByRole('link', { name: 'Sacola, 1 item' });
    expect(cheia).toHaveAttribute('data-pulo', '1');
    await u.click(within(cartao).getByRole('button', { name: `Aumentar ${FRANGO}` }));
    expect(await screen.findByRole('link', { name: 'Sacola, 2 itens' })).toHaveAttribute('data-pulo', '2');
  });
});
