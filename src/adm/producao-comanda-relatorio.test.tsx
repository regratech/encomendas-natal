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
const itemAtual = () => within(screen.getByRole('navigation', { name: 'Áreas da Administração' })).getByRole('link', { current: 'page' });

/** O pedido na Ordem de Produção. */
const pedidoNaLista = (numero: number) => within(screen.getByRole('list', { name: 'Pedidos em Produção' })).getByRole('listitem', { name: `Pedido #${String(numero).padStart(4, '0')}` });
/** Clicar no pedido abre a janela dele; devolve a tabela de ingredientes da janela. */
async function abrirPedido(u: Usuario, numero: number) {
  await u.click(within(pedidoNaLista(numero)).getByRole('button'));
  return within(await screen.findByRole('dialog')).getAllByRole('table', { name: /^Ingredientes e Materiais: / })[0];
}

describe('ADM: Produção', () => {
  it('Produção é um grupo do menu (Ordem de Produção, Lista de Compras e Cozinha), sem abas na página; a Ordem de Produção lista os pedidos com pagamento confirmado não entregues; cada um abre com os ingredientes dele', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    const b = await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }], situacaoDoPagamento: 'Confirmado' });
    const c = await criarPedido(repos, { itens: [{ ...ALHO, modo: 'unidades', quantidade: 3, precoAplicado: 100, valor: 300 }], entrega: { tipo: 'entrega', data: '2026-12-31' }, situacaoDoPagamento: 'Confirmado' });
    const d = await criarPedido(repos, { entrega: undefined, situacaoDaEntrega: 'Pronto', situacaoDoPagamento: 'Confirmado' });
    const entregue = await criarPedido(repos, { situacaoDaEntrega: 'Entregue', situacaoDoPagamento: 'Confirmado' });
    // pagamento ainda não confirmado (comprovante enviado ou em análise): fica fora
    const enviado = await criarPedido(repos, { situacaoDoPagamento: 'Comprovante enviado' });
    const excluido = await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    expect(await screen.findByRole('heading', { name: 'Ordem de Produção', level: 1 })).toBeInTheDocument();
    expect(itemAtual()).toHaveTextContent('Ordem de Produção');
    expect(screen.queryByRole('navigation', { name: 'Produção' })).toBeNull();

    await screen.findByRole('list', { name: 'Pedidos em Produção' });
    expect(screen.getByText('Entram na Produção os Pedidos com Pagamento Confirmado. Cada Pedido Vai Inteiro para a Cozinha.')).toBeInTheDocument();
    const numeros = within(screen.getByRole('list', { name: 'Pedidos em Produção' })).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'));
    expect(numeros).toEqual([a, b, c, d].map((p) => `Pedido #${String(p.numero).padStart(4, '0')}`));
    for (const fora of [entregue, enviado, excluido]) expect(numeros).not.toContain(`Pedido #${String(fora.numero).padStart(4, '0')}`);
    expect(pedidoNaLista(b.numero)).toHaveTextContent('2 Unidades · Torta de Limão');
    expect(pedidoNaLista(b.numero)).toHaveTextContent('Entrega · Qui, 24/12 · 10:00–12:00');

    // a janela do pedido: 2 tortas de 1.050 g de uma receita de 1.800 g: açúcar 560 g, claras 140 g
    expect(screen.queryByRole('table', { name: /Ingredientes e Materiais/ })).not.toBeInTheDocument();
    const ingredientes = await abrirPedido(u, b.numero);
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: `Produto: ${LIMAO.nome} 2 Unidades` })).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/Custo Estimado do Pedido:/)).toBeInTheDocument();

    const fechar = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' });
    await u.click(fechar[fechar.length - 1]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('pedido antigo por pessoa fica fora da lista de compras e leva o aviso', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const p = await criarPedido(repos, {
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...LIMAO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 },
      ],
      situacaoDoPagamento: 'Confirmado',
    });
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Pedidos em Produção' });
    expect(pedidoNaLista(p.numero)).toHaveTextContent('20 Pessoas');
    // só as 2 unidades entram: açúcar 560 g
    const ingredientes = await abrirPedido(u, p.numero);
    expect(within(screen.getByRole('dialog')).getByText('Pedido Antigo por Pessoa: Fica Fora da Lista de Compras.')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
  });

  it('um bloco por produto ("Produto: …"): ingredientes, quantidades e etapas de cada um, sem misturar; o ingrediente comum não é contado duas vezes na Lista de Compras', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const p = await criarPedido(repos, {
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...ALHO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 },
      ],
      situacaoDoPagamento: 'Confirmado',
    });
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Pedidos em Produção' });
    await u.click(within(pedidoNaLista(p.numero)).getByRole('button'));
    const janela = within(await screen.findByRole('dialog'));
    // um bloco por produto, na ordem do pedido, cada um com o seu título
    expect(janela.getAllByRole('region', { name: /^Produto: / }).map((b) => b.querySelector('h3')!.textContent)).toEqual([`Produto: ${LIMAO.nome}2 Unidades`, `Produto: ${ALHO.nome}1 Unidade`]);
    const limao = within(janela.getByRole('table', { name: `Ingredientes e Materiais: ${LIMAO.nome}` }));
    const alho = within(janela.getByRole('table', { name: `Ingredientes e Materiais: ${ALHO.nome}` }));
    // cada bloco só com o que é dele: as claras só no limão
    expect(within(limao.getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(alho.queryByRole('row', { name: /Claras/ })).toBeNull();
    // a manteiga aparece nos dois, cada um com a sua quantidade (116,7 g e 147 g), nunca a soma
    expect(within(limao.getByRole('row', { name: /Manteiga sem sal/i })).getByText('116,7 g')).toBeInTheDocument();
    expect(within(alho.getByRole('row', { name: /manteiga sem sal/i })).getByText('147 g')).toBeInTheDocument();
    // as etapas de cada produto ficam no bloco dele
    expect(janela.getByRole('list', { name: `Etapas de Produção: ${LIMAO.nome}` })).toBeInTheDocument();
    expect(janela.getByRole('list', { name: `Etapas de Produção: ${ALHO.nome}` })).toBeInTheDocument();

    // marcar a manteiga num bloco marca nos dois e vai uma vez só para a lista (com a soma do pedido)
    await u.click(limao.getByRole('checkbox', { name: /^Falta: manteiga sem sal$/i }));
    await waitFor(() => expect(alho.getByRole('checkbox', { name: /^Falta: manteiga sem sal$/i })).toBeChecked());
    const manteiga = (await repos.compras.listar()).filter((i) => i.chave === 'manteiga sem sal');
    expect(manteiga).toHaveLength(1);
    expect(manteiga[0].partes).toHaveLength(1);
    expect(manteiga[0].partes[0].quantidade).toBeCloseTo((116.6667 + 147) * 1, 0);
  });

  it('sem pedido para produzir (só na lixeira ou já entregue), avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { situacaoDaEntrega: 'Entregue' });
    const excluido = await criarPedido(repos, { entrega: undefined });
    await repos.pedidos.excluir(excluido.id);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhum Pedido para Produzir.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos em Produção' })).not.toBeInTheDocument();
  });
});

