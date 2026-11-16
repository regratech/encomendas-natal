import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

// a loja só abre com a conta do cliente (26/10/2026)
beforeEach(() => entrarComoCliente());
// os testes que trocam a rolagem ou o IntersectionObserver não deixam a troca para os outros, nem quando falham
const rolagemOriginal = Element.prototype.scrollIntoView;
afterEach(() => {
  Element.prototype.scrollIntoView = rolagemOriginal;
  vi.unstubAllGlobals();
});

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
    await u.click(within(cartao).getByRole('button', { name: /^Adicionar/ }));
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
    expect(within(cartao).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
    expect(within(cartao).queryByRole('radiogroup')).toBeNull();
  });

  it('diminuir até zero tira da sacola e a linha volta a mostrar Adicionar', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: /^Adicionar/ }));
    expect(within(cartao).getByLabelText('Quantidade de Torta Mousse de Alho Poró')).toHaveValue('1');
    await u.click(within(cartao).getByRole('button', { name: 'Diminuir Torta Mousse de Alho Poró' }));
    expect(within(cartao).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });

  it('a loja é uma lista por categoria; cada linha tem o lugar da foto, deitado e do mesmo tamanho (desenho de 12/11/2026) (produto sem foto mostra um espaço neutro)', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    const lugar = cartao.querySelector('[data-foto-do-produto]')!;
    expect(lugar).toHaveAttribute('data-foto-do-produto', 'sem-foto');
    expect(lugar).toHaveClass('aspect-[4/3]', 'w-[104px]', 'sm:w-[148px]', 'shrink-0');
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
    await u.click(within(cartao).getByRole('button', { name: /^Adicionar/ }));
    await u.click(within(cartao).getByRole('button', { name: 'Aumentar Torta Mousse de Alho Poró' })); // 2 unidades
    expect(within(screen.getByRole('region', { name: 'Sacola' })).getByText('R$ 328,80', { exact: false })).toBeInTheDocument(); // barra: 2 × R$ 164,40 (planilha)
    await u.click(screen.getByRole('link', { name: 'Ver sacola' }));
    expect(await screen.findByRole('heading', { name: 'Sua sacola' })).toBeInTheDocument();
    expect(screen.getByText(/2 unidades/)).toBeInTheDocument();
    expect(screen.getByText('Frete').nextSibling).toHaveTextContent('Calculado no próximo passo');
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
    expect(within(alho).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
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
    expect(within(linha).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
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
    const repositorios = { ...criarRepositoriosLocais(localStorage), embalagens: { listar: () => new Promise<never>(() => {}), salvar: async () => {}, excluir: async () => {} } };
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
    await u.click(screen.getByRole('button', { name: 'Abrir busca' }));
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
    await u.click(screen.getByRole('button', { name: 'Abrir busca' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'xyzzy');
    expect(screen.getByText('Nenhum produto encontrado')).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    await u.click(screen.getByRole('button', { name: 'Ver todos os produtos' }));
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Buscar produto' })).toHaveValue('');
  });

  it('a barra de categorias (desenho de 12/11/2026): "Todas" primeiro, marcada; escolher uma categoria mostra só ela, e "Todas" volta a mostrar tudo', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    expect(within(barra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todas', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    expect(within(barra).getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-current', 'true');
    await u.click(within(barra).getByRole('button', { name: 'Sobremesas' }));
    expect(within(barra).getByRole('button', { name: 'Sobremesas' })).toHaveAttribute('aria-current', 'true');
    expect(within(barra).getByRole('button', { name: 'Todas' })).not.toHaveAttribute('aria-current');
    expect(document.getElementById('categoria-sobremesas')).not.toBeNull();
    expect(document.getElementById('categoria-tortas')).toBeNull();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    // a categoria escolhida aparece inteira (as 5 sobremesas, sem o "Ver todas")
    expect(within(document.getElementById('categoria-sobremesas')!).getAllByRole('article')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /^Ver todos os produtos de/ })).toBeNull();
    await u.click(within(barra).getByRole('button', { name: 'Todas' }));
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
  });

  it('em "Todas", cada categoria mostra 4 produtos; o "Ver todas" aparece só onde há mais e mostra a categoria inteira', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    const tortas = document.getElementById('categoria-tortas')!;
    expect(within(tortas).getAllByRole('article')).toHaveLength(4);
    expect(screen.queryByText('Galette de Abóboras - 25 cm')).toBeNull();
    // Saladas tem 2: sem o "Ver todas"
    expect(within(document.getElementById('categoria-saladas')!).queryByRole('button', { name: /Ver todos os produtos/ })).toBeNull();
    const verTodas = within(tortas).getByRole('button', { name: 'Ver todos os produtos de Tortas' });
    expect(verTodas).toHaveTextContent('Ver todas');
    await u.click(verTodas);
    expect(within(document.getElementById('categoria-tortas')!).getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Galette de Abóboras - 25 cm')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: 'Tortas' })).toHaveAttribute('aria-current', 'true');
  });

  it('buscando, aparece tudo o que a busca achou (sem o limite de "Todas")', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    await u.click(screen.getByRole('button', { name: 'Abrir busca' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'torta');
    expect(within(document.getElementById('categoria-tortas')!).getAllByRole('article')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /^Ver todos os produtos de/ })).toBeNull();
  });

  it('as seções de todas as categorias aparecem ao mesmo tempo, e a barra fica presa logo abaixo do topo', async () => {
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    // o nome do buffet na capa e os títulos do rodapé também são títulos; aqui contam só os das seções
    const titulos = screen.getAllByRole('heading', { level: 2 }).filter((h) => !h.closest('[aria-label="Capa da loja"]') && !h.closest('footer')).map((h) => h.textContent);
    expect(titulos).toEqual(['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    expect(document.getElementById('categoria-pratos-principais')).toContainElement(screen.getByText('Beef Wellington'));
    expect(screen.getByRole('navigation', { name: 'Categorias' }).closest('.sticky')).toHaveClass('top-16');
  });

  it('o filtro só oferece categorias com produto à venda', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    for (const p of await repositorios.produtos.listar()) if (p.categoria === 'Saladas') await repositorios.produtos.salvar({ ...p, ativo: false });
    renderizarApp('/', { repositorios });
    await screen.findByText('Beef Wellington');
    const grupo = screen.getByRole('navigation', { name: 'Categorias' });
    expect(within(grupo).queryByRole('button', { name: 'Saladas' })).toBeNull();
    expect(within(grupo).getByRole('button', { name: 'Tortas' })).toBeInTheDocument();
  });

  it('a categoria nova do buffet ganha a aba dela, na ordem da lista (04/11/2026)', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    await repositorios.categorias.criar('Pratos Especiais');
    // sobe até a segunda posição: Tortas, Pratos Especiais, Saladas… (o Beef era o único prato principal: essa aba sai)
    for (let i = 0; i < 4; i++) await repositorios.categorias.mover('Pratos Especiais', 'acima');
    const beef = (await repositorios.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repositorios.produtos.salvar({ ...beef, categoria: 'Pratos Especiais' });
    renderizarApp('/', { repositorios });
    await screen.findByText('Beef Wellington');
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    expect(within(barra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todas', 'Tortas', 'Pratos Especiais', 'Saladas', 'Acompanhamentos', 'Sobremesas']);
    expect(document.getElementById('categoria-pratos-especiais')).toContainElement(screen.getByText('Beef Wellington'));
  });

  it('o produto antigo com uma categoria fora da lista do buffet continua na vitrine, no fim', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    // a lista guardada sem "Tortas": as tortas ficam com uma categoria que não está mais nela (dado antigo)
    localStorage.setItem('encomendas:categorias', JSON.stringify(['Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']));
    renderizarApp('/', { repositorios });
    await screen.findByText('Beef Wellington');
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    expect(within(barra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas', 'Tortas']);
    expect(document.getElementById('categoria-tortas')).toContainElement(screen.getByText('Torta Mousse de Alho Poró'));
  });

  it('se a lista de categorias falhar, os produtos aparecem do mesmo jeito, na ordem de fábrica', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    repositorios.categorias.listar = () => Promise.reject(new Error('falhou'));
    renderizarApp('/', { repositorios });
    expect(await screen.findByText('Beef Wellington')).toBeInTheDocument();
    expect(screen.queryByText('Não foi possível carregar os produtos. Atualize a página para tentar novamente.')).toBeNull();
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    expect(within(barra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todas', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
  });
});
