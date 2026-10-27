import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

// a loja só abre com a conta do cliente (26/10/2026)
beforeEach(() => entrarComoCliente());

describe('loja do cliente', () => {
  it('não mostra informação interna ao cliente', async () => {
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    for (const proibido of [/custo/i, /margem/i, /% de venda/i, /lucro/i, /embalagem/i]) expect(screen.queryByText(proibido)).toBeNull();
  });

  it('compra só por unidade: sem escolha Unidades/Pessoas e sem preço por pessoa, nem antes nem depois de adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(screen.queryByText(/serve cerca de/i)).toBeNull();
    expect(screen.queryByText(/\/ pessoa/)).toBeNull();
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    expect(within(cartao).queryByRole('radiogroup')).toBeNull();
    expect(within(cartao).queryByRole('radio')).toBeNull();
    expect(screen.queryByText(/pessoa/i)).toBeNull();
  });

  it('cada linha da lista tem nome, "R$ x / unidade" e o botão Adicionar', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(cartao).getByRole('heading', { name: 'Torta de Limão com Merengue Tostado - 20cm' })).toBeInTheDocument();
    expect(within(cartao).getByText('R$ 101,50', { exact: false })).toBeInTheDocument();
    expect(within(cartao).getByText('/ unidade')).toBeInTheDocument();
    expect(within(cartao).queryByText(/\/ pessoa/)).toBeNull();
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
    expect(within(cartao).queryByRole('radiogroup')).toBeNull();
  });

  it('diminuir até zero tira da sacola e a linha volta a mostrar Adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    expect(within(cartao).getByLabelText('Quantidade de Torta Mousse de Alho Poró')).toHaveValue('1');
    await u.click(within(cartao).getByRole('button', { name: 'Diminuir Torta Mousse de Alho Poró' }));
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });

  it('a loja é uma lista por categoria; cada linha tem o lugar da foto, quadrado e do mesmo tamanho (produto sem foto mostra um espaço neutro)', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    const lugar = cartao.querySelector('[data-foto-do-produto]')!;
    expect(lugar).toHaveAttribute('data-foto-do-produto', 'sem-foto');
    expect(lugar).toHaveClass('aspect-square', 'w-[88px]', 'sm:w-[112px]', 'shrink-0');
    expect(lugar).toHaveAttribute('aria-hidden');
    expect(cartao.querySelector('img')).toBeNull();
    expect(cartao).not.toHaveTextContent('Tortas');
    expect(cartao.className).not.toContain('before:pb-[100%]'); // não é mais o cartão quadrado
    expect(cartao.closest('li')!.closest('ul')).toBe(within(cartao.closest('section')!).getByRole('list'));
    expect(within(cartao).getByRole('heading', { name: 'Torta Mousse de Alho Poró' })).toBeInTheDocument();
  });

  it('adiciona por unidades e mostra o total', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
    await u.click(within(cartao).getByRole('button', { name: 'Aumentar Torta Mousse de Alho Poró' })); // 2 unidades
    expect(within(screen.getByRole('region', { name: 'Sacola' })).getByText('R$ 328,80', { exact: false })).toBeInTheDocument(); // barra: 2 × R$ 164,40 (planilha)
    await u.click(screen.getByRole('button', { name: 'Ver sacola' }));
    const painel = screen.getByRole('dialog');
    expect(within(painel).getByText(/2 unidades/)).toBeInTheDocument();
    expect(within(painel).getByText('Entrega')).toBeInTheDocument();
    expect(within(painel).getByText('A combinar')).toBeInTheDocument();
  });

  it('linhas antigas da sacola "por pessoas" guardadas no navegador são descartadas ao ler', async () => {
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: 'torta-mousse-de-alho-poro', modo: 'pessoas', quantidade: 35 },
        { produtoId: 'beef-wellington', modo: 'unidades', quantidade: 1 },
      ]),
    );
    renderizarApp('/');
    const alho = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    expect(within(alho).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('encomendas:sacola')!)).toEqual([{ produtoId: 'beef-wellington', modo: 'unidades', quantidade: 1 }]);
  });

  it('o valor unitário começa igual à planilha e, com um ingrediente editado, passa a vir da receita', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const { unmount } = renderizarApp('/', { repositorios });
    const cartao = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(cartao).getByText('R$ 101,50', { exact: false })).toBeInTheDocument();
    unmount();
    await repositorios.precos.definir('Manteiga sem sal', 60);
    renderizarApp('/', { repositorios });
    const novo = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(novo).getByText('R$ 104,44', { exact: false })).toBeInTheDocument(); // 32,381 ÷ 1800 g × 1050 g = 18,889 ÷ 0,2 + 10
  });

  it('produto esgotado não aparece na loja e volta quando fica à venda de novo', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repositorios.produtos.salvar({ ...beef, ativo: false });
    const { unmount } = renderizarApp('/', { repositorios });
    await screen.findByText('Torta Mousse de Alho Poró');
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    expect(screen.queryByText('Esgotado')).toBeNull();
    unmount();
    await repositorios.produtos.salvar({ ...beef, ativo: true });
    renderizarApp('/', { repositorios });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(linha).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });

  it('a sacola guardada descarta o produto que esgotou, com um aviso curto', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repositorios.produtos.salvar({ ...beef, ativo: false });
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: 'beef-wellington', modo: 'unidades', quantidade: 2 },
        { produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 },
      ]),
    );
    renderizarApp('/', { repositorios });
    expect(await screen.findByText('Alguns itens esgotaram e saíram da sacola.')).toBeInTheDocument();
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('encomendas:sacola')!)).toEqual([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]),
    );
  });

  it('não mostra preços enquanto as embalagens não carregam', async () => {
    const repositorios = { ...criarRepositoriosLocais(localStorage), embalagens: { listar: () => new Promise<never>(() => {}), salvar: async () => {} } };
    renderizarApp('/', { repositorios });
    await screen.findByText('Carregando…');
    await new Promise((r) => setTimeout(r, 100)); // dá tempo de os produtos chegarem
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});

