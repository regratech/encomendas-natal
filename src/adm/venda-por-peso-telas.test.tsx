import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

// A Torta de Limão da base vira "Por peso" (500 g, 1 kg), R$ 200,00 o kg; o pedido leva 2 × 1 kg = 4 unidades de 500 g.
const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const SENHA = 'entrega1';

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

async function preparar(extra: Partial<NovoPedido> = {}, repositorios?: Repositorios) {
  const repos = repositorios ?? criarRepositoriosLocais(localStorage);
  const torta = (await repos.produtos.listar()).find((p) => p.id === LIMAO.produtoId)!;
  await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [500, 1000] }, modoDePreco: 'informado', precoInformado: 200 });
  const contaId = repositorios ? (await repos.pedidos.listar())[0].contaId : (await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).id;
  const pedido = await repos.pedidos.criar({
    contaId,
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 }],
    subtotal: 400,
    total: 400,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'apto 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    ...extra,
  });
  return { repos, pedido };
}

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('item por peso nas telas da equipe (2 × 1 kg)', () => {
  it('o detalhe do pedido e a comanda mostram "2 × 1 kg"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    await entrarNoAdm(u);
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText('2 × 1 kg')).toBeInTheDocument();
    expect(within(comanda).queryByText(/unidades/)).toBeNull();
  });

  it('o detalhe do pedido mostra "2 × 1 kg"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('2 × 1 kg')).toBeInTheDocument();
  });

  // revisão final (27/11/2026): a chave das linhas era produto + modo e repetia com dois pesos do mesmo produto
  it('dois pesos do mesmo produto no pedido: o detalhe e a comanda mostram cada um na sua linha, sem chave repetida', async () => {
    const avisos = vi.spyOn(console, 'error');
    const u = userEvent.setup();
    const { repos, pedido } = await preparar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 },
        { ...LIMAO, modo: 'unidades', quantidade: 1, pesoEscolhido: 500, precoAplicado: 100, valor: 100 },
      ],
      subtotal: 500,
      total: 500,
    });
    const { unmount } = renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('2 × 1 kg')).toBeInTheDocument();
    expect(screen.getByText('1 × 500 g')).toBeInTheDocument();
    unmount();
    renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText('2 × 1 kg')).toBeInTheDocument();
    expect(within(comanda).getByText('1 × 500 g')).toBeInTheDocument();
    expect(avisos.mock.calls.flat().join(' ')).not.toMatch(/same key/);
  });

  it('a Ordem de produção mostra "2 × 1 kg" e conta 4 unidades de 500 g; a Lista de compras (Por item) conta as mesmas 4', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    const lista = await screen.findByRole('list', { name: 'Pedidos em produção' });
    expect(within(lista).getByRole('listitem', { name: `Pedido #${String(pedido.numero).padStart(4, '0')}` })).toHaveTextContent('2 × 1 kg · Torta de Limão');
    await u.click(within(lista).getByRole('button'));
    expect(within(await screen.findByRole('dialog')).getByRole('heading', { name: `Produto: ${LIMAO.nome} 4 unidades` })).toBeInTheDocument();
  });

  it('a Ordem de produção "Por item" e a Lista de compras contam 4 unidades', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/producao?visao=item', { repositorios: repos });
    await entrarNoAdm(u);
    const item = within(await screen.findByRole('listitem', { name: LIMAO.nome }));
    expect(item.getByText(/4 unidades/)).toBeInTheDocument();
    expect(item.getByText(/4 unidades \(2 × 1 kg\)/)).toBeInTheDocument();
  });

  it('"Por item" com dois pedidos lista cada linha pedida; produto por unidade fica sem parênteses', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await preparar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 1, pesoEscolhido: 500, precoAplicado: 100, valor: 100 },
        { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 2, precoAplicado: 10, valor: 20 },
      ],
      subtotal: 120,
      total: 120,
    }, repos);
    renderizarApp('/adm/producao?visao=item', { repositorios: repos });
    await entrarNoAdm(u);
    const item = within(await screen.findByRole('listitem', { name: LIMAO.nome }));
    expect(item.getByText(/5 unidades \(2 × 1 kg, 1 × 500 g\)/)).toBeInTheDocument();
    const alho = within(await screen.findByRole('listitem', { name: 'Torta Mousse de Alho Poró' }));
    expect(alho.getByText(/2 unidades/)).toBeInTheDocument();
    expect(alho.getByText(/2 unidades/).textContent).not.toContain('(');
  });

  it('o relatório soma o valor e mostra a quantidade em kg', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    for (const p of await repos.pedidos.listar()) await repos.pedidos.salvar({ ...p, criadoEm: new Date(2026, 11, 10, 9).toISOString() });
    renderizarApp('/adm/relatorio', { repositorios: repos });
    await entrarNoAdm(u);
    const linha = within(await screen.findByRole('table', { name: 'Por produto' })).getByRole('row', { name: /Torta de Limão/ });
    expect(within(linha).getByText('2 kg')).toBeInTheDocument();
    expect(within(linha).getByText('R$ 400,00')).toBeInTheDocument();
  });

  it('a tela do entregador mostra "2 × 1 kg"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar({ situacaoDaEntrega: 'Em transporte' });
    const joao = await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: SENHA });
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: joao.id });
    renderizarApp('/entregador', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), 'joao@equipe.com');
    await u.type(screen.getByLabelText('Senha'), SENHA);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await u.click(await screen.findByRole('button', { name: new RegExp(`^Abrir a comanda do pedido #${pedido.numero}`) }));
    const comanda = within(await screen.findByRole('article', { name: `Comanda do pedido #${pedido.numero}` }));
    expect(comanda.getByText('2 × 1 kg')).toBeInTheDocument();
    await waitFor(() => expect(comanda.queryByText(/unidades/)).toBeNull());
  });
});
