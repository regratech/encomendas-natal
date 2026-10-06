import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function abrirProduto() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByRole('heading', { name: 'Torta Mousse de Alho Poró' });
  return { u, repos };
}

/** Texto da coluna "Valor" na linha da tabela cujo cabeçalho é `rotulo` (o espaço fixo do "R$" vira espaço comum). */
function valorDaLinha(rotulo: string) {
  const tabela = screen.getByRole('table');
  return within(tabela).getByRole('rowheader', { name: rotulo }).closest('tr')!.querySelector('td')!.textContent!.replace(/ /g, ' ');
}

describe('ADM: produtos', () => {
  it('a lista mostra os produtos por categoria com o valor unitário e leva ao produto', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/produtos');
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: /Torta Mousse de Alho Poró/ });
    expect(within(link).getByText('R$ 395,89')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tortas' })).toBeInTheDocument();
    await u.click(link);
    expect(await screen.findByRole('heading', { name: 'Torta Mousse de Alho Poró', level: 1 })).toBeInTheDocument();
  });

  it('a tabela segue as colunas da planilha, com o custo "da receita" e o valor sugerido de venda', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    const rotulos = within(tabela).getAllByRole('rowheader').map((c) => c.textContent);
    expect(rotulos).toEqual([
      'UND',
      'Por pax',
      'Qtde total',
      'Peso unitário',
      'Total',
      'FC',
      'Peso da receita',
      'Rendimento por pessoas',
      'Custo da receita',
      'Mark up',
      '% de venda',
      'Lucro por item',
      'Custo sem embalagem',
      'Valor embalagem',
      'Valor total unitário',
      'Valor por pessoa (PAX 10)',
      'Valor sugerido de venda',
    ]);
    expect(within(tabela).getByText('da receita')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Precificação' })).not.toBeInTheDocument();
    // custo 77,178 (da receita) e 80 %: 385,89 sem embalagem + 10 = 395,89
    expect(valorDaLinha('UND')).toBe('G');
    expect(valorDaLinha('Qtde total')).toBe('10');
    expect(valorDaLinha('Total')).toBe('700 g');
    expect(valorDaLinha('FC')).toBe('1');
    expect(valorDaLinha('Peso da receita')).toBe('2.450 g');
    expect(valorDaLinha('Rendimento por pessoas')).toBe('35');
    expect(valorDaLinha('Custo da receita')).toBe('R$ 77,18');
    expect(valorDaLinha('Mark up')).toBe('5,00');
    expect(valorDaLinha('Lucro por item')).toBe('R$ 308,71');
    expect(valorDaLinha('Custo sem embalagem')).toBe('R$ 385,89');
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 395,89');
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 39,59');
    expect(valorDaLinha('Valor sugerido de venda')).toBe('R$ 395,89');
  });

  it('só Por pax, Peso unitário e % de venda são editáveis na tabela (o PAX fica fora)', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por pax', 'Peso unitário', '% de venda']);
    expect(screen.getByLabelText('PAX')).toHaveValue(10);
    expect(within(tabela).queryByLabelText('PAX')).not.toBeInTheDocument();
  });

  it('PAX 50 muda Qtde total e Total, e não o valor por pessoa', async () => {
    const { u } = await abrirProduto();
    const pax = screen.getByLabelText('PAX');
    await u.clear(pax);
    await u.type(pax, '50');
    expect(valorDaLinha('Qtde total')).toBe('50');
    expect(valorDaLinha('Total')).toBe('3.500 g');
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 39,59');
  });

  it('mudar % de venda muda o preço que o cliente vê', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    // 77,178 / 0,25 + 10 = 318,71
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 318,71'));
  });

  it('salvar no ADM não troca o custo da planilha pelo calculado', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
  });

  it('valor inválido mostra o erro e não grava', async () => {
    const { u, repos } = await abrirProduto();
    const pv = screen.getByLabelText('% de venda');
    await u.clear(pv);
    await u.type(pv, '100');
    await u.tab();
    expect(await screen.findByText('Use um valor de 0 a 99,9')).toBeInTheDocument();
    const pax = screen.getByLabelText('Por pax');
    await u.clear(pax);
    await u.type(pax, '0');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
    await u.clear(peso);
    await u.type(peso, '-5');
    await u.tab();
    expect(screen.getAllByText('Use um valor maior que zero')).toHaveLength(2);
    const gravado = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    expect([gravado.percentualVenda, gravado.porPax, gravado.pesoUnitario]).toEqual([80, 1, 70]);
  });

  it('muda Por pax (decimal) e Peso unitário', async () => {
    const { u, repos } = await abrirProduto();
    const pax = screen.getByLabelText('Por pax');
    await u.clear(pax);
    await u.type(pax, '1.5');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
    await u.clear(peso);
    await u.type(peso, '80');
    await u.tab();
    await waitFor(async () => {
      const p = (await repos.produtos.listar()).find((x) => x.id === TORTA)!;
      expect([p.porPax, p.pesoUnitario]).toEqual([1.5, 80]);
    });
  });

  it('cadastrar nova embalagem pelo produto já a escolhe', async () => {
    const { u, repos } = await abrirProduto();
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const select = screen.getByLabelText('Valor embalagem');
    await waitFor(() => expect(within(select).getByRole('option', { name: /Caixa kraft/, selected: true })).toBeInTheDocument());
    const produto = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    const nova = (await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')!;
    expect(nova.id).toMatch(/^caixa-kraft-[0-9a-f]{6}$/);
    expect(nova.custo).toBe(12);
    expect(produto.embalagemId).toBe(nova.id);
    expect(produto.custo).toBe(30.88);
  });

  it('escolher outra embalagem no select grava no produto', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 5, unidade: 'unidade' });
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.selectOptions(await screen.findByLabelText('Valor embalagem'), 'caixa');
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa'));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 390,89')); // 385,89 + 5
  });

  it('"Sem embalagem" grava embalagemId vazio e o valor total unitário cai R$ 10,00', async () => {
    const { u, repos } = await abrirProduto();
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 395,89');
    await u.selectOptions(screen.getByLabelText('Valor embalagem'), 'Sem embalagem');
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe(''));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 385,89'));
    expect(within(screen.getByLabelText('Valor embalagem')).getByRole('option', { name: 'Sem embalagem', selected: true })).toBeInTheDocument();
  });

  it('produto sem embalagem não quebra a loja do cliente', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, embalagemId: '' });
    renderizarApp('/', { repositorios: repos });
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(within(cartao).getByText('R$ 385,89', { exact: false })).toBeInTheDocument();
  });

  it('produto que não existe mostra aviso', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/produtos/nada');
    await entrarNoAdm(u);
    expect(await screen.findByText('Produto não encontrado.')).toBeInTheDocument();
  });

  it('o select da embalagem ocupa a célula toda e cada opção mostra o preço', async () => {
    await abrirProduto();
    const select = screen.getByLabelText('Valor embalagem');
    expect(select.className).not.toMatch(/max-w-/);
    expect(select.className).toMatch(/\bw-full\b/);
    expect(within(select).getByRole('option', { name: /^Embalagem da planilha · R\$\s10,00$/ })).toBeInTheDocument();
  });
});
