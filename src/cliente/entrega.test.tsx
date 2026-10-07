import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { Agenda } from '@/dominio/agenda';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';
const AGORA = new Date(2026, 11, 20, 10, 0); // dom, 20/12/2026

const AGENDA: Agenda = {
  enderecoRetirada: 'Rua do Buffet, 100 - Centro',
  datas: [
    { id: 'd19', data: '2026-12-19', horarios: ['10:00–12:00'], tipos: ['entrega', 'retirada'] }, // já passou
    { id: 'd23', data: '2026-12-23', horarios: ['09:00–11:00'], limite: 1, tipos: ['entrega'] }, // cheia
    { id: 'd24', data: '2026-12-24', horarios: ['10:00–12:00', '14:00–16:00'], tipos: ['entrega'] },
    { id: 'd22', data: '2026-12-22', horarios: ['15:00–17:00'], tipos: ['retirada'] },
  ],
};

async function preparar(agenda?: Agenda) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  if (agenda) await repos.agenda.salvar(agenda);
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
}

beforeEach(() => {
  vi.spyOn(relogio, 'agora').mockReturnValue(AGORA);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('finalizar: passo Entrega', () => {
  it('a trilha é Seus dados · Entrega · Pagamento', async () => {
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    const trilha = await screen.findByRole('navigation', { name: 'Passos da encomenda' });
    expect(within(trilha).getAllByRole('button').map((b) => b.textContent)).toEqual(['1. Seus dados', '2. Entrega', '3. Pagamento']);
  });

  it('sem agenda: avisa que as datas virão em breve, não oferece retirada e segue só com o endereço', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    expect(screen.getByText('As datas serão informadas em breve.')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
    await preencherEndereco(u);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));
    await screen.findByRole('heading', { name: 'Encomenda recebida!' });
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'entrega' });
    expect(pedido.endereco?.logradouro).toBe('Rua das Flores');
  });

  it('receber em casa: só datas futuras com vaga; data e horário obrigatórios; o pedido guarda os dois', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar(AGENDA);
    await repos.pedidos.criar(pedidoDe(conta, { entrega: { tipo: 'entrega', data: '2026-12-23', horario: '09:00–11:00' } }));
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    expect(screen.getByRole('radio', { name: 'Receber em casa' })).toHaveAttribute('aria-checked', 'true');
    const datas = screen.getByRole('radiogroup', { name: 'Data' });
    expect(within(datas).getAllByRole('radio').map((r) => r.textContent)).toEqual(['qui, 24/12']);

    await preencherEndereco(u);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText('Escolha a data')).toBeInTheDocument();
    await u.click(within(datas).getByRole('radio', { name: 'qui, 24/12' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByText('Escolha a data')).toBeNull();
    expect(screen.getByText('Escolha o horário')).toBeInTheDocument();
    await u.click(within(screen.getByRole('radiogroup', { name: 'Horário' })).getByRole('radio', { name: '14:00–16:00' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));
    await screen.findByRole('heading', { name: 'Encomenda recebida!' });
    expect(screen.getByText('Entrega · qui, 24/12 · 14:00–16:00')).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'entrega', data: '2026-12-24', horario: '14:00–16:00' });
  });

  it('retirar no local: some o endereço, mostra o local e as datas de retirada; a confirmação mostra o endereço de retirada', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar(AGENDA);
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    expect(screen.queryByLabelText('CEP')).toBeNull();
    expect(screen.getByText('Rua do Buffet, 100 - Centro')).toBeInTheDocument();
    const datas = screen.getByRole('radiogroup', { name: 'Data' });
    expect(within(datas).getAllByRole('radio').map((r) => r.textContent)).toEqual(['ter, 22/12']);
    await u.click(within(datas).getByRole('radio', { name: 'ter, 22/12' }));
    await u.click(screen.getByRole('radio', { name: '15:00–17:00' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar encomenda' }));

    await screen.findByRole('heading', { name: 'Encomenda recebida!' });
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Retirada · ter, 22/12 · 15:00–17:00')).toBeInTheDocument();
    expect(within(resumo).getByText('Rua do Buffet, 100 - Centro')).toBeInTheDocument();
    expect(within(resumo).queryByRole('heading', { name: 'Endereço de entrega' })).toBeNull();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.entrega).toEqual({ tipo: 'retirada', data: '2026-12-22', horario: '15:00–17:00', enderecoRetirada: 'Rua do Buffet, 100 - Centro' });
    expect(pedido.endereco).toBeUndefined();
    // o endereço guardado na conta continua o mesmo
    expect((await repos.contas.obter(conta.id))?.endereco?.logradouro).toBe('Rua A');
  });

  it('a confirmação mostra o endereço de retirada guardado no pedido, mesmo que a agenda mude depois', async () => {
    const { repos, conta } = await preparar({ ...AGENDA, enderecoRetirada: 'Rua Nova, 9' });
    const pedido = await repos.pedidos.criar(
      pedidoDe(conta, { endereco: undefined, entrega: { tipo: 'retirada', data: '2026-12-22', enderecoRetirada: 'Rua Antiga, 5' } }),
    );
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Rua Antiga, 5')).toBeInTheDocument();
    expect(within(resumo).queryByText('Rua Nova, 9')).toBeNull();
  });

  it('todas as datas de entrega lotadas: avisa, não deixa continuar; trocar para retirada segue', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({
      ...AGENDA,
      datas: [
        { id: 'd23', data: '2026-12-23', horarios: [], limite: 1, tipos: ['entrega'] },
        { id: 'd22', data: '2026-12-22', horarios: [], tipos: ['retirada'] },
      ],
    });
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    await repos.pedidos.criar(pedidoDe(conta, { entrega: { tipo: 'entrega', data: '2026-12-23' } }));
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    expect(screen.getByText('Não há mais datas disponíveis para entrega.')).toBeInTheDocument();
    expect(screen.queryByText('As datas serão informadas em breve.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    expect(screen.queryByText('Não há mais datas disponíveis para entrega.')).toBeNull();
    await u.click(screen.getByRole('radio', { name: 'ter, 22/12' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Confirmar encomenda' })).toBeInTheDocument();
  });

  it('todas as datas de retirada passaram: avisa com o tipo', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ ...AGENDA, datas: [{ id: 'd19', data: '2026-12-19', horarios: [], tipos: ['retirada'] }] });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    expect(screen.getByText('Não há mais datas disponíveis para retirada.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  it('o prazo passou enquanto o cliente pagava: não registra', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ ...AGENDA, prazoFinal: '2026-12-20T11:00' });
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'qui, 24/12' }));
    await u.click(screen.getByRole('radio', { name: '10:00–12:00' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 11, 30));
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Encomendas encerradas.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('o horário escolhido saiu da agenda enquanto o cliente pagava: não registra', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar(AGENDA);
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'qui, 24/12' }));
    await u.click(screen.getByRole('radio', { name: '14:00–16:00' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    await repos.agenda.salvar({ ...AGENDA, datas: AGENDA.datas.map((d) => (d.id === 'd24' ? { ...d, horarios: ['10:00–12:00'] } : d)) });
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Esse horário não está mais disponível. Volte ao passo Entrega e escolha outro.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('a ADM pôs datas enquanto o cliente pagava sem data: não registra sem data', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    await repos.agenda.salvar(AGENDA);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Volte ao passo Entrega e escolha a data.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('se a data esgotou enquanto o cliente pagava, não registra e pede outra data', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ ...AGENDA, datas: [{ id: 'd24', data: '2026-12-24', horarios: [], limite: 1, tipos: ['entrega'] }] });
    await repos.contas.salvar({ ...conta, endereco: pedidoDe(conta).endereco });
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await u.click(screen.getByRole('radio', { name: 'qui, 24/12' }));
    await u.click(screen.getByRole('button', { name: 'Continuar' })); // data sem horários: o horário não é pedido
    await screen.findByRole('button', { name: 'Confirmar encomenda' });
    await repos.pedidos.criar(pedidoDe(conta, { entrega: { tipo: 'entrega', data: '2026-12-24' } }));
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Essa data não tem mais vaga. Volte ao passo Entrega e escolha outra.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toHaveLength(1);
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

  it('sem resposta: "CEP não encontrado", os campos continuam livres e a encomenda segue', async () => {
    const u = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('rede')));
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await passarDosDados(u);
    await preencherEndereco(u);
    expect(await screen.findByText('CEP não encontrado')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua das Flores');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Confirmar encomenda' })).toBeInTheDocument();
  });
});

