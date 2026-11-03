import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

async function lojaEmCartoes() {
  const repositorios = criarRepositoriosLocais(localStorage);
  await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: { computador: 'cartoes', celular: 'cartoes' } });
  await entrarComoCliente(repositorios);
  return repositorios;
}

describe('cartão do produto (vitrine nova)', () => {
  it('mostra foto, nome, descrição, preço e o + de adicionar; depois de clicar, "− 1 +" no lugar', async () => {
    const u = userEvent.setup();
    const repositorios = await lojaEmCartoes();
    const frango = (await repositorios.produtos.listar()).find((p) => p.nome === 'Torta de Frango - 20cm')!;
    await repositorios.produtos.salvar({ ...frango, descricao: 'Recheio cremoso de frango.' });
    renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText('Torta de Frango - 20cm')).closest('article')!;
    expect(cartao).toHaveAttribute('data-cartao-do-produto');
    expect(cartao.querySelector('[data-foto-do-produto]')).toHaveClass('aspect-square');
    expect(within(cartao).getByText('Recheio cremoso de frango.')).toBeInTheDocument();
    expect(within(cartao).getByText(/R\$/)).toBeInTheDocument();
    const mais = within(cartao).getByRole('button', { name: 'Adicionar Torta de Frango - 20cm' });
    await u.click(mais);
    expect(within(cartao).queryByRole('button', { name: 'Adicionar Torta de Frango - 20cm' })).toBeNull();
    expect(within(cartao).getByLabelText('Quantidade de Torta de Frango - 20cm')).toHaveValue('1');
    expect(within(cartao).getByRole('button', { name: 'Diminuir Torta de Frango - 20cm' })).toBeInTheDocument();
    expect(within(cartao).getByRole('button', { name: 'Aumentar Torta de Frango - 20cm' })).toBeInTheDocument();
  });

  it('Esgotado visível: o cartão mostra "Esgotado" e nenhum botão de adicionar', async () => {
    const repositorios = await lojaEmCartoes();
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repositorios.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(cartao).getByText('Esgotado')).toBeInTheDocument();
    expect(within(cartao).queryByRole('button', { name: /^Adicionar/ })).toBeNull();
  });

  it('no modo lista, a barra de categorias e o + também aparecem', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    await repositorios.configuracao.salvar({ ...(await repositorios.configuracao.obter()), modoDaVitrine: { computador: 'lista', celular: 'lista' } });
    await entrarComoCliente(repositorios);
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Torta de Frango - 20cm')).closest('article')!;
    expect(screen.getByRole('navigation', { name: 'Categorias' })).toBeInTheDocument();
    await u.click(within(linha).getByRole('button', { name: 'Adicionar Torta de Frango - 20cm' }));
    expect(within(linha).getByLabelText('Quantidade de Torta de Frango - 20cm')).toHaveValue('1');
  });
});
