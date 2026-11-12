import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  return { repos, conta };
}

async function pedidoEntregue(repos: Repositorios, conta: Conta, situacaoDaEntrega: Pedido['situacaoDaEntrega'] = 'Entregue') {
  const p = await repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
  await repos.pedidos.salvar({ ...p, situacaoDaEntrega });
  return p;
}

describe('avaliar o pedido (12/11/2026)', () => {
  it('o pedido entregue mostra "Avaliar pedido"; as estrelas e o comentário vão para a avaliação, e depois só a avaliação feita', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const p = await pedidoEntregue(repos, conta);
    renderizarApp(`/meus-pedidos/${p.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Avaliar pedido' }, { timeout: 3000 }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByRole('heading', { name: 'Como foi o seu pedido?' })).toBeInTheDocument();
    const enviar = within(janela).getByRole('button', { name: 'Enviar avaliação' });
    expect(enviar).toBeDisabled();
    await u.click(within(janela).getByRole('radio', { name: '4 de 5 estrelas' }));
    await u.type(within(janela).getByLabelText('Deixe um comentário (opcional)'), 'Muito bom!');
    await u.click(enviar);
    expect(await within(janela).findByText('Obrigado pela avaliação.')).toBeInTheDocument();
    expect((await repos.pedidos.obter(p.id))?.avaliacao).toMatchObject({ nota: 4, comentario: 'Muito bom!' });
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    expect(await screen.findByText('Sua avaliação')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Avaliar pedido' })).not.toBeInTheDocument();
  });

  it('antes de entregue, nada de "Avaliar pedido" (nem em Meus pedidos)', async () => {
    const { repos, conta } = await preparar();
    await pedidoEntregue(repos, conta, 'Pronto');
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await screen.findByRole('link', { name: /#5400/ }, { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Avaliar pedido' })).not.toBeInTheDocument();
  });

  it('a vitrine mostra a média e a quantidade perto do nome, que leva à página "Avaliações" com o primeiro nome e a resposta da loja', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    const p = await pedidoEntregue(repos, conta);
    await repos.avaliacoes.avaliar(p.id, conta.id, 5, 'Perfeito');
    await repos.avaliacoes.responder(p.id, 'Obrigada!');
    renderizarApp('/', { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: /5,0.*1 avaliação/ }, { timeout: 3000 }));
    const janela = await screen.findByRole('main');
    expect(await within(janela).findByRole('heading', { name: 'Avaliações' })).toBeInTheDocument();
    expect(within(janela).getByRole('region', { name: 'Resumo das avaliações' })).toBeInTheDocument();
    expect(within(janela).getByRole('link', { name: /Voltar/ })).toHaveAttribute('href', '/');
    expect(within(janela).getByText('Ana')).toBeInTheDocument();
    expect(within(janela).queryByText(/Souza/)).not.toBeInTheDocument();
    expect(within(janela).getByText('Perfeito')).toBeInTheDocument();
    expect(within(janela).getByText('Resposta da loja')).toBeInTheDocument();
    expect(within(janela).getByText('Obrigada!')).toBeInTheDocument();
  });
});
