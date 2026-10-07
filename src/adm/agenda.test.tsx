import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, extra: Partial<NovoPedido> = {}) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: `ana${Math.random()}@ex.com`, senha: 'segredo1' });
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    ...extra,
  });
}

describe('ADM: Agenda', () => {
  it('a aba Agenda vem logo depois de Entregas', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/agenda', { repositorios: criarRepositoriosLocais(localStorage) });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Agenda', level: 1 })).toBeInTheDocument();
    const abas = within(screen.getByRole('navigation', { name: 'Áreas da administração' })).getAllByRole('link').map((l) => l.textContent);
    expect(abas.indexOf('Agenda')).toBe(abas.indexOf('Entregas') + 1);
  });

  it('começa vazia; cadastra prazo, retirada e uma data com horários, limite e tipo; salva e mostra "Salvo"', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/agenda', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhuma data ainda.')).toBeInTheDocument();
    expect(screen.getByLabelText('Prazo final')).toHaveValue('');
    expect(screen.getByLabelText('Endereço de retirada')).toHaveValue('');

    fireEvent.change(screen.getByLabelText('Prazo final'), { target: { value: '2026-12-21T18:00' } });
    await u.type(screen.getByLabelText('Endereço de retirada'), 'Rua do Buffet, 100');
    await u.click(screen.getByRole('button', { name: 'Adicionar data' }));
    const data = screen.getByRole('group', { name: 'Data 1' });
    fireEvent.change(within(data).getByLabelText('Data'), { target: { value: '2026-12-24' } });
    await u.type(within(data).getByLabelText('Limite de pedidos'), '20');
    await u.click(within(data).getByRole('checkbox', { name: 'Retirada' }));
    await u.click(within(data).getByRole('button', { name: 'Adicionar horário' }));
    await u.type(within(data).getByLabelText('Horário 1'), '10001200');
    expect(within(data).getByLabelText('Horário 1')).toHaveValue('10:00–12:00');
    await u.click(within(data).getByRole('button', { name: 'Adicionar horário' }));
    await u.type(within(data).getByLabelText('Horário 2'), '14001600');

    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const salva = await repos.agenda.obter();
    expect(salva).toEqual({
      prazoFinal: '2026-12-21T18:00',
      enderecoRetirada: 'Rua do Buffet, 100',
      datas: [{ id: expect.any(String), data: '2026-12-24', horarios: ['10:00–12:00', '14:00–16:00'], limite: 20, tipos: ['entrega'] }],
    });
  });

  it('erros: data vazia, horário errado e limite zero não salvam', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/agenda', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Adicionar data' }));
    const data = screen.getByRole('group', { name: 'Data 1' });
    await u.type(within(data).getByLabelText('Limite de pedidos'), '0');
    await u.click(within(data).getByRole('button', { name: 'Adicionar horário' }));
    await u.type(within(data).getByLabelText('Horário 1'), '1200');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(within(data).getByText('Escolha a data')).toBeInTheDocument();
    expect(within(data).getByText('Número inteiro a partir de 1')).toBeInTheDocument();
    expect(within(data).getByText('Use o formato 10:00–12:00')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect(await repos.agenda.obter()).toEqual({ enderecoRetirada: '', datas: [] });
  });

  it('mostra quantos pedidos já há em cada data e remove horário e data', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.agenda.salvar({
      enderecoRetirada: '',
      datas: [
        { id: 'a', data: '2026-12-23', horarios: ['10:00–12:00', '14:00–16:00'], tipos: ['entrega'] },
        { id: 'b', data: '2026-12-24', horarios: [], tipos: ['entrega'] },
      ],
    });
    await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-23' } });
    await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-23' } });
    const excluido = await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-23' } });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/agenda', { repositorios: repos });
    await entrarNoAdm(u);
    const primeira = await screen.findByRole('group', { name: 'Data 1' });
    expect(within(primeira).getByText('2 pedidos')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Data 2' })).getByText('0 pedidos')).toBeInTheDocument();

    await u.click(within(primeira).getByRole('button', { name: 'Remover horário 1' }));
    await u.click(within(screen.getByRole('group', { name: 'Data 2' })).getByRole('button', { name: 'Remover data 24/12' }));
    expect(screen.queryByRole('alertdialog')).toBeNull(); // sem pedidos, remove direto
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Salvo');
    await waitFor(async () => expect((await repos.agenda.obter()).datas).toEqual([{ id: 'a', data: '2026-12-23', horarios: ['14:00–16:00'], tipos: ['entrega'] }]));
  });

  it('remover uma data que já tem pedidos pergunta antes', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.agenda.salvar({ enderecoRetirada: '', datas: [{ id: 'a', data: '2026-12-23', horarios: [], tipos: ['entrega'] }] });
    await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-23' } });
    await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-23' } });
    renderizarApp('/adm/agenda', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Remover data 23/12' }));
    const aviso = screen.getByRole('alertdialog');
    expect(within(aviso).getByText('Esta data tem 2 pedidos. Remover mesmo assim?')).toBeInTheDocument();
    await u.click(within(aviso).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('group', { name: 'Data 1' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Remover data 23/12' }));
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remover' }));
    expect(screen.queryByRole('group', { name: 'Data 1' })).toBeNull();
    expect(screen.getByText('Nenhuma data ainda.')).toBeInTheDocument();
  });
});

describe('ADM: a entrega do pedido aparece', () => {
  it('na lista, no detalhe e no cartão do Kanban', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.agenda.salvar({ enderecoRetirada: 'Rua do Buffet, 100', datas: [] });
    const pedido = await criarPedido(repos, { endereco: undefined, entrega: { tipo: 'retirada', data: '2026-12-24', horario: '10:00–12:00', enderecoRetirada: 'Rua Antiga, 5' } });
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const linha = await screen.findByRole('link', { name: /#0001/ });
    expect(within(linha).getByText('Retirada · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();

    await u.click(linha);
    expect(await screen.findByText('Retirada · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
    expect(screen.getByText('Rua Antiga, 5')).toBeInTheDocument(); // a cópia guardada no pedido, não a agenda de hoje
    expect(screen.queryByText('Rua do Buffet, 100')).toBeNull();
    expect(pedido.endereco).toBeUndefined();

    await u.click(screen.getByRole('link', { name: 'Entregas' }));
    const coluna = await screen.findByRole('region', { name: 'A preparar' });
    expect(within(coluna).getByText('Retirada · qui, 24/12 · 10:00–12:00')).toBeInTheDocument();
  });
});
