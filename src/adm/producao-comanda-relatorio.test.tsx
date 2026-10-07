import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, extra: Partial<NovoPedido> = {}) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: `ana${Math.random()}@ex.com`, senha: 'segredo1' });
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'apto 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    ...extra,
  });
}

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

/** O item do menu lateral da página aberta. */
const itemAtual = () => within(screen.getByRole('navigation', { name: 'Áreas da administração' })).getByRole('link', { current: 'page' });

describe('ADM: Produção', () => {
  it('no menu, Produção → Ingredientes fica destacado; soma os produtos da data e lista os ingredientes da receita escalada', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos);
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }], situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...ALHO, modo: 'unidades', quantidade: 3, precoAplicado: 100, valor: 300 }], entrega: { tipo: 'entrega', data: '2026-12-31' } });
    const excluido = await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 9, precoAplicado: 100, valor: 900 }] });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    expect(await screen.findByRole('heading', { name: 'Produção', level: 1 })).toBeInTheDocument();
    expect(itemAtual()).toHaveTextContent('Ingredientes');

    // começa na próxima data com pedidos (24/12), sem o pedido da lixeira
    const data = screen.getByLabelText('Data') as HTMLSelectElement;
    expect(data.value).toBe('2026-12-24');
    const produtos = await screen.findByRole('table', { name: 'Produtos' });
    const linha = within(produtos).getByRole('row', { name: /Torta de Limão/ });
    expect(within(linha).getByText('2 unidades')).toBeInTheDocument();
    expect(within(produtos).queryByText(/Alho Poró/)).not.toBeInTheDocument();

    // 2 tortas de 1.050 g de uma receita de 1.800 g: açúcar 560 g (base + merengue, numa linha só), claras 140 g
    const ingredientes = screen.getByRole('table', { name: 'Ingredientes necessários' });
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(screen.getByText(/Custo estimado:/)).toBeInTheDocument();

    // só pagamento confirmado: 1 torta
    await u.click(screen.getByRole('checkbox', { name: 'Só pagamento confirmado' }));
    expect(within(within(screen.getByRole('table', { name: 'Produtos' })).getByRole('row', { name: /Torta de Limão/ })).getByText('1 unidade')).toBeInTheDocument();
    expect(within(within(screen.getByRole('table', { name: 'Ingredientes necessários' })).getByRole('row', { name: /Açúcar refinado/ })).getByText('280 g')).toBeInTheDocument();

    // outra data
    await u.click(screen.getByRole('checkbox', { name: 'Só pagamento confirmado' }));
    await u.selectOptions(data, '2026-12-31');
    expect(within(screen.getByRole('table', { name: 'Produtos' })).getByRole('row', { name: /Alho Poró/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('pedido antigo por pessoa aparece em Produtos como "N pessoas", fica fora da lista de compras e leva o aviso', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }] });
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 }] });
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const linha = within(await screen.findByRole('table', { name: 'Produtos' })).getByRole('row', { name: /Torta de Limão/ });
    expect(within(linha).getByText('2 unidades · 20 pessoas')).toBeInTheDocument();
    expect(screen.getByText('Pedidos antigos por pessoa ficam fora da lista de compras.')).toBeInTheDocument();
    // só as 2 unidades entram: açúcar 560 g, igual ao pedido sem a linha por pessoa
    const ingredientes = screen.getByRole('table', { name: 'Ingredientes necessários' });
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
  });

  it('as datas vêm só dos pedidos (nem da agenda, nem da lixeira); "Sem data" junta os sem data; sem nada, avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { entrega: undefined });
    const excluido = await criarPedido(repos, { entrega: { tipo: 'entrega', data: '2026-12-22' } });
    await repos.pedidos.excluir(excluido.id);
    // uma agenda antiga guardada não traz datas
    localStorage.setItem('encomendas:agenda', JSON.stringify({ enderecoRetirada: '', datas: [{ id: 'd', data: '2026-12-23', horarios: [], tipos: ['entrega'] }] }));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const data = (await screen.findByLabelText('Data')) as HTMLSelectElement;
    expect(within(data).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem data']);
    expect(data.value).toBe('sem-data');
    expect(within(screen.getByRole('table', { name: 'Produtos' })).getByRole('row', { name: /Torta de Limão/ })).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Só pagamento confirmado' }));
    expect(screen.getByText('Nenhum pedido para esta data.')).toBeInTheDocument();
  });
});

