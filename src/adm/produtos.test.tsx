import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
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
  describe('aba Produtos em lista e janela com as informações da planilha', () => {
    async function abrirAba() {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      renderizarApp('/adm/produtos', { repositorios: repos });
      await entrarNoAdm(u);
      await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ });
      return { u, repos };
    }

    const linhaDe = (nome: string) => screen.getByRole('button', { name: new RegExp(nome) });
    const texto = (el: HTMLElement) => el.textContent!.replace(/ /g, ' ');

    async function abrirJanela() {
      const r = await abrirAba();
      await r.u.click(linhaDe('Torta Mousse de Alho Poró'));
      const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
      return { ...r, janela };
    }

    /** Texto da coluna do valor na linha `rotulo` da seção `secao` da janela. */
    function valorNaJanela(janela: HTMLElement, secao: string, rotulo: string | RegExp) {
      const tabela = within(within(janela).getByRole('region', { name: secao })).getByRole('table');
      return texto(within(tabela).getByRole('rowheader', { name: rotulo }).closest('tr')!.querySelector('td')!).trim();
    }

    it('a lista mostra, por categoria, o nome e só a venda de cada produto (sem custo), sem campos além do PAX', async () => {
      await abrirAba();
      const tortas = screen.getByRole('region', { name: 'Tortas' });
      expect(within(tortas).getByRole('heading', { name: 'Tortas' })).toBeInTheDocument();
      const torta = within(tortas).getByRole('button', { name: /Torta Mousse de Alho Poró/ });
      expect(texto(torta)).not.toContain('Custo');
      expect(texto(torta)).not.toContain('30,88');
      expect(texto(torta)).toContain('R$ 164,40');
      expect(screen.getAllByRole('textbox')).toEqual([screen.getByLabelText('PAX (Pessoas)')]);
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
      // um select por produto: a disponibilidade (À Venda, Esgotado Visível, Fora Da Vitrine)
      expect(screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label')!.replace(/^.*: /, ''))).toEqual(Array.from({ length: 14 }, () => 'Disponibilidade'));
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Torta Mousse de Alho Poró/ })).not.toBeInTheDocument();
    });

    it('PAX vazio não mostra nada a mais; preenchido, cada linha mostra o valor para N pessoas e as unidades, sem mudar preço', async () => {
      const { u, repos } = await abrirAba();
      const campo = screen.getByLabelText('PAX (Pessoas)');
      expect(campo).toHaveValue('');
      expect(screen.queryByText(/Para \d+ pessoas/)).toBeNull();
      await u.type(campo, '30');
      const torta = linhaDe('Torta Mousse de Alho Poró');
      // valor por pessoa da planilha (R$ 16,44) × 30 = R$ 493,20; Por pax 1 × 30 = 30 unidades
      expect(texto(torta)).toContain('Para 30 Pessoas: R$ 493,20');
      expect(texto(torta)).toContain('≈ 30 Unidades');
      expect(texto(torta)).toContain('R$ 164,40');
      await u.clear(campo);
      expect(screen.queryByText(/Para \d+ pessoas/)).toBeNull();
      expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
    });

    it('um clique na linha abre a janela com o nome, a categoria e as três seções da planilha', async () => {
      const { janela } = await abrirJanela();
      expect(within(janela).getByText('Tortas', { selector: 'p' })).toBeInTheDocument();
      expect(within(janela).getAllByRole('region').map((r) => within(r).getByRole('heading').textContent!.trim())).toEqual(['Cadastro', 'Quantidades', 'Custo e Margem', 'Venda']);
      expect(valorNaJanela(janela, 'Quantidades', 'UND')).toBe('G');
      expect(valorNaJanela(janela, 'Quantidades', 'Qtde Total (PAX 10)')).toBe('10');
      expect(valorNaJanela(janela, 'Quantidades', 'Total')).toBe('700 g');
      expect(valorNaJanela(janela, 'Quantidades', 'FC')).toBe('1');
      expect(valorNaJanela(janela, 'Quantidades', 'Peso da Receita')).toBe('2.450 g');
      expect(valorNaJanela(janela, 'Quantidades', 'Rendimento por Pessoas')).toBe('35');
      expect(valorNaJanela(janela, 'Custo e Margem', /^Custo/)).toBe('R$ 30,88');
      expect(within(janela).getByText('da Planilha')).toBeInTheDocument();
      expect(valorNaJanela(janela, 'Custo e Margem', 'Mark Up')).toBe('5,00');
      expect(valorNaJanela(janela, 'Custo e Margem', 'Lucro por Item')).toBe('R$ 123,52');
      expect(valorNaJanela(janela, 'Venda', 'Custo sem Embalagem')).toBe('R$ 154,40');
      expect(valorNaJanela(janela, 'Venda', 'Valor Total Unitário')).toBe('R$ 164,40');
      expect(valorNaJanela(janela, 'Venda', 'Valor por Pessoa (PAX 10)')).toBe('R$ 16,44');
      expect(valorNaJanela(janela, 'Venda', 'Valor Sugerido de Venda')).toBe('R$ 164,40');
    });

    it('a linha abre a janela também pelo teclado', async () => {
      const { u } = await abrirAba();
      linhaDe('Torta Mousse de Alho Poró').focus();
      await u.keyboard('{Enter}');
      expect(await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' })).toBeInTheDocument();
    });

    it('a janela tem só 3 campos de número (os da planilha) e 3 selects (categoria, disponibilidade e embalagem)', async () => {
      const { janela } = await abrirJanela();
      expect(within(janela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por Pax', 'Peso Unitário', '% De Venda']);
      expect(within(janela).getAllByRole('combobox').map((c) => (c as HTMLSelectElement).labels![0].textContent)).toEqual(['Categoria', 'Disponibilidade', 'Embalagem']);
      const select = within(janela).getByLabelText('Embalagem');
      expect(within(select).getByRole('option', { name: /^Embalagem da planilha · R\$\s10,00$/ })).toBeInTheDocument();
      expect(within(select).getByRole('option', { name: 'Sem Embalagem' })).toBeInTheDocument();
    });

    it('editar % de venda na janela e Salvar grava, muda o valor total unitário na janela e na lista, e não troca o custo', async () => {
      const { u, repos, janela } = await abrirJanela();
      const campo = within(janela).getByLabelText('% De Venda');
      await u.clear(campo);
      await u.type(campo, '75');
      await u.tab();
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
      // 30,88 / 0,25 + 10 = 133,52
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor Total Unitário')).toBe('R$ 133,52'));
      expect(within(janela).getByText('Salvo')).toBeInTheDocument();
      expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
      await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]); // o do rodapé (o X do canto também se chama Fechar)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(texto(linhaDe('Torta Mousse de Alho Poró'))).toContain('R$ 133,52');
    });

    it('trocar a embalagem na janela e Salvar grava só a embalagem', async () => {
      const { u, repos, janela } = await abrirJanela();
      await u.selectOptions(within(janela).getByLabelText('Embalagem'), 'Sem Embalagem');
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe(''));
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor Total Unitário')).toBe('R$ 154,40'));
      expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
    });

    it('trocar a embalagem na janela muda o valor total unitário na janela, na lista do ADM e na loja', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      await repos.embalagens.salvar({ id: 'caixa-kraft', nome: 'Caixa kraft', custo: 25, unidade: 'unidade' });
      const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const adm = renderizarApp('/adm/produtos', { repositorios: repos, consultas });
      await entrarNoAdm(u);
      await u.click(await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ }));
      const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
      expect(valorNaJanela(janela, 'Venda', 'Valor Total Unitário')).toBe('R$ 164,40');
      await u.selectOptions(within(janela).getByLabelText('Embalagem'), 'caixa-kraft');
      // 154,40 sem embalagem + 25,00 da caixa
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor Total Unitário')).toBe('R$ 179,40'));
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa-kraft'));
      await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(texto(linhaDe('Torta Mousse de Alho Poró'))).toContain('R$ 179,40');
      adm.unmount();

      renderizarApp('/', { repositorios: repos, consultas });
      const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
      expect(texto(within(cartao).getByText(/179,40/))).toBe('R$ 179,40');
      expect(within(cartao).queryByText(/164,40/)).toBeNull();
    });

    it('valor inválido na janela mostra o erro e não grava', async () => {
      const { u, repos, janela } = await abrirJanela();
      const campo = within(janela).getByLabelText('% De Venda');
      await u.clear(campo);
      await u.type(campo, '100');
      await u.tab();
      expect(await within(janela).findByText('Use um Valor de 0 a 99,9.')).toBeInTheDocument();
      const peso = within(janela).getByLabelText('Peso Unitário');
      await u.clear(peso);
      await u.type(peso, '0');
      await u.tab();
      expect(await within(janela).findByText('Use um Valor Maior que Zero.')).toBeInTheDocument();
      const gravado = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
      expect([gravado.percentualVenda, gravado.pesoUnitario]).toEqual([80, 70]);
    });

    it('Fechar fecha a janela', async () => {
      const { u, janela } = await abrirJanela();
      await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]); // o do rodapé (o X do canto também se chama Fechar)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(linhaDe('Torta Mousse de Alho Poró')).toBeInTheDocument();
    });

    it('"Abrir receita" leva à receita do produto', async () => {
      const { u, janela } = await abrirJanela();
      await u.click(within(janela).getByRole('link', { name: 'Abrir Receita' }));
      expect(await screen.findByRole('heading', { name: 'Torta mousse de alho poró', level: 1 })).toBeInTheDocument();
    });

    it('produto sem receita não mostra "Abrir receita"', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
      await repos.produtos.salvar({ ...torta, receitaId: undefined });
      renderizarApp('/adm/produtos', { repositorios: repos });
      await entrarNoAdm(u);
      await u.click(await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ }));
      const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
      expect(within(janela).queryByRole('link', { name: 'Abrir Receita' })).not.toBeInTheDocument();
    });
  });

  it('a tabela segue as colunas da planilha, com o custo "da planilha" e o valor sugerido de venda', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    const rotulos = within(tabela).getAllByRole('rowheader').map((c) => c.textContent);
    expect(rotulos).toEqual([
      'UND',
      'Por Pax',
      'Qtde Total',
      'Peso Unitário',
      'Total',
      'FC',
      'Peso da Receita',
      'Rendimento por Pessoas',
      'Custo da Planilha',
      'Mark Up',
      '% De Venda',
      'Lucro por Item',
      'Custo sem Embalagem',
      'Valor Embalagem',
      'Valor Total Unitário',
      'Valor por Pessoa (PAX 10)',
      'Valor Sugerido de Venda',
    ]);
    expect(within(tabela).getByText('da Planilha')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Precificação' })).not.toBeInTheDocument();
    // custo 30,88 (da planilha) e 80 %: 154,40 sem embalagem + 10 = 164,40
    expect(valorDaLinha('UND')).toBe('G');
    expect(valorDaLinha('Qtde Total')).toBe('10');
    expect(valorDaLinha('Total')).toBe('700 g');
    expect(valorDaLinha('FC')).toBe('1');
    expect(valorDaLinha('Peso da Receita')).toBe('2.450 g');
    expect(valorDaLinha('Rendimento por Pessoas')).toBe('35');
    expect(valorDaLinha('Custo da Planilha')).toBe('R$ 30,88');
    expect(valorDaLinha('Mark Up')).toBe('5,00');
    expect(valorDaLinha('Lucro por Item')).toBe('R$ 123,52');
    expect(valorDaLinha('Custo sem Embalagem')).toBe('R$ 154,40');
    expect(valorDaLinha('Valor Total Unitário')).toBe('R$ 164,40');
    expect(valorDaLinha('Valor por Pessoa (PAX 10)')).toBe('R$ 16,44');
    expect(valorDaLinha('Valor Sugerido de Venda')).toBe('R$ 164,40');
  });

  it('só Por pax, Peso unitário e % de venda são editáveis na tabela (o PAX fica fora)', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por Pax', 'Peso Unitário', '% De Venda']);
    expect(screen.getByLabelText('PAX')).toHaveValue(10);
    expect(within(tabela).queryByLabelText('PAX')).not.toBeInTheDocument();
  });

  it('PAX 50 muda Qtde total e Total, e não o valor por pessoa', async () => {
    const { u } = await abrirProduto();
    const pax = screen.getByLabelText('PAX');
    await u.clear(pax);
    await u.type(pax, '50');
    expect(valorDaLinha('Qtde Total')).toBe('50');
    expect(valorDaLinha('Total')).toBe('3.500 g');
    expect(valorDaLinha('Valor por Pessoa (PAX 10)')).toBe('R$ 16,44');
  });

  it('mudar % de venda e Salvar muda o preço que o cliente vê', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% De Venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    // 30,88 / 0,25 + 10 = 133,52
    await waitFor(() => expect(valorDaLinha('Valor Total Unitário')).toBe('R$ 133,52'));
  });

  it('salvar no ADM não troca o custo da planilha pelo calculado', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% De Venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
  });

  it('valor inválido mostra o erro e não grava', async () => {
    const { u, repos } = await abrirProduto();
    const pv = screen.getByLabelText('% De Venda');
    await u.clear(pv);
    await u.type(pv, '100');
    await u.tab();
    expect(await screen.findByText('Use um Valor de 0 a 99,9.')).toBeInTheDocument();
    const pax = screen.getByLabelText('Por Pax');
    await u.clear(pax);
    await u.type(pax, '0');
    await u.tab();
    const peso = screen.getByLabelText('Peso Unitário');
    await u.clear(peso);
    await u.type(peso, '-5');
    await u.tab();
    expect(screen.getAllByText('Use um Valor Maior que Zero.')).toHaveLength(2);
    const gravado = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    expect([gravado.percentualVenda, gravado.porPax, gravado.pesoUnitario]).toEqual([80, 1, 70]);
  });

  it('muda Por pax (decimal) e Peso unitário', async () => {
    const { u, repos } = await abrirProduto();
    const pax = screen.getByLabelText('Por Pax');
    await u.clear(pax);
    await u.type(pax, '1.5');
    await u.tab();
    const peso = screen.getByLabelText('Peso Unitário');
    await u.clear(peso);
    await u.type(peso, '80');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => {
      const p = (await repos.produtos.listar()).find((x) => x.id === TORTA)!;
      expect([p.porPax, p.pesoUnitario]).toEqual([1.5, 80]);
    });
  });

  it('cadastrar nova embalagem pelo produto já a escolhe', async () => {
    const { u, repos } = await abrirProduto();
    await u.click(screen.getByRole('button', { name: '+ Cadastrar Nova Embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const select = screen.getByLabelText('Valor Embalagem');
    await waitFor(() => expect(within(select).getByRole('option', { name: /Caixa kraft/, selected: true })).toBeInTheDocument());
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toMatch(/^caixa-kraft-/));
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
    await u.selectOptions(await screen.findByLabelText('Valor Embalagem'), 'caixa');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa'));
    await waitFor(() => expect(valorDaLinha('Valor Total Unitário')).toBe('R$ 159,40')); // 154,40 + 5
  });

  it('"Sem embalagem" grava embalagemId vazio e o valor total unitário cai R$ 10,00', async () => {
    const { u, repos } = await abrirProduto();
    expect(valorDaLinha('Valor Total Unitário')).toBe('R$ 164,40');
    await u.selectOptions(screen.getByLabelText('Valor Embalagem'), 'Sem Embalagem');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe(''));
    await waitFor(() => expect(valorDaLinha('Valor Total Unitário')).toBe('R$ 154,40'));
    expect(within(screen.getByLabelText('Valor Embalagem')).getByRole('option', { name: 'Sem Embalagem', selected: true })).toBeInTheDocument();
  });

  it('produto sem embalagem não quebra a loja do cliente', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, embalagemId: '' });
    renderizarApp('/', { repositorios: repos });
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(within(cartao).getByText('R$ 154,40', { exact: false })).toBeInTheDocument();
  });

  it('produto que não existe mostra aviso', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/produtos/nada');
    await entrarNoAdm(u);
    expect(await screen.findByText('Produto Não Encontrado.')).toBeInTheDocument();
  });

  it('o select da embalagem ocupa a célula toda e cada opção mostra o preço', async () => {
    await abrirProduto();
    const select = screen.getByLabelText('Valor Embalagem');
    expect(select.className).not.toMatch(/max-w-/);
    expect(select.className).toMatch(/\bw-full\b/);
    expect(within(select).getByRole('option', { name: /^Embalagem da planilha · R\$\s10,00$/ })).toBeInTheDocument();
  });
});
