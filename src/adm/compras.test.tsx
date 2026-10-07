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

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, quantidade: number, data?: string) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: `ana${Math.random()}@ex.com`, senha: 'segredo1' });
  const extra: Partial<NovoPedido> = data ? { entrega: { tipo: 'entrega', data } } : {};
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ ...LIMAO, modo: 'unidades', quantidade, precoAplicado: 100, valor: 100 * quantidade }],
    subtotal: 100 * quantidade,
    total: 100 * quantidade,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    ...extra,
  });
}

beforeEach(() => vi.spyOn(relogio, 'agora').mockReturnValue(new Date(2026, 11, 20, 10)));
afterEach(() => vi.restoreAllMocks());

const ingredientes = () => screen.getByRole('table', { name: 'Ingredientes necessários' });
const linhaDoIngrediente = (nome: RegExp) => within(ingredientes()).getByRole('row', { name: nome });
const linhaDaLista = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: nome });

describe('ADM: Produção → Lista de compras', () => {
  it('marcar Falta põe o ingrediente na lista na hora; outra produção soma com duas origens; a mesma não duplica', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-31');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    // estado padrão: Disponível
    await screen.findByRole('table', { name: 'Ingredientes necessários' });
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('Disponível')).toBeInTheDocument();
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('560 g')).toBeInTheDocument();

    await u.click(screen.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await within(linhaDoIngrediente(/Açúcar refinado/)).findByText('Na lista de compras')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).toBeChecked();
    expect(within(linhaDoIngrediente(/Claras/)).getByText('Disponível')).toBeInTheDocument();

    // "Marcar todos" na mesma produção: o açúcar não duplica
    await u.click(screen.getByRole('button', { name: 'Marcar todos como faltando' }));
    expect(await within(linhaDoIngrediente(/Claras/)).findByText('Na lista de compras')).toBeInTheDocument();

    // outra produção (31/12, 1 torta): 280 g de açúcar
    await u.selectOptions(screen.getByLabelText('Data'), '2026-12-31');
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('Disponível')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await within(linhaDoIngrediente(/Açúcar refinado/)).findByText('Na lista de compras')).toBeInTheDocument();

    await u.click(screen.getByRole('link', { name: 'Lista de compras' }));
    expect(await screen.findByRole('heading', { name: 'Lista de compras', level: 1 })).toBeInTheDocument();
    const lista = screen.getByRole('table', { name: 'Lista de compras' });
    expect(within(lista).getAllByRole('row', { name: /Açúcar refinado/ })).toHaveLength(1);
    expect(within(linhaDaLista(/Açúcar refinado/)).getByText('840 g')).toBeInTheDocument();
    expect(within(linhaDaLista(/Açúcar refinado/)).getByText('qui, 24/12 · qui, 31/12')).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('140 g')).toBeInTheDocument();
    expect(within(linhaDaLista(/Claras/)).getByText('qui, 24/12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('desmarcar tira só a origem daquela produção', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1, '2026-12-31');
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 280 }, '2026-12-31');
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);

    await screen.findByRole('table', { name: 'Ingredientes necessários' });
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('Na lista de compras')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await within(linhaDoIngrediente(/Açúcar refinado/)).findByText('Disponível')).toBeInTheDocument();
    const lista = await repos.compras.listar();
    expect(lista).toHaveLength(1);
    expect(lista[0].partes.map((p) => [p.origem, p.quantidade])).toEqual([['2026-12-31', 280]]);
  });

  it('remover da lista volta a Disponível na produção; ao reabrir, tudo continua igual', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    await criarPedido(repos, 1); // sem data
    await repos.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, '2026-12-24');
    await repos.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 70 }, 'sem-data');
    const { unmount } = renderizarApp('/adm/compras', { repositorios: repos });
    await entrarNoAdm(u);

    expect(within(await screen.findByRole('table', { name: 'Lista de compras' })).getByText('qui, 24/12 · Sem data')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Remover Claras' }));
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).queryByText('Claras')).not.toBeInTheDocument();

    await u.click(within(screen.getByRole('navigation', { name: 'Áreas da administração' })).getByRole('link', { name: 'Ingredientes' }));
    await screen.findByRole('table', { name: 'Ingredientes necessários' });
    expect(within(linhaDoIngrediente(/Claras/)).getByText('Disponível')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Falta: Claras' })).not.toBeChecked();
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('Na lista de compras')).toBeInTheDocument();
    unmount();

    // reabrir (outra montagem, mesmos dados guardados)
    renderizarApp('/adm/producao', { repositorios: criarRepositoriosLocais(localStorage) }); // a sessão do ADM continua
    await screen.findByRole('table', { name: 'Ingredientes necessários' });
    expect(within(linhaDoIngrediente(/Açúcar refinado/)).getByText('Na lista de compras')).toBeInTheDocument();
    expect(within(linhaDoIngrediente(/Claras/)).getByText('Disponível')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Data'), 'sem-data');
    expect(within(linhaDoIngrediente(/Claras/)).getByText('Disponível')).toBeInTheDocument();
  });

  it('falta marcada com o item fora da lista aparece como "Falta"; lista vazia avisa', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 2, '2026-12-24');
    localStorage.setItem('encomendas:producao-faltas', JSON.stringify({ '2026-12-24': ['claras|g'] }));
    renderizarApp('/adm/producao', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('table', { name: 'Ingredientes necessários' });
    expect(within(linhaDoIngrediente(/Claras/)).getByText('Falta')).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Lista de compras' }));
    expect(await screen.findByText('Nenhum ingrediente na lista.')).toBeInTheDocument();
  });
});