describe('prazo final', () => {
  it('depois do prazo a loja mostra "Encomendas encerradas" e não deixa finalizar', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ ...AGENDA, prazoFinal: '2026-12-20T09:00' });
    renderizarApp('/', { repositorios: repos });
    expect(await screen.findByText('Encomendas encerradas.')).toBeInTheDocument();
    await u.click(await screen.findByRole('button', { name: 'Ver sacola' }));
    expect(screen.getByRole('button', { name: 'Finalizar encomenda' })).toBeDisabled();
  });

  it('abrir /finalizar depois do prazo mostra o aviso, sem os passos', async () => {
    const { repos } = await preparar({ ...AGENDA, prazoFinal: '2026-12-20T09:00' });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByText('Encomendas encerradas.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome completo')).toBeNull();
  });

  it('antes do prazo, tudo normal', async () => {
    const { repos } = await preparar({ ...AGENDA, prazoFinal: '2026-12-21T18:00' });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByLabelText('Nome completo')).toBeInTheDocument();
    expect(screen.queryByText('Encomendas encerradas.')).toBeNull();
  });
});

describe('a entrega aparece nos pedidos do cliente', () => {
  async function comPedido(repos: Repositorios, conta: Conta) {
    return repos.pedidos.criar(pedidoDe(conta, { entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' } }));
  }
  it('em Meus pedidos e no pedido', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    await comPedido(repos, conta);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#0001/ });
    expect(within(link).getByText('Entrega · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
    await u.click(link);
    expect(await screen.findByText('Entrega · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
  });
});