describe('loja: busca e categorias', () => {
  it('a busca pelo nome filtra a lista (sem diferença de acento nem de maiúsculas) e Limpar volta tudo', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'PORO');
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
  });

  it('sem resultado, avisa e oferece ver todos os produtos', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'xyzzy');
    expect(screen.getByText('Nenhum produto encontrado')).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    await u.click(screen.getByRole('button', { name: 'Ver todos os produtos' }));
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Buscar produto' })).toHaveValue('');
  });

  it('as categorias filtram uma por vez; "Todas" volta a lista inteira', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    const grupo = screen.getByRole('group', { name: 'Categorias' });
    const todas = within(grupo).getByRole('button', { name: 'Todas' });
    expect(todas).toHaveAttribute('aria-pressed', 'true');
    await u.click(within(grupo).getByRole('button', { name: 'Tortas' }));
    expect(within(grupo).getByRole('button', { name: 'Tortas' })).toHaveAttribute('aria-pressed', 'true');
    expect(todas).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('heading', { name: 'Tortas', level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pratos Principais', level: 2 })).toBeNull();
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    await u.click(todas);
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
  });

  it('a categoria escolhida tem o fundo da cor de destaque do tema e o texto "sobre o destaque" (sem cor fixa); a outra fica clara', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    const grupo = within(screen.getByRole('group', { name: 'Categorias' }));
    const tortas = grupo.getByRole('button', { name: 'Tortas' });
    expect(tortas).toHaveClass('bg-card', 'text-muted-foreground');
    expect(tortas).not.toHaveClass('bg-primary');
    await u.click(tortas);
    expect(tortas).toHaveClass('bg-primary', 'text-primary-foreground', 'border-primary');
    expect(tortas).not.toHaveClass('bg-foreground', 'text-background');
    expect(grupo.getByRole('button', { name: 'Todas' })).not.toHaveClass('bg-primary');
    // as classes vêm das variáveis do tema (as que a Identidade Visual troca), então mudam junto com ele
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('tailwind.config.ts', 'utf8')).toMatch(/primary: \{ DEFAULT: cor\('destaque'\), foreground: cor\('sobre-destaque'\)/);
  });

  it('o filtro só oferece categorias com produto à venda', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    for (const p of await repositorios.produtos.listar()) if (p.categoria === 'Saladas') await repositorios.produtos.salvar({ ...p, ativo: false });
    renderizarApp('/', { repositorios });
    await screen.findByText('Beef Wellington');
    const grupo = screen.getByRole('group', { name: 'Categorias' });
    expect(within(grupo).queryByRole('button', { name: 'Saladas' })).toBeNull();
    expect(within(grupo).getByRole('button', { name: 'Tortas' })).toBeInTheDocument();
  });
});
