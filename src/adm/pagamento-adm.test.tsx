import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('ADM: pagamento', () => {
  it('salvar a chave PIX e o WhatsApp grava na configuração', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pagamento', { repositorios: repos });
    await entrarNoAdm(u);
    await u.type(await screen.findByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.type(screen.getByLabelText('WhatsApp para contato'), '11912345678');
    expect(screen.getByLabelText('WhatsApp para contato')).toHaveValue('(11) 91234-5678');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await waitFor(async () => expect(await repos.configuracao.obter()).toEqual({ chavePix: 'pix@buffet.com', whatsapp: '(11) 91234-5678' }));
    expect(screen.getByText(/Formas de pagamento: PIX ativo/)).toBeInTheDocument();

    // a tela do cliente passa a mostrar a chave gravada
    cleanup();
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix',
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    });
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('pix@buffet.com')).toBeInTheDocument();
  });

  it('WhatsApp incompleto não salva', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pagamento', { repositorios: repos });
    await entrarNoAdm(u);
    await u.type(await screen.findByLabelText('WhatsApp para contato'), '1191');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('WhatsApp com DDD')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).whatsapp).toBe('');
  });
});
