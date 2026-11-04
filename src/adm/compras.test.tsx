import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { numeroDoPedido, type NovoPedido, type Pedido } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };
const ORIGEM_LIMAO = `produto:${LIMAO.produtoId}`;
const ORIGEM_ALHO = `produto:${ALHO.produtoId}`;
const doPedido = (p: Pedido) => `pedido:${p.id}`;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, quantidade: number, data?: string, produto = LIMAO) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: `ana${Math.random()}@ex.com`, senha: 'segredo1' });
  const extra: Partial<NovoPedido> = data ? { entrega: { tipo: 'entrega', data } } : {};
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ ...produto, modo: 'unidades', quantidade, precoAplicado: 100, valor: 100 * quantidade }],
    subtotal: 100 * quantidade,
    total: 100 * quantidade,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado', // só pedidos com pagamento confirmado entram na produção
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    ...extra,
  });
}

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

const pedidoNaLista = (p: Pedido) => within(screen.getByRole('list', { name: 'Pedidos em produção' })).getByRole('listitem', { name: `Pedido ${numeroDoPedido(p.numero)}` });
/** Fecha a janela do pedido (o botão "Fechar" do rodapé), se houver uma aberta. */
async function fecharJanela(u: Usuario) {
  const aberta = screen.queryByRole('dialog');
  if (!aberta) return;
  const botoes = within(aberta).getAllByRole('button', { name: 'Fechar' });
  await u.click(botoes[botoes.length - 1]);
}
/** Abre a janela do pedido (fechando a de outro, se aberta) e devolve a tabela de ingredientes do produto dele. */
async function ingredientesDe(u: Usuario, p: Pedido) {
  await fecharJanela(u);
  await screen.findByRole('list', { name: 'Pedidos em produção' });
  await u.click(within(pedidoNaLista(p)).getByRole('button'));
  return within(await screen.findByRole('dialog')).getByRole('table', { name: /^Ingredientes e materiais: / }); // um produto por pedido nestes testes
}
const linhaEm = (tabela: HTMLElement, nome: RegExp) => within(tabela).getByRole('row', { name: nome });
const linhaDaLista = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: nome });
/** Troca de página dentro da Produção, pelo menu (o grupo Produção: Ordem de Produção, Lista de Compras e Cozinha). */
async function irPara(u: Usuario, aba: string) {
  await fecharJanela(u);
  await u.click(within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]).getByRole('link', { name: aba }));
}

