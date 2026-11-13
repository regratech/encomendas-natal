import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  localStorage.setItem('encomendas:sessao-adm', '1');
  // as avaliações ligadas na loja (13/11/2026: sem a chave, desligadas)
  await repos.configuracao.salvar({ chavePix: '', whatsapp: '', avaliacoesLigadas: true });
  const p = await repos.pedidos.criar({
    contaId: 'c1',
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta', modo: 'unidades', quantidade: 1, precoAplicado: 10, valor: 10 }],
    subtotal: 10,
    total: 10,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  });
  await repos.pedidos.salvar({ ...p, situacaoDaEntrega: 'Entregue' });
  await repos.avaliacoes.avaliar(p.id, 'c1', 2, 'Chegou frio.');
  return { repos, p };
}

describe('Pedidos › Avaliações (12/11/2026)', () => {
  it('o menu tem "Avaliações" em Pedidos; a página mostra o pedido, o nome completo, as estrelas e o comentário', async () => {
    const { repos } = await preparar();
    renderizarApp('/adm/avaliacoes', { repositorios: repos });
    const cartao = await screen.findByRole('article', { name: /Avaliação do pedido #5400/ }, { timeout: 5000 });
    expect(within(cartao).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(cartao).getByRole('img', { name: '2 de 5 estrelas' })).toBeInTheDocument();
    expect(within(cartao).getByText('Chegou frio.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Avaliações' }).length).toBeGreaterThan(0);
  });

  it('responde em público e esconde (e mostra de novo)', async () => {
    const u = userEvent.setup();
    const { repos, p } = await preparar();
    renderizarApp('/adm/avaliacoes', { repositorios: repos });
    const cartao = await screen.findByRole('article', { name: /Avaliação do pedido #5400/ }, { timeout: 5000 });
    await u.click(within(cartao).getByRole('button', { name: 'Responder' }));
    await u.type(within(cartao).getByLabelText('Resposta da loja'), 'Sentimos muito!');
    await u.click(within(cartao).getByRole('button', { name: 'Salvar' }));
    expect(await within(cartao).findByText('Sentimos muito!')).toBeInTheDocument();
    expect((await repos.avaliacoes.daLoja()).avaliacoes[0].resposta?.texto).toBe('Sentimos muito!');
    await u.click(within(cartao).getByRole('button', { name: 'Esconder' }));
    expect(await within(cartao).findByText('Escondida')).toBeInTheDocument();
    expect((await repos.avaliacoes.daLoja()).total).toBe(0);
    await u.click(within(cartao).getByRole('button', { name: 'Mostrar' }));
    expect(await within(cartao).findByRole('button', { name: 'Esconder' })).toBeInTheDocument();
    expect((await repos.pedidos.obter(p.id))?.avaliacao?.escondida).toBeUndefined();
  });
});

describe('Configurações › Informações da loja › Avaliações (13/11/2026)', () => {
  it('desligadas sem nunca ligar; o botão liga e desliga na hora e grava na configuração da loja', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp('/adm/configuracoes', { repositorios: repos });
    const desligadas = await screen.findByRole('button', { name: 'Avaliações Desligadas' }, { timeout: 5000 });
    expect(desligadas).toHaveAttribute('aria-pressed', 'false');
    await u.click(desligadas);
    await waitFor(async () => expect((await repos.configuracao.obter()).avaliacoesLigadas).toBe(true));
    const ligadas = await screen.findByRole('button', { name: 'Avaliações Ligadas' });
    expect(ligadas).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(ligadas).toBeEnabled());
    await u.click(ligadas);
    await waitFor(async () => expect((await repos.configuracao.obter()).avaliacoesLigadas).toBe(false));
  });
});
