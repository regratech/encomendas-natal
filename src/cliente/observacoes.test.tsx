import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { MAXIMO_DAS_OBSERVACOES, observacoesLimpas } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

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
  await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
}

// Pedido de 07/10/2026: o campo Observações saiu do pagamento; o campo do pedido fica só para os dados antigos.
describe('observações do pedido (campo retirado)', () => {
  it('a limpeza do texto continua para os dados antigos', () => {
    expect(observacoesLimpas('  sem castanhas  ')).toBe('sem castanhas');
    expect(observacoesLimpas('   ')).toBeUndefined();
    expect(observacoesLimpas('x'.repeat(400))).toHaveLength(MAXIMO_DAS_OBSERVACOES);
  });

  it('o pagamento não tem mais o campo e o pedido novo não guarda observações', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await irAtePagamento(u);
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    expect(screen.queryByLabelText('Observações')).toBeNull();
    // o único campo de texto do passo é o do cupom de desconto (04/11/2026), no Resumo
    expect(screen.getAllByRole('textbox')).toEqual([screen.getByLabelText('Cupom de desconto')]);
    expect(screen.queryByPlaceholderText('Ex.: sem castanhas')).toBeNull();
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    expect(screen.queryByText('Observações')).toBeNull();
    const pedido = (await repos.pedidos.listar())[0];
    expect('observacoes' in pedido).toBe(false);
  });

  it('um pedido antigo com observação não a mostra na confirmação nem no pedido do cliente', async () => {
    const { repos, conta } = await preparar();
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      observacoes: 'sem castanhas, por favor',
    });
    expect((await repos.pedidos.obter(pedido.id))?.observacoes).toBe('sem castanhas, por favor'); // o dado antigo fica guardado
    const { unmount } = renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    expect(screen.queryByText('sem castanhas, por favor')).toBeNull();
    expect(screen.queryByText('Observações')).toBeNull();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByRole('heading', { name: /#5400/ })).toBeInTheDocument();
    expect(screen.queryByText('sem castanhas, por favor')).toBeNull();
    expect(screen.queryByText('Observações')).toBeNull();
  });
});