describe('ADM: Ordem de produção por pedido → Lista de compras', () => {
  it('a Ordem de produção abre por pedido (sem "Total por Produto"); marcar Falta num pedido põe na lista na hora; o mesmo ingrediente noutro pedido soma num item só', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, 2, '2026-12-24');
    const b = await criarPedido(repos, 1, '2026-12-23', ALHO);
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Ordem de produção', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Total por Produto')).toBeNull();
    // abre em "Por Pedido"; "Por Item" é a outra visão (16/10/2026)
    expect(await screen.findByRole('button', { name: 'Por pedido' })).toHaveAttribute('aria-pressed', 'true');
    // pela data de saída: o do dia 23 antes do dia 24
    const pedidos = within(await screen.findByRole('list', { name: 'Pedidos em produção' })).getAllByRole('listitem');
    expect(pedidos.map((l) => l.getAttribute('aria-label'))).toEqual([`Pedido ${numeroDoPedido(b.numero)}`, `Pedido ${numeroDoPedido(a.numero)}`]);
    expect(pedidoNaLista(a)).toHaveTextContent('2 unidades · Torta de Limão');
    expect(pedidoNaLista(a)).toHaveTextContent('Na cozinha: a fazer');

    // pedido A (2 tortas de limão): estado padrão Disponível
    const limao = await ingredientesDe(u, a);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('116,7 g')).toBeInTheDocument();
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Na lista de compras')).toBeInTheDocument();
    await fecharJanela(u);
    expect(within(pedidoNaLista(a)).getByText('1 em falta')).toBeInTheDocument();

    // pedido B (alho poró) usa a mesma manteiga: lá continua Disponível até marcar
    const alho = await ingredientesDe(u, b);
    expect(within(linhaEm(alho, /manteiga sem sal/i)).getByText('Disponível')).toBeInTheDocument();
    await u.click(within(alho).getByRole('checkbox', { name: 'Falta: manteiga sem sal' }));
    expect(await within(linhaEm(alho, /manteiga sem sal/i)).findByText('Na lista de compras')).toBeInTheDocument();

    // "Marcar todos" no pedido A: a manteiga não duplica
    const limaoDeNovo = await ingredientesDe(u, a);
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Marcar todos como faltando' }));
    expect(await within(linhaEm(limaoDeNovo, /Claras/)).findByText('Na lista de compras')).toBeInTheDocument();

    const manteiga = (await repos.compras.listar()).filter((i) => i.chave === 'manteiga sem sal');
    expect(manteiga).toHaveLength(1);
    expect(manteiga[0].partes.map((p) => p.origem)).toEqual([doPedido(a), doPedido(b)]);

    await u.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Ver lista de compras' }));
    expect(await screen.findByRole('heading', { name: 'Lista de compras', level: 1 })).toBeInTheDocument();
    expect(within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]).getByRole('link', { name: 'Lista de compras' })).toHaveAttribute('aria-current', 'page');
    expect(within(linhaDaLista(/Manteiga sem sal/i)).getByText('263,7 g')).toBeInTheDocument();
    expect(await within(linhaDaLista(/Manteiga sem sal/i)).findByText(`Pedido ${numeroDoPedido(a.numero)}, Pedido ${numeroDoPedido(b.numero)}`)).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('140 g')).toBeInTheDocument();
  });

  it('desmarcar tira só a origem daquele pedido; marcar como comprado mostra "Comprado" no pedido; desfazer devolve', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, 2, '2026-12-24');
    const b = await criarPedido(repos, 1, '2026-12-24', ALHO);
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 116.7 }, doPedido(a));
    await repos.compras.adicionar({ nome: 'manteiga sem sal', unidade: 'g', quantidade: 147 }, doPedido(b));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    const limao = await ingredientesDe(u, a);
    expect(within(linhaEm(limao, /Manteiga sem sal/)).getByText('Na lista de compras')).toBeInTheDocument();
    await u.click(within(limao).getByRole('checkbox', { name: 'Falta: Manteiga sem sal' }));
    expect(await within(linhaEm(limao, /Manteiga sem sal/)).findByText('Disponível')).toBeInTheDocument();
    expect((await repos.compras.listar())[0].partes.map((p) => [p.origem, p.quantidade])).toEqual([[doPedido(b), 147]]);

    const deNovo = await ingredientesDe(u, a);
    await u.click(within(deNovo).getByRole('checkbox', { name: 'Falta: Claras' }));
    expect(await within(linhaEm(deNovo, /Claras/)).findByText('Na lista de compras')).toBeInTheDocument();
    await irPara(u, 'Lista de compras');
    await screen.findByRole('table', { name: 'Lista de compras' });
    await u.click(screen.getByRole('button', { name: 'Marcar como comprado: Claras' }));
    await irPara(u, 'Ordem de produção');
    const depois = await ingredientesDe(u, a);
    expect(within(linhaEm(depois, /Claras/)).getByText('Comprado')).toHaveClass('text-success');
    expect(within(depois).getByRole('checkbox', { name: 'Falta: Claras' })).toBeChecked();
    expect(within(depois).getByRole('checkbox', { name: 'Falta: Claras' })).toBeDisabled();

    await irPara(u, 'Lista de compras');
    await u.click(await screen.findByRole('button', { name: /Comprados/ }));
    await u.click(screen.getByRole('button', { name: 'Desfazer: Claras' }));
    expect(within(await screen.findByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: /Claras/ })).toHaveTextContent('140 g');
    await irPara(u, 'Ordem de produção');
    expect(within(linhaEm(await ingredientesDe(u, a), /Claras/)).getByText('Na lista de compras')).toBeInTheDocument();
  });

  it('o pedido mostra como está na cozinha e leva à comanda; sem pedido para produzir, avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, 1, '2026-12-24');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await ingredientesDe(u, a);
    expect(within(screen.getByRole('dialog')).getByText('Na cozinha: a fazer')).toBeInTheDocument();
    await u.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Ver a comanda' }));
    expect(await screen.findByRole('heading', { name: `Comanda ${numeroDoPedido(a.numero)}` })).toBeInTheDocument();

    await repos.pedidos.mudarEmLote({ ids: [a.id], campo: 'situacaoDaEntrega', valor: 'Entregue' });
    await u.click(within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]).getByRole('link', { name: 'Ordem de produção' }));
    expect(await screen.findByText('Nenhum pedido para produzir.')).toBeInTheDocument();
  });

  it('dados antigos da Produção por produto continuam na Lista de compras, com o nome do produto', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'Manteiga sem sal', unidade: 'g', quantidade: 147 }, ORIGEM_ALHO);
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('table', { name: 'Lista de compras' });
    expect(await within(linhaDaLista(/Claras/)).findByText('Torta de Limão com Merengue Tostado - 20cm')).toBeInTheDocument();
    expect(within(linhaDaLista(/Manteiga sem sal/)).getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
  });

  it('o nome aparece no padrão de escrita (primeira letra maiúscula), sem mudar o dado guardado (pedido da dona de 04/11/2026)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.compras.adicionarManual({ nome: 'cenoura cubinhos', unidade: 'kg', quantidade: 2 });
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('table', { name: 'Lista de compras' });
    expect(within(linhaDaLista(/cenoura cubinhos/i)).getByText('Cenoura cubinhos')).toBeInTheDocument();
    expect(screen.queryByText('cenoura cubinhos')).toBeNull();
    expect(screen.getByRole('button', { name: 'Marcar como comprado: Cenoura cubinhos' })).toBeInTheDocument();
    expect((await repos.compras.listar()).map((i) => i.nome)).toEqual(['cenoura cubinhos']);
  });

  it('Imprimir na Produção: um bloco só da impressão traz cada pedido com um bloco por produto e os ingredientes dele (nome, quantidade e estado)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const a = await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, doPedido(a));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('list', { name: 'Pedidos em produção' });
    const impressa = screen.getByTestId('producao-impressa');
    expect(within(impressa).getByRole('heading', { name: `Produto: ${LIMAO.nome} · 2 unidades` })).toBeInTheDocument();
    const tabela = within(impressa).getByRole('table', { name: `Ingredientes do pedido ${numeroDoPedido(a.numero)}: ${LIMAO.nome}` });
    expect(within(tabela).getByRole('row', { name: /Claras/ })).toHaveTextContent('140 g');
    expect(within(tabela).getByRole('row', { name: /Claras/ })).toHaveTextContent('Na lista de compras');
    expect(within(tabela).getByRole('row', { name: /Manteiga sem sal/ })).toHaveTextContent('Disponível');
  });

  it('Lista de compras: falha ao salvar avisa; no celular "Desfazer" é só o ícone, com nome', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, ORIGEM_LIMAO);
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, ORIGEM_LIMAO);
    await repos.compras.comprar('acucar refinado');
    vi.spyOn(repos.compras, 'comprar').mockRejectedValue(new Error('sem conexão'));
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);

    await u.click(await screen.findByRole('button', { name: 'Marcar como comprado: Claras' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    expect(linhaDaLista(/Claras/)).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: /Comprados/ }));
    const desfazer = screen.getByRole('button', { name: 'Desfazer: Açúcar refinado' });
    expect(desfazer).toHaveAttribute('title', 'Desfazer');
    expect(within(desfazer).getByText('Desfazer')).toHaveClass('hidden', 'sm:inline');
  });
});