describe('ADM: Ordem de Produção "Por Item" (pedido da dona de 16/10/2026)', () => {
  const visoes = () => within(screen.getByRole('group', { name: 'Ver a Produção' }));
  const itemNaLista = (nome: string) => within(screen.getByRole('list', { name: 'Produtos em Produção' })).getByRole('listitem', { name: nome });
  const numero = (n: number) => `#${String(n).padStart(4, '0')}`;

  it('"Por Pedido" (como hoje) e "Por Item": agrupa os pedidos confirmados por produto, soma as unidades, diz quais pedidos e mostra os ingredientes do total', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }, { ...ALHO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }], situacaoDoPagamento: 'Confirmado' });
    const b = await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    // sem pagamento confirmado fica fora, como no "Por Pedido"
    await criarPedido(repos, { itens: [{ ...LIMAO, modo: 'unidades', quantidade: 5, precoAplicado: 100, valor: 500 }], situacaoDoPagamento: 'Comprovante enviado' });
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Pedidos em Produção' });
    // a escolha fica no alto; começa em "Por Pedido"
    expect(visoes().getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Por Pedido', 'true'],
      ['Por Item', 'false'],
    ]);

    await u.click(visoes().getByRole('button', { name: 'Por Item' }));
    expect(visoes().getByRole('button', { name: 'Por Item' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: 'Pedidos em Produção' })).toBeNull();
    const nomes = within(screen.getByRole('list', { name: 'Produtos em Produção' })).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'));
    expect(nomes).toEqual([LIMAO.nome, ALHO.nome].sort((x, y) => x.localeCompare(y, 'pt-BR')));
    // a Torta de Limão: 1 unidade em cada pedido = 2 unidades, com os dois pedidos
    const limao = within(itemNaLista(LIMAO.nome));
    expect(limao.getByRole('heading', { name: `${LIMAO.nome} · 2 Unidades` })).toBeInTheDocument();
    expect(limao.getByText(`Pedidos: ${numero(a.numero)} (1), ${numero(b.numero)} (1)`)).toBeInTheDocument();
    // os ingredientes do total (2 tortas): açúcar 560 g, claras 140 g (a mesma conta do pedido de 2 tortas)
    const tabela = within(limao.getByRole('table', { name: `Ingredientes e Materiais: ${LIMAO.nome}` }));
    expect(within(tabela.getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
    expect(within(tabela.getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(within(itemNaLista(ALHO.nome)).getByRole('heading', { name: `${ALHO.nome} · 1 Unidade` })).toBeInTheDocument();
  });

  it('a Falta "Por Item" vai para a Lista de Compras com a origem do produto, sem repetir o que um pedido já mandou; a visão fica no endereço (?visao=item)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    const b = await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    // "Por Pedido", o pedido A já mandou o açúcar (280 g) e os dois já mandaram as claras
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 280 }, `pedido:${a.id}`);
    for (const p of [a, b]) await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 70 }, `pedido:${p.id}`);
    renderizarApp('/adm/producao?visao=item', { repositorios: repos });
    await entrarNoAdm(u);
    const limao = within(await screen.findByRole('listitem', { name: LIMAO.nome }));
    expect(visoes().getByRole('button', { name: 'Por Item' })).toHaveAttribute('aria-pressed', 'true');

    // as claras já foram pelos dois pedidos: aparecem marcadas, e é "Por Pedido" que se desfaz
    const claras = limao.getByRole('checkbox', { name: 'Falta: Claras' });
    expect(claras).toBeChecked();
    expect(claras).toBeDisabled();

    // o açúcar: só a parte do pedido B (280 g) entra, com a origem do produto
    await u.click(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).toBeChecked());
    const acucar = (await repos.compras.listar()).find((i) => i.chave === 'acucar refinado')!;
    expect(acucar.partes.map((p) => [p.origem, p.quantidade])).toEqual([
      [`pedido:${a.id}`, 280],
      [`produto:${LIMAO.produtoId}`, 280],
    ]);
    // desmarcar tira só a origem do produto
    await u.click(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).not.toBeChecked());
    expect((await repos.compras.listar()).find((i) => i.chave === 'acucar refinado')!.partes.map((p) => p.origem)).toEqual([`pedido:${a.id}`]);

    // voltar para "Por Pedido" mostra os pedidos de novo
    await u.click(visoes().getByRole('button', { name: 'Por Pedido' }));
    expect(await screen.findByRole('list', { name: 'Pedidos em Produção' })).toBeInTheDocument();
  });

  it('"Por Item": a caixa clicada já fica marcada enquanto grava e as outras não apagam (a "piscada" de 16/10/2026)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, { situacaoDoPagamento: 'Confirmado' });
    // a gravação demora (como na internet): só termina quando o teste soltar
    let soltar!: () => void;
    const original = repos.compras.adicionar.bind(repos.compras);
    vi.spyOn(repos.compras, 'adicionar').mockImplementation(async (...args) => {
      await new Promise<void>((ok) => (soltar = ok));
      return original(...args);
    });
    renderizarApp('/adm/producao?visao=item', { repositorios: repos });
    await entrarNoAdm(u);
    const limao = within(await screen.findByRole('listitem', { name: LIMAO.nome }));
    const acucar = limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' });
    await u.click(acucar);
    // gravando: já marcada, e as outras continuam livres
    expect(acucar).toBeChecked();
    expect(limao.getByRole('checkbox', { name: 'Falta: Claras' })).toBeEnabled();
    // clicar de novo enquanto grava não desfaz
    await u.click(acucar);
    expect(acucar).toBeChecked();
    soltar();
    await waitFor(() => expect(acucar).not.toHaveAttribute('aria-busy'));
    expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).toBeChecked();
    expect(repos.compras.adicionar).toHaveBeenCalledTimes(1);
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
    expect(screen.getByRole('navigation', { name: 'Áreas da Administração' }).closest('aside')).toHaveClass('print:hidden');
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

    const numeros = await screen.findByRole('region', { name: 'Números do Período' });
    expect(within(numeros).getByText('2')).toBeInTheDocument(); // pedidos
    expect(within(numeros).getByText('R$ 150,00')).toBeInTheDocument(); // total vendido
    expect(within(numeros).getByText('R$ 100,00')).toBeInTheDocument(); // confirmado
    expect(within(numeros).getByText('R$ 75,00')).toBeInTheDocument(); // ticket médio

    const porProduto = screen.getByRole('table', { name: 'Por Produto' });
    const limao = within(porProduto).getByRole('row', { name: /Torta de Limão/ });
    expect(within(limao).getByText('1 Unidade')).toBeInTheDocument();
    expect(within(limao).getByText('R$ 100,00')).toBeInTheDocument();
    const porSituacao = screen.getByRole('table', { name: 'Por Situação do Pagamento' });
    expect(within(within(porSituacao).getByRole('row', { name: /Aguardando Pagamento/ })).getByText('R$ 50,00')).toBeInTheDocument();

    // um período sem pedidos
    const de = screen.getByLabelText('De');
    await u.clear(de);
    await u.type(de, '2025-01-01');
    const ate = screen.getByLabelText('Até');
    await u.clear(ate);
    await u.type(ate, '2025-01-31');
    expect(await screen.findByText('Nenhum Pedido no Período.')).toBeInTheDocument();
  });
});
