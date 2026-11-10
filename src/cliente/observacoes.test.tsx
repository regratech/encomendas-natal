import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { MAXIMO_DAS_OBSERVACOES, MENSAGEM_OBSERVACAO_LONGA, observacoesLimpas } from '@/dominio/pedidos';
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


// Pedido de 07/10/2026: o campo Observações saiu do pagamento. Pedido de 10/11/2026: a Observação volta, opcional.
describe('observação do pedido', () => {
  it('a limpeza do texto: sem espaços nas pontas, sem caracteres de controle, com as quebras de linha; vazia não conta', () => {
    expect(observacoesLimpas('  sem castanhas  ')).toBe('sem castanhas');
    expect(observacoesLimpas('   ')).toBeUndefined();
    expect(observacoesLimpas('linha 1\r\nlinha\u0000 2\ttab')).toBe('linha 1\nlinha 2\ttab');
    expect(observacoesLimpas('x'.repeat(600))).toHaveLength(600); // o tamanho é conferido ao criar o pedido
    expect(MAXIMO_DAS_OBSERVACOES).toBe(500);
  });

  it('o pagamento tem o campo opcional, antes de confirmar; o texto vai com o pedido', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await irAtePagamento(u);
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    const campo = screen.getByLabelText('Observação (opcional)');
    expect(campo.tagName).toBe('TEXTAREA');
    expect(campo).toHaveAttribute('maxLength', '500');
    expect(campo).toHaveAttribute('placeholder', 'Alguma informação sobre a encomenda?');
    await u.type(campo, '  Sem castanhas.{Enter}Tocar o interfone 2x  ');
    expect(screen.getByText('39/500')).toBeInTheDocument();
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    const pedido = (await repos.pedidos.listar())[0];
    expect(pedido.observacoes).toBe('Sem castanhas.\nTocar o interfone 2x');
  });

  it('sem escrever nada, o pedido novo não guarda o campo', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await irAtePagamento(u);
    await u.type(await screen.findByLabelText('Observação (opcional)'), '   ');
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    const pedido = (await repos.pedidos.listar())[0];
    expect('observacoes' in pedido).toBe(false);
  });

  it('mais de 500 letras é recusado ao criar o pedido', async () => {
    const { repos, conta } = await preparar();
    const novo = {
      contaId: conta.id,
      itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades' as const, quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix' as const,
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento' as const,
      situacaoDaEntrega: 'A preparar' as const,
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    };
    await expect(repos.pedidos.criar({ ...novo, observacoes: 'x'.repeat(501) })).rejects.toThrow(MENSAGEM_OBSERVACAO_LONGA);
    expect(await repos.pedidos.listar()).toEqual([]);
    expect((await repos.pedidos.criar({ ...novo, observacoes: 'x'.repeat(500) })).observacoes).toHaveLength(500);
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
