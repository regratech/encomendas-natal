import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  return { repos, conta };
}

async function criarPedido(repos: Repositorios, conta: Conta, situacaoDoPagamento: Pedido['situacaoDoPagamento'] = 'Aguardando pagamento') {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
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
    const link = await screen.findByRole('link', { name: /#0001/ });
    expect(link).toHaveAttribute('href', `/meus-pedidos/${pedido.id}`);
    const data = new Intl.DateTimeFormat('pt-BR').format(new Date(pedido.criadoEm));
    expect(within(link).getByText(data)).toBeInTheDocument();
    expect(within(link).getByText(/164,40/)).toBeInTheDocument();
    expect(within(link).getByText('A preparar')).toBeInTheDocument();
  });

  it('abrir o pedido mostra o PIX e o envio do comprovante, e a lista não fica desatualizada', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await criarPedido(repos, conta);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: /#0001/ }));
    expect(await screen.findByText('pix@buffet.com')).toBeInTheDocument();
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.getByText('1 unidade')).toBeInTheDocument();

    await u.upload(screen.getByLabelText('Enviar comprovante'), new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('pix.png')).toBeInTheDocument();
    expect(screen.getAllByText('Comprovante enviado').length).toBeGreaterThan(0);

    await u.click(screen.getByRole('link', { name: 'Meus pedidos' }));
    const link = await screen.findByRole('link', { name: /#0001/ });
    // o selo de pagamento da lista reflete o comprovante, sem dado velho
    expect(await within(link).findByText('Comprovante enviado')).toBeInTheDocument();
  });

  it('com pagamento "Em análise" não mostra o envio de comprovante', async () => {
    const { repos, conta } = await preparar();
    const pedido = await criarPedido(repos, conta, 'Em análise');
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: /#0001/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar comprovante')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copiar chave' })).toBeNull();
  });

  it('sem pedidos mostra o aviso e o botão Ver produtos; pedido de outra conta não aparece', async () => {
    const { repos } = await preparar();
    const outra = await repos.contas.criar({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@ex.com', senha: 'segredo1' });
    const alheio = await criarPedido(repos, outra);
    const { unmount } = renderizarApp('/meus-pedidos', { repositorios: repos });
    expect(await screen.findByText('Você ainda não fez encomendas.')).toBeInTheDocument();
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
    expect(await screen.findByText('Você ainda não fez encomendas.')).toBeInTheDocument();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  it('o topo mostra "Meus pedidos" e "Sair" com conta, e "Entrar" sem conta; /finalizar não mostra a barra da sacola', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/', { repositorios: repos });
    expect(await screen.findByRole('region', { name: 'Sacola' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('a barra da sacola não aparece em /finalizar', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/finalizar', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Finalizar encomenda' });
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });
});
