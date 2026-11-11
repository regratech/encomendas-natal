import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE, comoPedidoAntigoSemComprovante } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  return { repos, conta };
}

async function criarPedido(repos: Repositorios, conta: Conta, situacaoDoPagamento: Pedido['situacaoDoPagamento'] = 'Aguardando pagamento', nome = 'Torta Mousse de Alho Poró') {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome, modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento,
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
}

describe('meus pedidos', () => {
  it('a lista mostra o pedido criado com número, data, total e selo "A preparar"', async () => {
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ }, { timeout: 3000 });
    expect(link).toHaveAttribute('href', `/meus-pedidos/${pedido.id}`);
    const data = new Intl.DateTimeFormat('pt-BR').format(new Date(pedido.criadoEm));
    expect(within(link).getByText(data)).toBeInTheDocument();
    expect(within(link).getByText(/164,40/)).toBeInTheDocument();
    expect(within(link).getByText('A preparar')).toBeInTheDocument();
  });

  it('o nome do produto aparece no padrão de escrita (primeira letra maiúscula), sem mudar o pedido guardado (pedido da dona de 04/11/2026)', async () => {
    const { repos, conta } = await preparar();
    await criarPedido(repos, conta, 'Aguardando pagamento', 'torta mousse de alho poró');
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ }, { timeout: 3000 });
    expect(within(link).getByText('Torta mousse de alho poró')).toBeInTheDocument();
    expect((await repos.pedidos.listar())[0].itens[0].nome).toBe('torta mousse de alho poró');
  });

  it('pedido antigo sem comprovante: abrir mostra o PIX e o envio do comprovante, e a lista não fica desatualizada', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    comoPedidoAntigoSemComprovante((await criarPedido(repos, conta)).id);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: /#5400/ }, { timeout: 3000 }));
    expect(await screen.findByText('pix@buffet.com')).toBeInTheDocument();
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.getByText('1 unidade')).toBeInTheDocument();

    await u.upload(screen.getByLabelText('Enviar comprovante'), new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('pix.png')).toBeInTheDocument();
    expect(screen.getAllByText('Pagamento em análise').length).toBeGreaterThan(0);

    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    const link = await screen.findByRole('link', { name: /#5400/ });
    // o selo de pagamento da lista reflete o comprovante, sem dado velho
    expect(await within(link).findByText('Pagamento em análise')).toBeInTheDocument();
  });

  it('o cliente lê "Pagamento em análise" (comprovante enviado ou em análise) ou "Pagamento confirmado — em preparo"', async () => {
    const { repos, conta } = await preparar();
    await criarPedido(repos, conta, 'Comprovante enviado');
    await criarPedido(repos, conta, 'Em análise');
    await criarPedido(repos, conta, 'Confirmado');
    renderizarApp('/meus-pedidos', { repositorios: repos });
    expect(await within(await screen.findByRole('link', { name: /#5400/ })).findByText('Pagamento em análise')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5401/ })).getByText('Pagamento em análise')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5402/ })).getByText('Pagamento confirmado, em preparo')).toBeInTheDocument();
    expect(screen.queryByText('Comprovante enviado')).toBeNull();
    expect(screen.queryByText('Confirmado')).toBeNull();
  });

  it('com pagamento "Em análise" não mostra o envio de comprovante', async () => {
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta, 'Em análise');
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: /#5400/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar comprovante')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copiar chave' })).toBeNull();
  });

  it('sem pedidos mostra o aviso e o botão Ver produtos; pedido de outra conta não aparece', async () => {
    const { repos } = await preparar();
    const outra = await repos.contas.criar({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@ex.com', senha: 'segredo1' });
    const alheio = await criarPedido(repos, outra);
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    expect(await screen.findByText('Você ainda não possui encomendas.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver produtos' })).toHaveAttribute('href', '/');
    unmount();
    renderizarApp(`/meus-pedidos/${alheio.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  it('pedido na lixeira do ADM some de "Meus pedidos" e a página dele diz "Pedido não encontrado."', async () => {
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta);
    await repos.pedidos.excluir(pedido.id);
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    expect(await screen.findByText('Você ainda não possui encomendas.')).toBeInTheDocument();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  // 03/11/2026: "Meus pedidos" e "Sair" saíram do topo; o topo leva ao perfil (Tarefa 6 traz os dois para lá)
  it('o topo mostra o nome da cliente (link para o perfil) e a sacola, sem "Meus pedidos" nem "Sair"', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/', { repositorios: repos });
    expect(await screen.findByRole('region', { name: 'Sacola' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Perfil de/ })).toHaveAttribute('href', '/perfil');
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'Meus pedidos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
  });

  it('a barra da sacola não aparece em /finalizar', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/finalizar', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Finalizar encomenda' });
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });
});

describe('status claro em Meus pedidos e no pedido do cliente', () => {
  async function pedidoCom(repos: Repositorios, conta: Conta, extra: Partial<Pedido>) {
    const p = await criarPedido(repos, conta, 'Confirmado');
    const novo = { ...p, ...extra } as Pedido;
    await repos.pedidos.salvar(novo);
    return novo;
  }

  it('pedido entregue: "✓ Pedido entregue" em verde, com a data de entrega quando o pedido tem uma', async () => {
    const { repos, conta } = await preparar();
    const pedido = await pedidoCom(repos, conta, { situacaoDaEntrega: 'Entregue', entrega: { tipo: 'entrega', data: '2026-12-24' } });
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ });
    const status = within(link).getByText('✓ Pedido entregue').closest('p')!;
    expect(status).toHaveAttribute('data-status', 'entregue');
    expect(status).toHaveClass('text-success');
    expect(within(status).getByText('qui, 24/12')).toBeInTheDocument();
    expect(within(link).queryByText('Em andamento')).toBeNull();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: /#5400/ })).toBeInTheDocument();
    expect(screen.getByText('✓ Pedido entregue').closest('p')).toHaveAttribute('data-status', 'entregue');
  });

  it('pedido entregue sem data guardada mostra só "✓ Pedido entregue"', async () => {
    const { repos, conta } = await preparar();
    await pedidoCom(repos, conta, { situacaoDaEntrega: 'Entregue' });
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ });
    expect(within(link).getByText('✓ Pedido entregue').closest('p')).toHaveTextContent(/^✓ Pedido entregue$/);
  });

  it('pedido em curso: "Em andamento" em âmbar, com a situação atual da entrega', async () => {
    const { repos, conta } = await preparar();
    const pedido = await pedidoCom(repos, conta, { situacaoDaEntrega: 'Em transporte' });
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ });
    const status = within(link).getByText('Em andamento').closest('p')!;
    expect(status).toHaveAttribute('data-status', 'em-andamento');
    expect(status).toHaveClass('text-warning');
    expect(within(status).getByText('Em transporte')).toBeInTheDocument();
    expect(within(link).queryByText('✓ Pedido entregue')).toBeNull();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    const statusNoPedido = (await screen.findByText('Em andamento')).closest('p')!;
    expect(within(statusNoPedido).getByText('Em transporte')).toBeInTheDocument();
  });

  it('"Acompanhar encomenda" abre a página de acompanhamento, na lista e no pedido', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta);
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    const naLista = await screen.findByRole('link', { name: 'Acompanhar encomenda' });
    expect(naLista).toHaveAttribute('href', `/acompanhar/${pedido.id}`);
    await u.click(naLista);
    expect(await screen.findByRole('list', { name: 'Andamento da entrega' })).toBeInTheDocument();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('link', { name: 'Acompanhar encomenda' })).toHaveAttribute('href', `/acompanhar/${pedido.id}`);
  });
});
