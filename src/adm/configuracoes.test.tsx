import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('ADM: Configurações', () => {
  it('salvar a chave PIX, o WhatsApp e o endereço de retirada grava na configuração', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/configuracoes', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Configurações', level: 1 })).toBeInTheDocument();
    await u.type(await screen.findByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.type(screen.getByLabelText('WhatsApp para contato'), '11912345678');
    expect(screen.getByLabelText('WhatsApp para contato')).toHaveValue('(11) 91234-5678');
    await u.type(screen.getByLabelText('Endereço de retirada'), '  Rua do Buffet, 100 ');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await waitFor(async () =>
      expect(await repos.configuracao.obter()).toEqual({ chavePix: 'pix@buffet.com', whatsapp: '(11) 91234-5678', enderecoRetirada: 'Rua do Buffet, 100' }),
    );
    expect(screen.queryByText(/Formas de pagamento:/)).not.toBeInTheDocument();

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
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    });
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('pix@buffet.com')).toBeInTheDocument();
  });

  it('o endereço de retirada da antiga Agenda já aparece preenchido; o endereço antigo /adm/pagamento abre Configurações', async () => {
    const u = userEvent.setup();
    localStorage.setItem('encomendas:agenda', JSON.stringify({ enderecoRetirada: 'Rua Antiga, 5', datas: [] }));
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pagamento', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Configurações', level: 1 })).toBeInTheDocument();
    expect(await screen.findByLabelText('Endereço de retirada')).toHaveValue('Rua Antiga, 5');
  });

  it('WhatsApp incompleto não salva', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/configuracoes', { repositorios: repos });
    await entrarNoAdm(u);
    await u.type(await screen.findByLabelText('WhatsApp para contato'), '1191');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('WhatsApp com DDD')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).whatsapp).toBe('');
  });
});
