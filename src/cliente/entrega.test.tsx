import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';
const AGORA = new Date(2026, 11, 20, 10, 0); // dom, 20/12/2026
const RETIRADA = 'Rua do Buffet, 100 - Centro';

/** `enderecoRetirada`: o endereço de retirada de Configurações (vazio = sem retirada no local). */
async function preparar(enderecoRetirada = '') {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return { repos, conta };
}

function pedidoDe(conta: Conta, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    ...extra,
  };
}

type Usuario = ReturnType<typeof userEvent.setup>;

async function passarDosDados(u: Usuario) {
  await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
  await screen.findByRole('heading', { name: 'Entrega' });
}

async function preencherEndereco(u: Usuario) {
  await u.type(screen.getByLabelText('CEP'), '01234567');
  await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
  await u.type(screen.getByLabelText('Número'), '120');
  await u.type(screen.getByLabelText('Bairro'), 'Centro');
  await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
  await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
  await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
}

beforeEach(() => {
  vi.spyOn(relogio, 'agora').mockReturnValue(AGORA);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('finalizar: passo Entrega (sem Agenda)', () => {
  it('a trilha é Seus dados · Entrega · Pagamento', async () => {
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    const trilha = await screen.findByRole('navigation', { name: 'Passos da encomenda' });
    expect(within(trilha).getAllByRole('button').map((b) => b.textContent)).toEqual(['1. Seus dados', '2. Entrega', '3. Pagamento']);
  });

  it('sem endereço de retirada: não oferece retirada, não pede data nem horário e segue só com o endereço', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Data' })).toBeNull();
    expect(screen.queryByText(/datas/i)).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Entrega' })).toBeInTheDocument(); // falta o endereço
    await preencherEndereco(u);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u);
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));
    await screen.findByRole('heading', { name: 'Encomenda recebida!' });
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'entrega' });
    expect(pedido.endereco?.logradouro).toBe('Rua das Flores');
    expect(screen.getAllByText('Entrega').length).toBeGreaterThan(0);
  });

  it('retirar no local: some o endereço, mostra o local; o pedido guarda o endereço de retirada e a confirmação o mostra', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar(RETIRADA);
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    expect(screen.getByRole('radio', { name: 'Receber em casa' })).toHaveAttribute('aria-checked', 'true');
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    expect(screen.queryByLabelText('CEP')).toBeNull();
    expect(screen.getByText(RETIRADA)).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Data' })).toBeNull();
    // na retirada não há preferência de horário para receber (16/10/2026)
    expect(screen.queryByLabelText('Horário para receber o pedido')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u);
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));

    await screen.findByRole('heading', { name: 'Encomenda recebida!' });
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Retirada')).toBeInTheDocument();
    expect(within(resumo).getByText(RETIRADA)).toBeInTheDocument();
    expect(within(resumo).queryByRole('heading', { name: 'Endereço de entrega' })).toBeNull();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'retirada', enderecoRetirada: RETIRADA });
    expect(pedido.endereco).toBeUndefined();
    expect(pedido.horarioParaReceber).toBeUndefined();
    // quem retira é a própria cliente; sem horário configurado, a retirada é combinada
    expect(pedido.responsavelPelaRetirada).toEqual({ nome: 'Ana Souza', contato: '(11) 98765-4321' });
    expect(pedido.horarioDaRetirada).toBeUndefined();
    expect(within(resumo).getByText('Combinar o horário com o buffet')).toBeInTheDocument();
    // o endereço guardado na conta continua o mesmo
    expect((await repos.contas.obter(conta.id))?.endereco?.logradouro).toBe('Rua A');
  });

  it('a confirmação mostra o endereço de retirada guardado no pedido, mesmo que Configurações mude depois', async () => {
    const { repos, conta } = await preparar('Rua Nova, 9');
    const pedido = await repos.pedidos.criar(pedidoDe(conta, { endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua Antiga, 5' } }));
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Rua Antiga, 5')).toBeInTheDocument();
    expect(within(resumo).queryByText('Rua Nova, 9')).toBeNull();
  });

  it('a retirada foi desligada em Configurações enquanto o cliente pagava: não registra', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar(RETIRADA);
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: '' });
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('A retirada no local não está mais disponível. Volte ao passo Entrega.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('retirada desligada no meio do Finalizar: volta para "Receber em casa" (com endereço) e o pedido fecha em casa', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar(RETIRADA);
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: '' });
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('A retirada no local não está mais disponível. Volte ao passo Entrega.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(0);

    await u.click(screen.getByRole('button', { name: '2. Entrega' }));
    expect(await screen.findByLabelText('CEP')).toBeInTheDocument(); // a escolha voltou para "Receber Em Casa"
    expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
    await preencherEndereco(u);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));
    await waitFor(async () => expect(await repos.pedidos.listar()).toHaveLength(1));
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'entrega' });
    expect(pedido.endereco?.logradouro).toBe('Rua das Flores');
  });

  it('a loja não tem mais prazo: nada de "Encomendas encerradas", mesmo com uma agenda antiga guardada', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    localStorage.setItem('encomendas:agenda', JSON.stringify({ prazoFinal: '2026-12-20T09:00', enderecoRetirada: '', datas: [] }));
    renderizarApp('/', { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: 'Ver sacola' }));
    expect(await screen.findByRole('button', { name: 'Continuar pedido' })).toBeEnabled();
    expect(screen.queryByText('Encomendas encerradas.')).toBeNull();
  });
});

describe('CEP', () => {
  it('com 8 números, busca no ViaCEP e preenche endereço, bairro, cidade e UF', async () => {
    const u = userEvent.setup();
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' }) });
    vi.stubGlobal('fetch', f);
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.type(screen.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Praça da Sé'));
    expect(f).toHaveBeenCalledWith('https://viacep.com.br/ws/01001000/json/');
    expect(screen.getByLabelText('Bairro')).toHaveValue('Sé');
    expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');
    expect(screen.getByLabelText('Estado')).toHaveValue('SP');
  });

  it('sem resposta: "CEP não encontrado.", os campos continuam livres e a encomenda segue', async () => {
    const u = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('rede')));
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await preencherEndereco(u);
    expect(await screen.findByText('CEP não encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua das Flores');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Confirmar encomenda' })).toBeInTheDocument();
  });
});

describe('pedidos antigos com data e horário (da época da Agenda)', () => {
  async function comPedido(repos: Repositorios, conta: Conta) {
    return repos.pedidos.criar(pedidoDe(conta, { entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' } }));
  }
  it('continuam mostrando a data e o horário em Meus pedidos e no pedido', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await comPedido(repos, conta);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ });
    expect(within(link).getByText('Entrega · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
    await u.click(link);
    expect(await screen.findByText('Entrega · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
  });
});
