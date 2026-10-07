import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { MAXIMO_DAS_OBSERVACOES, observacoesLimpas } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return { repos, conta };
}

async function irAtePagamento(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('WhatsApp', {}, { timeout: 3000 }), '11987654321');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
  await u.type(await screen.findByLabelText('CEP'), '01234567');
  await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
  await u.type(screen.getByLabelText('Número'), '120');
  await u.type(screen.getByLabelText('Bairro'), 'Centro');
  await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
  await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
}

describe('observações do pedido', () => {
  it('limpa espaços, corta em 300 e some quando vazia', () => {
    expect(observacoesLimpas('  sem castanhas  ')).toBe('sem castanhas');
    expect(observacoesLimpas('   ')).toBeUndefined();
    expect(observacoesLimpas('x'.repeat(400))).toHaveLength(MAXIMO_DAS_OBSERVACOES);
  });

  it('o cliente escreve no pagamento; o pedido guarda e a confirmação, o pedido do cliente e o ADM mostram', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const { unmount } = renderizarApp('/finalizar', { repositorios: repos });
    await irAtePagamento(u);
    const campo = await screen.findByLabelText('Observações');
    expect(campo).toHaveAttribute('placeholder', 'Ex.: sem castanhas');
    expect(campo).toHaveAttribute('maxLength', '300');
    await u.type(campo, '  sem castanhas, por favor  ');
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));

    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('sem castanhas, por favor')).toBeInTheDocument();
    const pedido = (await repos.pedidos.listar())[0];
    expect(pedido.observacoes).toBe('sem castanhas, por favor');
    unmount();

    const cliente = renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('sem castanhas, por favor')).toBeInTheDocument();
    cliente.unmount();

    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    // o ADM não mostra mais as observações (decisão da dona de 07/10)
    expect(await screen.findByRole('link', { name: 'Entrar em contato' })).toBeInTheDocument();
    expect(screen.queryByText('sem castanhas, por favor')).not.toBeInTheDocument();
  });

  it('sem observações, o pedido não guarda o campo e as telas não mostram o bloco', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await irAtePagamento(u);
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    expect(screen.queryByText('Observações')).toBeNull();
    const pedido = (await repos.pedidos.listar())[0];
    expect('observacoes' in pedido).toBe(false);
  });
});