describe('ADM: comanda', () => {
  it('o detalhe do pedido leva à comanda, com o menu fora da impressão, com logo, cliente, endereço, itens, total, pagamento e Imprimir', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const p = await criarPedido(repos, {
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...ALHO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 },
      ],
      total: 400,
      situacaoDoPagamento: 'Confirmado',
    });
    await repos.veiculos.salvar({ id: 'v1', nome: 'Fiorino branca', placa: 'ABC1D23', motorista: 'Zé', whatsappMotorista: '' });
    await repos.pedidos.salvar({ ...p, observacoes: 'Sem lactose', veiculoId: 'v1' });
    renderizarApp(`/adm/pedidos/${p.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Imprimir comanda' }));

    expect(await screen.findByRole('heading', { name: /Comanda #0001/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Áreas da administração' }).closest('aside')).toHaveClass('print:hidden');
    const comanda = screen.getByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByAltText('Regra 3')).toBeInTheDocument();
    for (const texto of ['Entrega · qui, 24/12 · 10:00–12:00', 'Ana Souza', '(11) 98765-4321', 'Rua A, 10 - apto 2', '2 unidades', '20 pessoas', 'R$ 400,00', 'Confirmado', 'Fiorino branca · ABC1D23']) {
      expect(within(comanda).getByText(texto, { exact: false })).toBeInTheDocument();
    }
    // as observações não aparecem mais na comanda, nem nos pedidos antigos que têm
    expect(within(comanda).queryByText(/Sem lactose/)).not.toBeInTheDocument();
    expect(within(comanda).queryByText('Observações')).not.toBeInTheDocument();
    expect(within(comanda).getByText(/Torta de Limão/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('na retirada mostra "Retirada" com o endereço de retirada; sem observações nem veículo, não mostra esses campos', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: '', whatsapp: '', enderecoRetirada: 'Endereço novo da agenda, 99' });
    // o pedido guarda o endereço de retirada da época, diferente do atual de Configurações
    const p = await criarPedido(repos, { endereco: undefined, entrega: { tipo: 'retirada', data: '2026-12-24', enderecoRetirada: 'Rua da Loja, 5' } });
    renderizarApp(`/adm/pedidos/${p.id}/comanda`, { repositorios: repos });
    await entrarNoAdm(u);
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText('Rua da Loja, 5')).toBeInTheDocument();
    expect(within(comanda).queryByText(/Endereço novo da agenda/)).not.toBeInTheDocument();
    expect(within(comanda).getByText(/Retirada/)).toBeInTheDocument();
    expect(within(comanda).queryByText('Observações')).not.toBeInTheDocument();
    expect(within(comanda).queryByText('Veículo')).not.toBeInTheDocument();
  });
});

describe('ADM: comanda, veículo removido', () => {
  it('se o veículo do pedido foi removido, a comanda diz "Veículo removido" em vez do id', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const p = await criarPedido(repos);
    await repos.pedidos.salvar({ ...p, veiculoId: 'v-sumiu' });
    renderizarApp(`/adm/pedidos/${p.id}/comanda`, { repositorios: repos });
    await entrarNoAdm(u);
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(await within(comanda).findByText('Veículo removido')).toBeInTheDocument();
    expect(within(comanda).queryByText('v-sumiu')).not.toBeInTheDocument();
  });
});

describe('ADM: Relatório', () => {
  it('no menu, Relatório fica destacado; mostra os números do mês, por produto e por situação; o período muda', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...ALHO, modo: 'unidades', quantidade: 2, precoAplicado: 25, valor: 50 }], total: 50 });
    const excluido = await criarPedido(repos, { total: 999 });
    await repos.pedidos.excluir(excluido.id);
    // todos criados em dezembro (o mês de "hoje"), mais um de novembro, fora do período
    for (const p of await repos.pedidos.listar()) await repos.pedidos.salvar({ ...p, criadoEm: new Date(2026, 11, 10, 9).toISOString() });
    const novembro = await criarPedido(repos, { total: 500 });
    await repos.pedidos.salvar({ ...novembro, criadoEm: new Date(2026, 10, 30, 23).toISOString() });
    renderizarApp('/adm/relatorio', { repositorios: repos });
    await entrarNoAdm(u);

    expect(await screen.findByRole('heading', { name: 'Relatório', level: 1 })).toBeInTheDocument();
    expect(itemAtual()).toHaveTextContent('Relatório');
    expect((screen.getByLabelText('De') as HTMLInputElement).value).toBe('2026-12-01');
    expect((screen.getByLabelText('Até') as HTMLInputElement).value).toBe('2026-12-31');

    const numeros = await screen.findByRole('region', { name: 'Números do período' });
    expect(within(numeros).getByText('2')).toBeInTheDocument(); // pedidos
    expect(within(numeros).getByText('R$ 150,00')).toBeInTheDocument(); // total vendido
    expect(within(numeros).getByText('R$ 100,00')).toBeInTheDocument(); // confirmado
    expect(within(numeros).getByText('R$ 75,00')).toBeInTheDocument(); // ticket médio

    const porProduto = screen.getByRole('table', { name: 'Por produto' });
    const limao = within(porProduto).getByRole('row', { name: /Torta de Limão/ });
    expect(within(limao).getByText('1 unidade')).toBeInTheDocument();
    expect(within(limao).getByText('R$ 100,00')).toBeInTheDocument();
    const porSituacao = screen.getByRole('table', { name: 'Por situação do pagamento' });
    expect(within(within(porSituacao).getByRole('row', { name: /Aguardando pagamento/ })).getByText('R$ 50,00')).toBeInTheDocument();

    // um período sem pedidos
    const de = screen.getByLabelText('De');
    await u.clear(de);
    await u.type(de, '2025-01-01');
    const ate = screen.getByLabelText('Até');
    await u.clear(ate);
    await u.type(ate, '2025-01-31');
    expect(await screen.findByText('Nenhum pedido no período.')).toBeInTheDocument();
  });
});
