/**
 * Os dados guardados no Finalizar (11/11/2026, pedido da dona): o cliente não digita de novo o que já informou. Os
 * dados (nome, e-mail, WhatsApp) e o endereço vêm da conta; o que faltar na conta vem da última encomenda dele (as
 * contas de antes, ou uma retirada que não guardou o endereço). Tudo continua editável, e o que ele confirmar fica na
 * conta para a próxima vez.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';
const ENDERECO = { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'Casa 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };

async function preparar(mudar: (c: Conta) => Conta = (c) => c) {
  const repos = criarRepositoriosLocais(localStorage);
  const criada = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const conta = mudar(criada);
  await repos.contas.salvar(conta);
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return { repos, conta };
}

const pedidoDe = (conta: Conta, extra: Partial<NovoPedido> = {}): NovoPedido => ({
  contaId: conta.id,
  itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
  subtotal: 164.4,
  total: 164.4,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: ENDERECO,
  ...extra,
});

async function irParaEntrega(u: ReturnType<typeof userEvent.setup>) {
  await u.click(await screen.findByRole('button', { name: 'Continuar' }));
  await screen.findByRole('heading', { name: 'Entrega' });
}

const conferirEndereco = () => {
  expect(screen.getByLabelText('CEP')).toHaveValue('01234-567');
  expect(screen.getByLabelText('Endereço')).toHaveValue('Rua A');
  expect(screen.getByLabelText('Número')).toHaveValue('10');
  expect(screen.getByLabelText('Bairro')).toHaveValue('Centro');
  expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');
  expect(screen.getByLabelText('Estado')).toHaveValue('SP');
};

describe('os dados guardados no Finalizar', () => {
  it('da conta: nome, e-mail, WhatsApp e endereço já vêm preenchidos (e dá para mudar)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar((c) => ({ ...c, dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 97777-6666' }, endereco: ENDERECO }));
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByLabelText('Nome completo')).toHaveValue('Ana Souza');
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@ex.com');
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 97777-6666');
    await u.clear(screen.getByLabelText('WhatsApp'));
    await u.type(screen.getByLabelText('WhatsApp'), '11955554444');
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 95555-4444');
    await irParaEntrega(u);
    conferirEndereco();
  });

  it('a conta sem os dados e sem o endereço: vêm da última encomenda', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await repos.pedidos.criar(pedidoDe(conta, { dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 91111-2222' }, endereco: { ...ENDERECO, numero: '9' } }));
    await repos.pedidos.criar(pedidoDe(conta));
    renderizarApp('/finalizar', { repositorios: repos });
    // a mais nova
    expect(await screen.findByDisplayValue('(11) 98765-4321')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome completo')).toHaveValue('Ana Souza');
    await irParaEntrega(u);
    conferirEndereco();
  });

  it('a última foi uma retirada (sem endereço): o endereço vem da última que foi entregue', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await repos.pedidos.criar(pedidoDe(conta));
    const { endereco: _semEndereco, ...semEndereco } = pedidoDe(conta, { entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 1' } });
    await repos.pedidos.criar(semEndereco);
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByDisplayValue('(11) 98765-4321')).toBeInTheDocument();
    await irParaEntrega(u);
    conferirEndereco();
  });

  it('a conta com os dados pela metade: o que falta vem do nome e do e-mail da conta (e o resto da última encomenda)', async () => {
    const { repos, conta } = await preparar((c) => ({ ...c, dados: { nomeCompleto: '', email: '', whatsapp: '' } }));
    await repos.pedidos.criar(pedidoDe(conta, { dados: { nomeCompleto: 'Ana S.', email: 'outro@ex.com', whatsapp: '(11) 93333-4444' } }));
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByDisplayValue('(11) 93333-4444')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome completo')).toHaveValue('Ana Souza');
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@ex.com');
  });

  it('o que o cliente digitou não é trocado pelo da última encomenda', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar((c) => ({ ...c, dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 97777-6666' } }));
    await repos.pedidos.criar(pedidoDe(conta));
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByLabelText('WhatsApp')).toHaveValue('(11) 97777-6666');
    await irParaEntrega(u);
    // a conta não tinha endereço: vem o da encomenda; o WhatsApp da conta ficou
    conferirEndereco();
    await u.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByLabelText('WhatsApp')).toHaveValue('(11) 97777-6666');
  });
});