describe('Lista de compras: Comprados (rodada de 14/10)', () => {
  beforeEach(() => localStorage.clear());

  async function preparar() {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.compras.adicionarManual({ nome: 'Papel Manteiga', unidade: 'und', quantidade: 3 });
    await repos.compras.adicionarManual({ nome: 'Fita de Cetim', unidade: 'und', quantidade: 5 });
    await repos.compras.adicionarManual({ nome: 'Barbante', unidade: 'und', quantidade: 2 });
    renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('button', { name: 'Marcar como comprado: Papel Manteiga' });
    return { u, repos };
  }
  const comprados = () => screen.getByRole('table', { name: 'Comprados' });
  const linhaComprada = (nome: string) => within(comprados()).getByText(nome).closest('tr')!;

  it('marcar como comprado tira da lista e põe em "Comprados" só com "Desfazer" e "Remover dos comprados"; desfazer devolve igual', async () => {
    const { u, repos } = await preparar();
    const antes = (await repos.compras.listar()).find((i) => i.chave === 'papel manteiga');
    await u.click(screen.getByRole('button', { name: 'Marcar como comprado: Papel Manteiga' }));
    expect(await screen.findByRole('button', { name: 'Desfazer: Papel Manteiga' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).queryByText('Papel Manteiga')).toBeNull();
    // Comprados já aberto depois de marcar; sem insumo cadastrado o item manual não pede entrada no estoque
    const botoes = within(linhaComprada('Papel Manteiga')).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(botoes).toContain('Desfazer: Papel Manteiga');
    expect(botoes).toContain('Remover dos comprados: Papel Manteiga');
    expect(botoes.some((b) => /^(Editar|Remover (?!dos comprados)|Marcar como comprado)/.test(b ?? ''))).toBe(false);

    await u.click(screen.getByRole('button', { name: 'Desfazer: Papel Manteiga' }));
    expect(await screen.findByRole('button', { name: 'Marcar como comprado: Papel Manteiga' })).toBeInTheDocument();
    expect((await repos.compras.listar()).find((i) => i.chave === 'papel manteiga')).toEqual(antes);
  });

  it('"Remover dos comprados" tira um item; "Limpar comprados" pergunta antes e tira todos; os pendentes ficam', async () => {
    const { u, repos } = await preparar();
    await u.click(screen.getByRole('button', { name: 'Marcar como comprado: Papel Manteiga' }));
    await u.click(await screen.findByRole('button', { name: 'Marcar como comprado: Fita de Cetim' }));
    await screen.findByRole('button', { name: 'Desfazer: Fita de Cetim' });

    await u.click(screen.getByRole('button', { name: 'Remover dos comprados: Papel Manteiga' }));
    await vi.waitFor(async () => expect((await repos.compras.listar()).map((i) => i.chave)).toEqual(['fita de cetim', 'barbante']));
    expect(within(comprados()).queryByText('Papel Manteiga')).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Limpar comprados' }));
    const janela = await screen.findByRole('dialog', { name: 'Limpar comprados?' });
    await u.click(within(janela).getByRole('button', { name: 'Voltar' }));
    expect((await repos.compras.listar()).map((i) => i.chave)).toEqual(['fita de cetim', 'barbante']);

    await u.click(screen.getByRole('button', { name: 'Limpar comprados' }));
    await u.click(within(await screen.findByRole('dialog', { name: 'Limpar comprados?' })).getByRole('button', { name: 'Limpar comprados' }));
    await vi.waitFor(async () => expect((await repos.compras.listar()).map((i) => i.chave)).toEqual(['barbante']));
    expect(await screen.findByRole('button', { name: 'Marcar como comprado: Barbante' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Comprados' })).toBeNull();
  });
});
