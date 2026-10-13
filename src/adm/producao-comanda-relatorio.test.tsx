import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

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
    comprovante: COMPROVANTE_DE_TESTE,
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
const itemAtual = () => within(screen.getByRole('navigation', { name: 'Áreas Da Administração' })).getByRole('link', { current: 'page' });

/** O produto na lista do dia, e o painel de ingredientes dele (aberto pelo botão do produto). */
const produtoNaLista = (nome: RegExp) => within(screen.getByRole('list', { name: 'Produtos' })).getByRole('listitem', { name: nome });
/** Clicar no produto abre a janela dele (não expande a lista); devolve a tabela de ingredientes da janela. */
async function abrirProduto(u: Usuario, nome: RegExp) {
  await u.click(within(produtoNaLista(nome)).getByRole('button'));
  return within(await screen.findByRole('dialog', { name: nome })).getByRole('table', { name: /^Ingredientes Necessários/ });
}

describe('ADM: Produção', () => {
  it('no menu, Produção → Ordem De Produção fica destacado; lista os produtos dos pedidos com pagamento confirmado não entregues, sem data', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }], situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...ALHO, modo: 'unidades', quantidade: 3, precoAplicado: 100, valor: 300 }], entrega: { tipo: 'entrega', data: '2026-12-31' }, situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { entrega: undefined, situacaoDaEntrega: 'Pronto', situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 5, precoAplicado: 100, valor: 500 }], situacaoDaEntrega: 'Entregue', situacaoDoPagamento: 'Confirmado' });
    // pagamento ainda não confirmado (comprovante enviado ou em análise): fica fora
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 7, precoAplicado: 100, valor: 700 }], situacaoDoPagamento: 'Comprovante enviado' });
    await criarPedido(repos, { itens: [{ ...ALHO, modo: 'unidades', quantidade: 7, precoAplicado: 100, valor: 700 }], situacaoDoPagamento: 'Em análise' });
    const excluido = await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 9, precoAplicado: 100, valor: 900 }], situacaoDoPagamento: 'Confirmado' });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    expect(await screen.findByRole('heading', { name: 'Ordem De Produção', level: 1 })).toBeInTheDocument();
    expect(itemAtual()).toHaveTextContent('Ordem De Produção');

    // sem campo de data nem filtro: entram as duas datas e o sem data; fora o pagamento não confirmado, a lixeira e o entregue
    await screen.findByRole('list', { name: 'Produtos' });
    expect(screen.getByText('Entram Na Produção Os Pedidos Com Pagamento Confirmado.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Data')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Só pagamento confirmado' })).not.toBeInTheDocument();
    expect(within(produtoNaLista(/Torta de Limão/)).getByText('3 Unidades · 3 Pedidos')).toBeInTheDocument();
    expect(within(produtoNaLista(/Alho Poró/)).getByText('3 Unidades · 1 Pedido')).toBeInTheDocument();

    // na página, só a lista de produtos; a janela do produto mostra, 3 tortas de 1.050 g de uma receita de 1.800 g: açúcar 840 g, claras 210 g
    expect(screen.queryByRole('table', { name: /Ingredientes Necessários/ })).not.toBeInTheDocument();
    const ingredientes = await abrirProduto(u, /Torta de Limão/);
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Ingredientes Necessários' })).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('840 g')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Claras/ })).getByText('210 g')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/Custo Estimado:/)).toBeInTheDocument();
    expect(screen.getByText(/Custo Estimado Total:/)).toBeInTheDocument();

    // Fechar (rodapé) fecha a janela
    const fechar = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' });
    await u.click(fechar[fechar.length - 1]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('pedido antigo por pessoa aparece no produto como "N pessoas", fica fora da lista de compras e leva o aviso', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }], situacaoDoPagamento: 'Confirmado' });
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 }], situacaoDoPagamento: 'Confirmado' });
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Produtos' });
    expect(within(produtoNaLista(/Torta de Limão/)).getByText('2 Unidades · 20 Pessoas · 2 Pedidos')).toBeInTheDocument();
    // só as 2 unidades entram: açúcar 560 g, igual ao pedido sem a linha por pessoa
    const ingredientes = await abrirProduto(u, /Torta de Limão/);
    expect(within(screen.getByRole('dialog')).getByText('Pedidos Antigos Por Pessoa Ficam Fora Da Lista De Compras.')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
  });

  it('sem pedido para produzir (só na lixeira ou já entregue), avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { situacaoDaEntrega: 'Entregue' });
    const excluido = await criarPedido(repos, { entrega: undefined });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhum Pedido Para Produzir.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Produtos' })).not.toBeInTheDocument();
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
    await u.click(await screen.findByRole('link', { name: 'Imprimir Comanda' }));

    expect(await screen.findByRole('heading', { name: /Comanda #5400/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Áreas Da Administração' }).closest('aside')).toHaveClass('print:hidden');
    const comanda = screen.getByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByAltText('Regra 3')).toBeInTheDocument();
    for (const texto of ['Entrega · Qui, 24/12 · 10:00–12:00', 'Ana Souza', '(11) 98765-4321', 'Rua A, 10, apto 2', '2 Unidades', '20 Pessoas', 'R$ 400,00', 'Confirmado', 'Fiorino branca · ABC1D23']) {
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
    expect(await within(comanda).findByText('Veículo Removido')).toBeInTheDocument();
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

    const numeros = await screen.findByRole('region', { name: 'Números Do Período' });
    expect(within(numeros).getByText('2')).toBeInTheDocument(); // pedidos
    expect(within(numeros).getByText('R$ 150,00')).toBeInTheDocument(); // total vendido
    expect(within(numeros).getByText('R$ 100,00')).toBeInTheDocument(); // confirmado
    expect(within(numeros).getByText('R$ 75,00')).toBeInTheDocument(); // ticket médio

    const porProduto = screen.getByRole('table', { name: 'Por Produto' });
    const limao = within(porProduto).getByRole('row', { name: /Torta de Limão/ });
    expect(within(limao).getByText('1 Unidade')).toBeInTheDocument();
    expect(within(limao).getByText('R$ 100,00')).toBeInTheDocument();
    const porSituacao = screen.getByRole('table', { name: 'Por Situação Do Pagamento' });
    expect(within(within(porSituacao).getByRole('row', { name: /Aguardando Pagamento/ })).getByText('R$ 50,00')).toBeInTheDocument();

    // um período sem pedidos
    const de = screen.getByLabelText('De');
    await u.clear(de);
    await u.type(de, '2025-01-01');
    const ate = screen.getByLabelText('Até');
    await u.clear(ate);
    await u.type(ate, '2025-01-31');
    expect(await screen.findByText('Nenhum Pedido No Período.')).toBeInTheDocument();
  });
});
