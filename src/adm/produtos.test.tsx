import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { escolherEmbalagem } from '../../testes/embalagem';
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

    it('a lista mostra, por categoria, o nome e só a venda de cada produto (sem custo), sem campos de texto', async () => {
      await abrirAba();
      const tortas = screen.getByRole('region', { name: 'Tortas' });
      expect(within(tortas).getByRole('heading', { name: 'Tortas' })).toBeInTheDocument();
      const torta = within(tortas).getByRole('button', { name: /Torta Mousse de Alho Poró/ });
      expect(texto(torta)).not.toContain('Custo');
      expect(texto(torta)).not.toContain('30,88');
      expect(texto(torta)).toContain('R$ 164,40');
      expect(screen.queryAllByRole('textbox')).toEqual([]);
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
      // um select por produto: a disponibilidade (À Venda, Esgotado Visível, Fora Da Vitrine)
      expect(screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label')!.replace(/^.*: /, ''))).toEqual(Array.from({ length: 14 }, () => 'disponibilidade'));
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Torta Mousse de Alho Poró/ })).not.toBeInTheDocument();
    });

    it('a página Produtos não mostra o PAX (pedido da dona de 04/11/2026); os dados ficam', async () => {
      const { repos } = await abrirAba();
      expect(screen.queryByLabelText('PAX (pessoas)')).toBeNull();
      expect(screen.queryByRole('button', { name: /^Ingredientes para/ })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Planejar Evento' })).toBeNull();
      // o Por Pax da planilha continua guardado (a conta da planilha e a janela do produto usam)
      expect((await repos.produtos.listar()).find((p) => p.id === TORTA)).toMatchObject({ porPax: 1, custo: 30.88 });
    });

    it('um clique na linha abre a janela com o nome, a categoria e as três seções da planilha', async () => {
      const { janela } = await abrirJanela();
      expect(within(janela).getByText('Tortas', { selector: 'p' })).toBeInTheDocument();
      expect(within(janela).getAllByRole('region').map((r) => within(r).getByRole('heading').textContent!.trim())).toEqual(['Cadastro', 'Quantidades', 'Custo e margem', 'Venda']);
      expect(valorNaJanela(janela, 'Quantidades', 'UND')).toBe('G');
      expect(valorNaJanela(janela, 'Quantidades', 'Qtde total (PAX 10)')).toBe('10');
      expect(valorNaJanela(janela, 'Quantidades', 'Total')).toBe('700 g');
      expect(valorNaJanela(janela, 'Quantidades', 'FC')).toBe('1');
      expect(valorNaJanela(janela, 'Quantidades', 'Peso da receita')).toBe('2.450 g');
      expect(valorNaJanela(janela, 'Quantidades', 'Rendimento por pessoas')).toBe('35');
      expect(valorNaJanela(janela, 'Custo e margem', /^Custo/)).toBe('R$ 30,88');
      expect(within(janela).getByText('da planilha')).toBeInTheDocument();
      expect(valorNaJanela(janela, 'Custo e margem', 'Mark up')).toBe('5,00');
      expect(valorNaJanela(janela, 'Custo e margem', 'Lucro por item')).toBe('R$ 123,52');
      expect(valorNaJanela(janela, 'Venda', 'Custo sem embalagem')).toBe('R$ 154,40');
      expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 164,40');
      expect(valorNaJanela(janela, 'Venda', 'Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
      expect(valorNaJanela(janela, 'Venda', 'Valor sugerido de venda')).toBe('R$ 164,40');
    });

    it('a linha abre a janela também pelo teclado', async () => {
      const { u } = await abrirAba();
      linhaDe('Torta Mousse de Alho Poró').focus();
      await u.keyboard('{Enter}');
      expect(await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' })).toBeInTheDocument();
    });

    it('a janela tem só 3 campos de número (os da planilha), 2 selects (categoria e disponibilidade) e a escolha da embalagem', async () => {
      const { u, janela } = await abrirJanela();
      expect(within(janela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por PAX', 'Peso unitário', '% de venda']);
      expect(within(janela).getAllByRole('combobox').map((c) => (c as HTMLSelectElement).labels![0].textContent)).toEqual(['Categoria', 'Disponibilidade']);
      // a escolhida à vista (13/11/2026), com o botão que abre a lista pelo rótulo da linha
      expect(within(janela).getByText('Embalagem da planilha')).toBeInTheDocument();
      expect(within(janela).getByLabelText('Embalagem')).toBe(within(janela).getByRole('button', { name: 'Trocar' }));
      await u.click(within(janela).getByRole('button', { name: 'Trocar' }));
      const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
      expect(within(lista).getByRole('button', { name: /^Embalagem da planilha\s*R\$\s10,00$/, pressed: true })).toBeInTheDocument();
      expect(within(lista).getByRole('button', { name: 'Sem embalagem' })).toBeInTheDocument();
      expect(within(lista).getByRole('button', { name: '+ Cadastrar nova embalagem' })).toBeInTheDocument();
    });

    it('a lista das embalagens busca pelo nome e cadastra uma nova, que já fica escolhida', async () => {
      const { u, janela } = await abrirJanela();
      await u.click(within(janela).getByRole('button', { name: 'Trocar' }));
      const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
      await u.type(within(lista).getByRole('searchbox', { name: 'Buscar embalagem' }), 'pote');
      expect(within(lista).queryByRole('button', { name: /^Embalagem da planilha/ })).toBeNull();
      expect(within(lista).getByText('Nenhuma embalagem encontrada.')).toBeInTheDocument();
      await u.clear(within(lista).getByRole('searchbox', { name: 'Buscar embalagem' }));
      await u.click(within(lista).getByRole('button', { name: '+ Cadastrar nova embalagem' }));
      const nova = await screen.findByRole('dialog', { name: 'Nova embalagem' });
      await u.type(within(nova).getByLabelText('Nome'), 'Saco de presente');
      await u.type(within(nova).getByLabelText('Custo (R$)'), '3');
      await u.click(within(nova).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nova embalagem' })).toBeNull());
      expect(await within(janela).findByText('Saco de presente')).toBeInTheDocument();
      // 154,40 sem embalagem + 3,00 do saco
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 157,40'));
      await u.click(within(janela).getByRole('button', { name: 'Remover embalagem' }));
      expect(within(janela).getByRole('button', { name: 'Escolher embalagem' })).toBeInTheDocument();
    });

    it('editar % de venda na janela e Salvar grava, muda o valor total unitário na janela e na lista, e não troca o custo', async () => {
      const { u, repos, janela } = await abrirJanela();
      const campo = within(janela).getByLabelText('% de venda');
      await u.clear(campo);
      await u.type(campo, '75');
      await u.tab();
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
      // 30,88 / 0,25 + 10 = 133,52
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 133,52'));
      expect(within(janela).getByText('Salvo')).toBeInTheDocument();
      expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
      await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]); // o do rodapé (o X do canto também se chama Fechar)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(texto(linhaDe('Torta Mousse de Alho Poró'))).toContain('R$ 133,52');
    });

    it('trocar a embalagem na janela e Salvar grava só a embalagem', async () => {
      const { u, repos, janela } = await abrirJanela();
      await escolherEmbalagem(u, janela, 'Sem embalagem');
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe(''));
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 154,40'));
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
      expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 164,40');
      await escolherEmbalagem(u, janela, 'Caixa kraft');
      // 154,40 sem embalagem + 25,00 da caixa
      await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 179,40'));
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa-kraft'));
      await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(texto(linhaDe('Torta Mousse de Alho Poró'))).toContain('R$ 179,40');
      adm.unmount();

      await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
      renderizarApp('/', { repositorios: repos, consultas });
      const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
      expect(texto(within(cartao).getByText(/179,40/))).toBe('R$ 179,40');
      expect(within(cartao).queryByText(/164,40/)).toBeNull();
    });

    it('valor inválido na janela mostra o erro e não grava', async () => {
      const { u, repos, janela } = await abrirJanela();
      const campo = within(janela).getByLabelText('% de venda');
      await u.clear(campo);
      await u.type(campo, '100');
      await u.tab();
      expect(await within(janela).findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
      const peso = within(janela).getByLabelText('Peso unitário');
      await u.clear(peso);
      await u.type(peso, '0');
      await u.tab();
      expect(await within(janela).findByText('Use um valor maior que zero.')).toBeInTheDocument();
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
      await u.click(within(janela).getByRole('link', { name: 'Abrir receita' }));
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
      expect(within(janela).queryByRole('link', { name: 'Abrir receita' })).not.toBeInTheDocument();
    });
  });

  it('a tabela segue as colunas da planilha, com o custo "da planilha" e o valor sugerido de venda', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    const rotulos = within(tabela).getAllByRole('rowheader').map((c) => c.textContent);
    expect(rotulos).toEqual([
      'UND',
      'Por PAX',
      'Qtde total',
      'Peso unitário',
      'Total',
      'FC',
      'Peso da receita',
      'Rendimento por pessoas',
      'Custo da planilha',
      'Mark up',
      '% de venda',
      'Lucro por item',
      'Custo sem embalagem',
      'Valor embalagem',
      'Valor total unitário',
      'Valor por pessoa (PAX 10)',
      'Valor sugerido de venda',
    ]);
    expect(within(tabela).getByText('da planilha')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Precificação' })).not.toBeInTheDocument();
    // custo 30,88 (da planilha) e 80 %: 154,40 sem embalagem + 10 = 164,40
    expect(valorDaLinha('UND')).toBe('G');
    expect(valorDaLinha('Qtde total')).toBe('10');
    expect(valorDaLinha('Total')).toBe('700 g');
    expect(valorDaLinha('FC')).toBe('1');
    expect(valorDaLinha('Peso da receita')).toBe('2.450 g');
    expect(valorDaLinha('Rendimento por pessoas')).toBe('35');
    expect(valorDaLinha('Custo da planilha')).toBe('R$ 30,88');
    expect(valorDaLinha('Mark up')).toBe('5,00');
    expect(valorDaLinha('Lucro por item')).toBe('R$ 123,52');
    expect(valorDaLinha('Custo sem embalagem')).toBe('R$ 154,40');
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 164,40');
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
    expect(valorDaLinha('Valor sugerido de venda')).toBe('R$ 164,40');
  });

  it('só Por PAX, Peso unitário e % de venda são editáveis na tabela (o PAX fica fora)', async () => {
    await abrirProduto();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por PAX', 'Peso unitário', '% de venda']);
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
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
  });

  it('mudar % de venda e Salvar muda o preço que o cliente vê', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    // 30,88 / 0,25 + 10 = 133,52
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 133,52'));
  });

  it('salvar no ADM não troca o custo da planilha pelo calculado', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
  });

  it('valor inválido mostra o erro e não grava', async () => {
    const { u, repos } = await abrirProduto();
    const pv = screen.getByLabelText('% de venda');
    await u.clear(pv);
    await u.type(pv, '100');
    await u.tab();
    expect(await screen.findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
    const pax = screen.getByLabelText('Por PAX');
    await u.clear(pax);
    await u.type(pax, '0');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
    await u.clear(peso);
    await u.type(peso, '-5');
    await u.tab();
    expect(screen.getAllByText('Use um valor maior que zero.')).toHaveLength(2);
    const gravado = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    expect([gravado.percentualVenda, gravado.porPax, gravado.pesoUnitario]).toEqual([80, 1, 70]);
  });

  it('muda Por PAX (decimal) e Peso unitário', async () => {
    const { u, repos } = await abrirProduto();
    const pax = screen.getByLabelText('Por PAX');
    await u.clear(pax);
    await u.type(pax, '1.5');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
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
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const select = screen.getByLabelText('Valor embalagem');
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
    await u.selectOptions(await screen.findByLabelText('Valor embalagem'), 'caixa');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa'));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 159,40')); // 154,40 + 5
  });

  it('"Sem embalagem" grava embalagemId vazio e o valor total unitário cai R$ 10,00', async () => {
    const { u, repos } = await abrirProduto();
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 164,40');
    await u.selectOptions(screen.getByLabelText('Valor embalagem'), 'Sem embalagem');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe(''));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 154,40'));
    expect(within(screen.getByLabelText('Valor embalagem')).getByRole('option', { name: 'Sem embalagem', selected: true })).toBeInTheDocument();
  });

  it('produto sem embalagem não quebra a loja do cliente', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, embalagemId: '' });
    await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
    renderizarApp('/', { repositorios: repos });
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(within(cartao).getByText('R$ 154,40', { exact: false })).toBeInTheDocument();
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
