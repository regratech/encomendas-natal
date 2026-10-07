import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar(situacaoDaEntrega: Pedido['situacaoDaEntrega'] = 'Pronto') {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  const pedido = await repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega,
    dados: { nomeCompleto: 'Ana Maria Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-23', horario: '10:00' },
  });
  return { repos, conta, pedido };
}

function etapa(nome: string) {
  return screen.getByRole('listitem', { name: new RegExp(`^${nome}:`) });
}

describe('acompanhar pelo link', () => {
  it('abre sem conta e mostra número, linha do tempo, pagamento, entrega e só o primeiro nome', async () => {
    const { repos, pedido } = await preparar('Pronto');
    renderizarApp(`/acompanhar/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: /#0001/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText(/Olá, Ana/)).toBeInTheDocument();
    expect(screen.queryByText(/Souza/)).toBeNull();
    expect(screen.queryByText(/Maria/)).toBeNull();
    expect(screen.queryByText(/ana@ex.com/)).toBeNull();
    expect(screen.queryByText(/98765/)).toBeNull();
    expect(screen.queryByText(/Rua A/)).toBeNull();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
    expect(screen.getByText(/^Entrega · .*23\/12 · 10:00$/)).toBeInTheDocument();

    const linha = screen.getByRole('list', { name: 'Andamento da entrega' });
    expect(within(linha).getAllByRole('listitem')).toHaveLength(5);
    expect(etapa('A preparar')).toHaveAccessibleName('A preparar: feito');
    expect(etapa('Em preparação')).toHaveAccessibleName('Em preparação: feito');
    expect(etapa('Pronto')).toHaveAccessibleName('Pronto: etapa atual');
    expect(etapa('Pronto')).toHaveAttribute('aria-current', 'step');
    expect(etapa('Em transporte')).toHaveAccessibleName('Em transporte: a seguir');
    expect(etapa('Entregue')).toHaveAccessibleName('Entregue: a seguir');
  });

  it('pedido na lixeira ou inexistente: "Pedido não encontrado."', async () => {
    const { repos, pedido } = await preparar();
    await repos.pedidos.excluir(pedido.id);
    const { unmount } = renderizarApp(`/acompanhar/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
    unmount();
    renderizarApp('/acompanhar/nao-existe', { repositorios: repos });
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  async function copiarEm(rota: string, repos: Repositorios, pedido: Pedido) {
    const u = userEvent.setup();
    const escrever = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    renderizarApp(rota, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Copiar link de acompanhamento' }, { timeout: 3000 }));
    expect(escrever).toHaveBeenCalledWith(`${location.origin}/acompanhar/${pedido.id}`);
    expect(await screen.findByText('Link copiado')).toBeInTheDocument();
  }

  it('a confirmação copia o link de acompanhamento', async () => {
    const { repos, conta, pedido } = await preparar();
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    await copiarEm(`/pedido/${pedido.id}/recebido`, repos, pedido);
  });

  it('o pedido do cliente copia o link de acompanhamento', async () => {
    const { repos, conta, pedido } = await preparar();
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    await copiarEm(`/meus-pedidos/${pedido.id}`, repos, pedido);
  });
});
