import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { ItemDoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)
const BEEF = 'beef-wellington';
const AVISO = 'Alguns itens não estão mais à venda.';
const AVISO_ANTIGO = 'Alguns itens antigos não puderam ser repetidos.';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  return { repos, conta };
}

async function criarPedido(repos: Repositorios, conta: Conta, itens: ItemDoPedido[]) {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens,
    subtotal: 1,
    total: 1,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Entregue',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  });
}

// preço antigo de propósito (R$ 1): a sacola usa o preço de hoje
const item = (produtoId: string, modo: 'unidades' | 'pessoas', quantidade: number): ItemDoPedido => ({
  produtoId,
  nome: produtoId,
  modo,
  quantidade,
  precoAplicado: 1,
  valor: quantidade,
});

const sacola = () => JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]');

describe('repetir encomenda', () => {
  it('em Meus pedidos, põe os itens por unidade na sacola (somando ao que já havia) e abre a sacola', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await criarPedido(repos, conta, [item(TORTA, 'unidades', 2), item(BEEF, 'pessoas', 10)]);
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));

    const painel = await screen.findByRole('dialog', { name: 'Sua Encomenda' });
    expect(within(painel).getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(within(painel).getByText(/3 Unidades/)).toBeInTheDocument();
    expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 3 }]);
    // a linha "por pessoas" não volta (a loja vende só por unidade); o produto está à venda, então o aviso é o de itens antigos
    expect(within(painel).getByText(AVISO_ANTIGO)).toBeInTheDocument();
    expect(within(painel).queryByText(AVISO)).toBeNull();
  });

  it('no pedido do cliente, usa o preço de hoje e deixa de fora o esgotado e o que saiu do catálogo, com aviso', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const beef = (await repos.produtos.listar()).find((p) => p.id === BEEF)!;
    const feito = await criarPedido(repos, conta, [item(TORTA, 'unidades', 1), item(BEEF, 'unidades', 2), item(TORTA, 'unidades', 1)]);
    // o terceiro produto saiu do catálogo depois do pedido (o pedido guardado continua com ele)
    const pedido = { ...feito, itens: [feito.itens[0], feito.itens[1], { ...feito.itens[2], produtoId: 'sumiu', nome: 'sumiu' }] };
    await repos.pedidos.salvar(pedido);
    await repos.produtos.salvar({ ...beef, ativo: false }); // esgotou depois do pedido
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));

    const painel = await screen.findByRole('dialog', { name: 'Sua Encomenda' });
    expect(within(painel).getByText(/1 Unidade · R\$\s*164,40/)).toBeInTheDocument();
    expect(within(painel).getByText(AVISO)).toBeInTheDocument();
    expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]);
  });

  it('produto Esgotado Visível (continua na loja, mas não se vende) também fica de fora, com o mesmo aviso', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const beef = (await repos.produtos.listar()).find((p) => p.id === BEEF)!;
    const pedido = await criarPedido(repos, conta, [item(TORTA, 'unidades', 1), item(BEEF, 'unidades', 2)]);
    await repos.produtos.salvar({ ...beef, disponibilidade: 'esgotado' }); // esgotou depois do pedido
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));
    const painel = await screen.findByRole('dialog', { name: 'Sua Encomenda' });
    expect(within(painel).getByText(AVISO)).toBeInTheDocument();
    expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]);
  });

  it('sem nenhum item à venda, não abre a sacola e só avisa', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta, [item(BEEF, 'pessoas', 10)]);
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));
    expect(await screen.findByText(AVISO_ANTIGO)).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sacola()).toEqual([]);
  });

  it('com tudo à venda, abre a sacola sem aviso', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await criarPedido(repos, conta, [item(TORTA, 'unidades', 1)]);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));
    await screen.findByRole('dialog', { name: 'Sua Encomenda' });
    expect(screen.queryByText(AVISO)).toBeNull();
  });
});
