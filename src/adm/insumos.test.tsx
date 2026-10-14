import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { ItemDaPlanilha } from '@/dominio/insumos-da-planilha';
import { abrirNoAdm, criarInsumo, lancar, type Usuario } from '../../testes/estoque';

const tabela = () => screen.getByRole('table', { name: 'Insumos' });
/** A linha da tabela deste insumo (o nome é o botão que abre a janela do item). */
const linhaDe = (nome: string) => within(tabela()).getByRole('button', { name: nome }).closest('tr') as HTMLElement;
const nomesNaTabela = () => [...tabela().querySelectorAll('tbody tr')].map((tr) => within(tr as HTMLElement).getAllByRole('button')[0].textContent);
const campoDoPreco = (nome: string) => screen.getByRole('textbox', { name: `Preço de Compra por Unidade: ${nome}` });
const buscar = async (u: Usuario, texto: string) => {
  await u.clear(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }));
  await u.type(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }), texto);
};
const categoria = (nome: RegExp) => within(screen.getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: nome });
const contagem = () => screen.getByLabelText('Contagem');

const item = (extra: Partial<ItemDaPlanilha> & { nome: string }): ItemDaPlanilha => ({ linha: 1, codigo: null, categoria: 'MASSAS ZETA', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1, ...extra });
/** As duas linhas do modelo da dona, vindas da planilha: Espaguete (FC 1,02) e Penne (FC 0,54), as duas ainda sem preço. */
async function comOModelo(repos: Repositorios) {
  await repos.insumos.registrarDaPlanilha([
    item({ linha: 1, codigo: 'MPZT001', nome: 'Espaguete Zeta', fc: 1.02 }),
    item({ linha: 2, codigo: 'MPZT002', nome: 'Penne Zeta', fc: 0.54 }),
    item({ linha: 3, codigo: 'MPZT003', nome: 'Licor Zeta', categoria: 'BEBIDAS ZETA', subcategoria: 'LICORES', unidade: 'und', embalagem: 'Caixa', fc: null }),
  ]);
}
const insumoDe = async (repos: Repositorios, nome: string) => (await repos.insumos.listar()).find((i) => i.nome === nome)!;

describe('ADM: Insumos (a tabela da dona)', () => {
  it('as colunas são as dela, na ordem dela, e as linhas do modelo batem: Espaguete 6,98 × 1,02 = 7,12 (98%) e Penne 6,00 × 0,54 = 3,24 (185%)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([
      { nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' },
      { nome: 'Penne Zeta', preco: 6, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' },
    ]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    expect(within(tabela()).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Código',
      'Descrição',
      'Unidade',
      'Preço de Compra',
      'FC',
      'Rendimento',
      'Custo Líquido',
      'Estoque',
    ]);
    // os nomes curtos cabem numa linha; o nome inteiro aparece ao passar o mouse
    const cabecalhos = within(tabela()).getAllByRole('columnheader');
    expect(cabecalhos.slice(3, 6).map((th) => th.getAttribute('title'))).toEqual(['Preço de Compra por Unidade (R$)', 'Fator de Correção', 'Rendimento (%)']);
    await buscar(u, 'zeta');
    const celulas = (nome: string) => within(linhaDe(nome)).getAllByRole('cell');
    const espaguete = celulas('Espaguete Zeta');
    expect(espaguete[0]).toHaveTextContent('MPZT001');
    expect(within(espaguete[2]).getByRole('combobox', { name: 'Unidade: Espaguete Zeta' })).toHaveValue('kg');
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('6,98');
    expect(espaguete[4]).toHaveTextContent('1,02');
    expect(espaguete[5]).toHaveTextContent('98%');
    expect(espaguete[6]).toHaveTextContent('R$ 7,12');
    const penne = celulas('Penne Zeta');
    expect(campoDoPreco('Penne Zeta')).toHaveValue('6,00');
    expect(penne[4]).toHaveTextContent('0,54');
    expect(penne[5]).toHaveTextContent('185%');
    expect(penne[6]).toHaveTextContent('R$ 3,24');
    // sem FC na planilha: a marca "Sem FC", nunca um fator presumido
    const licor = celulas('Licor Zeta');
    expect(licor[4]).toHaveTextContent('Sem FC');
    expect(licor[5]).toHaveTextContent('Sem FC');
    expect(licor[6]).toHaveTextContent('Sem Preço');
    // o texto fixo das unidades fica como é
    expect(within(espaguete[2]).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg', 'ml', 'L', 'und']);
  });

  it('só a Unidade e o Preço de Compra são campos: as colunas calculadas são só leitura e vêm sombreadas', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'espaguete zeta');
    const linha = linhaDe('Espaguete Zeta');
    expect(linha.querySelectorAll('input, select, textarea')).toHaveLength(2);
    expect(within(linha).getAllByRole('combobox')).toHaveLength(1);
    expect(within(linha).getAllByRole('textbox')).toHaveLength(1);
    const calculadas = [...linha.querySelectorAll('[data-calculada]')] as HTMLElement[];
    expect(calculadas).toHaveLength(3); // FC, Rendimento e Custo Líquido
    for (const td of calculadas) {
      expect(td.querySelector('input, select')).toBeNull();
      expect(td.className).toMatch(/md:bg-muted/);
      expect(td.className).toMatch(/md:text-right/);
      expect(td).toHaveClass('numeros');
    }
    // no cabeçalho as três também vêm sombreadas; as outras não
    const cabecalhos = within(tabela()).getAllByRole('columnheader');
    expect(cabecalhos.map((th) => /\bbg-muted\b/.test(th.className))).toEqual([false, false, false, false, true, true, true, false]);
  });

  it('é uma tabela de verdade a partir do tablet: uma linha compacta por item, descrição flexível, números à direita, cabeçalho preso no alto e o estoque num botão pequeno no fim da linha', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'espaguete zeta');
    expect(tabela()).toHaveClass('md:table', 'md:table-fixed');
    const cabecalhos = within(tabela()).getAllByRole('columnheader');
    for (const th of cabecalhos) expect(th.className).toMatch(/md:sticky/);
    // só a Descrição não tem largura fixa: ela fica com o que sobra
    expect(cabecalhos.map((th) => /md:w-\[/.test(th.className))).toEqual([true, false, true, true, true, true, true, true]);
    const linha = linhaDe('Espaguete Zeta');
    expect(linha).toHaveClass('md:table-row', 'md:h-[46px]');
    // o preço de base é um ponto discreto dentro da célula do preço, sem segunda linha: o nome fica para o leitor de tela
    const preco = within(linha).getAllByRole('cell')[3];
    const marca = preco.querySelector('[data-preco-de-base]')!;
    expect(marca).toHaveAttribute('title', 'Preço de Base');
    expect(marca).toHaveClass('absolute', 'rounded-full');
    expect(within(marca as HTMLElement).getByText('Preço de Base')).toHaveClass('sr-only');
    expect(campoDoPreco('Espaguete Zeta')).toHaveClass('text-right', 'h-8');
    expect(campoDoPreco('Espaguete Zeta').parentElement!.children).toHaveLength(2); // o ponto e o campo, nada embaixo
    // o estoque: um botão pequeno, só com o ícone, na última célula
    const estoque = within(within(linha).getAllByRole('cell')[7]).getByRole('button', { name: 'Estoque: Espaguete Zeta' });
    expect(estoque).toHaveClass('h-8', 'w-8');
    expect(estoque.textContent).toBe('');
    await u.click(estoque);
    expect(await screen.findByRole('dialog', { name: /Espaguete Zeta/ })).toBeInTheDocument();
  });

  it('o aviso da região fica sempre à vista, e a contagem diz quantos itens há e quantos estão sem preço', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const total = (await repos.insumos.listar()).length;
    await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    expect(screen.getByRole('note')).toHaveTextContent('Os Preços São uma Base. Ajuste o Valor de Cada Insumo Conforme a Sua Região.');
    expect(contagem()).toHaveTextContent(`${total} Itens, 3 sem Preço`);
    // o aviso é uma linha fina, sem caixa
    expect(screen.getByRole('note').className).not.toMatch(/\bborder\b|\bbg-accent\b|py-3/);
    expect(contagem().className).toMatch(/text-\[12px\]/);
    // a busca e os filtros ficam numa barra só, presa no alto da tela a partir do tablet
    const barra = screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }).closest('[data-filtros]')! as HTMLElement;
    expect(barra.className).toMatch(/md:sticky/);
    expect(barra).toHaveClass('md:flex', 'md:items-center');
    expect(within(barra).getAllByRole('combobox').map((c) => c.getAttribute('aria-label'))).toEqual(['Categoria', 'Preço', 'Situação do Estoque']);
  });

  it('digitar o preço e sair do campo grava: diz "Salvo", o preço passa a ser da dona e some a marca "Sem Preço"; Enter também grava', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'zeta');
    expect(within(linhaDe('Espaguete Zeta')).getAllByText('Sem Preço').length).toBeGreaterThan(0);
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('');

    await u.type(campoDoPreco('Espaguete Zeta'), '6,98');
    await u.tab();
    expect(await within(linhaDe('Espaguete Zeta')).findByRole('status')).toHaveTextContent('Salvo');
    await waitFor(() => expect(within(linhaDe('Espaguete Zeta')).getAllByRole('cell')[6]).toHaveTextContent('R$ 7,12'));
    expect(within(linhaDe('Espaguete Zeta')).queryByText('Sem Preço')).toBeNull();
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(salvo).not.toHaveProperty('semPreco');
    expect(contagem()).toHaveTextContent('2 sem Preço');

    await u.type(campoDoPreco('Penne Zeta'), '6{Enter}');
    await waitFor(() => expect(within(linhaDe('Penne Zeta')).getAllByRole('cell')[6]).toHaveTextContent('R$ 3,24'));
    expect(campoDoPreco('Penne Zeta')).toHaveValue('6,00');
    expect(await insumoDe(repos, 'Penne Zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('preço de base aparece marcado "Preço de Base"; ao digitar outro valor, a marca some e o preço é da dona', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'espaguete zeta');
    expect(within(linhaDe('Espaguete Zeta')).getByText('Preço de Base')).toBeInTheDocument();
    // sair do campo sem mexer não grava nem tira a marca
    await u.click(campoDoPreco('Espaguete Zeta'));
    await u.tab();
    expect(within(linhaDe('Espaguete Zeta')).getByText('Preço de Base')).toBeInTheDocument();
    expect(await insumoDe(repos, 'Espaguete Zeta')).toMatchObject({ precoDeBase: { fonte: 'Mercado Zeta', data: '2026-10-10' }, precoDefinido: false });

    await u.clear(campoDoPreco('Espaguete Zeta'));
    await u.type(campoDoPreco('Espaguete Zeta'), '7,50');
    await u.tab();
    await waitFor(() => expect(within(linhaDe('Espaguete Zeta')).queryByText('Preço de Base')).toBeNull());
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(salvo).not.toHaveProperty('precoDeBase');
  });

  it('preço que não é número avisa na linha e não grava; apagar o campo não apaga o preço; falha ao gravar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), 'doze');
    await u.tab();
    expect(await within(linhaDe('Glucose Zeta')).findByRole('alert')).toHaveTextContent('Informe um Preço Válido, como 6,98.');
    expect(campoDoPreco('Glucose Zeta')).toHaveAttribute('aria-invalid', 'true');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.tab();
    expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00');
    expect((await insumoDe(repos, 'Glucose Zeta')).precoPorEmbalagem).toBe(20);

    repos.insumos.salvar = () => Promise.reject(new Error('sem conexão'));
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), '25');
    await u.tab();
    expect(await within(linhaDe('Glucose Zeta')).findByRole('alert')).toHaveTextContent('Não Foi Possível Salvar.');
    expect(insumo.precoPorEmbalagem).toBe(20);
  });

  it('trocar a Unidade na linha grava na hora; com movimentações no estoque, só dentro da mesma medida', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const glucose = await criarInsumo(repos, { nome: 'Glucose Zeta' }); // em g
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'zeta');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Licor Zeta' }), 'L');
    expect(await within(linhaDe('Licor Zeta')).findByRole('status')).toHaveTextContent('Salvo');
    expect(await insumoDe(repos, 'Licor Zeta')).toMatchObject({ unidade: 'L', semPreco: true });
    expect(within(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    // de g para kg: o preço acompanha (R$ 0,02 por g são R$ 20,00 por kg) e o saldo também
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' }), 'kg');
    await waitFor(() => expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00'));
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, saldo: 0.5 });
  });
});

describe('ADM: Insumos (organização da lista)', () => {
  it('busca pelo nome ou pelo código; categorias com a contagem, subcategoria e os filtros de preço e de estoque', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Penne Zeta', preco: 6, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const noMinimo = await criarInsumo(repos, { nome: 'Zeta no Mínimo', categoria: 'Massas Zeta', estoqueMinimo: 200 });
    await lancar(repos, { alvo: 'insumo', alvoId: noMinimo.id, tipo: 'compra', quantidade: 200 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });

    await buscar(u, 'zeta');
    expect(nomesNaTabela()).toEqual(['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta', 'Zeta no Mínimo']);
    expect(contagem()).toHaveTextContent('Mostrando 4');
    await buscar(u, 'mpzt002');
    expect(nomesNaTabela()).toEqual(['Penne Zeta']);
    await buscar(u, 'nada com este nome');
    expect(screen.getByText('Nenhum Insumo Encontrado.')).toBeInTheDocument();
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }));

    // categorias: o nome como a tela escreve e quantos itens tem; maiúsculas não separam ("MASSAS ZETA" e "Massas Zeta")
    expect(categoria(/^Todas/)).toHaveAttribute('aria-pressed', 'true');
    expect(categoria(/^Massas Zeta/)).toHaveTextContent('Massas Zeta3');
    expect(categoria(/^Itens das Receitas/)).toHaveTextContent(/Itens das Receitas\d+/);
    await u.click(categoria(/^Massas Zeta/));
    expect(categoria(/^Massas Zeta/)).toHaveAttribute('aria-pressed', 'true');
    expect(nomesNaTabela()).toEqual(['Espaguete Zeta', 'Penne Zeta', 'Zeta no Mínimo']);
    expect(screen.queryByRole('combobox', { name: 'Subcategoria' })).toBeNull();

    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Sem Preço');
    expect(nomesNaTabela()).toEqual(['Espaguete Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço de Base');
    expect(nomesNaTabela()).toEqual(['Penne Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço Ajustado');
    expect(nomesNaTabela()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Todos os Preços');

    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Estoque Baixo');
    expect(nomesNaTabela()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Estoque Zerado');
    expect(nomesNaTabela()).toEqual(['Espaguete Zeta', 'Penne Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Todo o Estoque');

    // a categoria com subcategorias mostra o seletor delas
    await u.click(categoria(/^Bebidas Zeta/));
    expect(within(screen.getByRole('combobox', { name: 'Subcategoria' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todas as Subcategorias', 'Licores (1)']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Subcategoria' }), 'Licores (1)');
    expect(nomesNaTabela()).toEqual(['Licor Zeta']);
    await u.click(categoria(/^Todas/));
    expect(nomesNaTabela().length).toBeGreaterThan(4);
  });

  it('com muitos itens a tela desenha só uma página (50 linhas) e anda com Anterior e Próxima', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.registrarDaPlanilha(Array.from({ length: 400 }, (_, n) => item({ linha: n + 1, codigo: `MPZT${n}`, nome: `Zeta Item ${String(n + 1).padStart(3, '0')}` })));
    const total = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    expect(tabela().querySelectorAll('tbody tr')).toHaveLength(50);
    expect(contagem()).toHaveTextContent(`${total} Itens, 400 sem Preço`);
    const paginas = Math.ceil(total / 50);
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText(`Página 1 de ${paginas}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await u.click(categoria(/^Massas Zeta/));
    expect(tabela().querySelectorAll('tbody tr')).toHaveLength(50);
    expect(nomesNaTabela()[0]).toBe('Zeta Item 001');
    await u.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(nomesNaTabela()[0]).toBe('Zeta Item 051');
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText('Página 2 de 8')).toBeInTheDocument();
    // filtrar de novo volta à primeira página; com poucos resultados não há páginas
    await buscar(u, 'item 399');
    expect(nomesNaTabela()).toEqual(['Zeta Item 399']);
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).toBeNull();
  });

  it('no celular cada item é um cartão pequeno: descrição e código em cima, unidade, preço e custo líquido embaixo, FC e rendimento menores; nada obriga a página a rolar para o lado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, 'espaguete zeta');
    const linha = linhaDe('Espaguete Zeta');
    // a linha é uma grade no celular e vira linha de tabela a partir do tablet; o cabeçalho só aparece na tabela
    expect(linha.className).toMatch(/\bgrid\b/);
    expect(linha.className).toMatch(/md:table-row/);
    expect(tabela().querySelector('thead')!.className).toMatch(/sr-only/);
    // sem blocos grandes de rótulo e valor: só rótulos pequenos, na mesma linha do valor, nas contas
    const rotulos = [...linha.querySelectorAll('[data-rotulo]')];
    expect(rotulos.map((r) => r.textContent)).toEqual(['FC', 'Rendimento', 'Custo Líquido']);
    for (const rotulo of rotulos) {
      expect(rotulo.className).toMatch(/md:hidden/);
      expect(rotulo.className).not.toMatch(/\bblock\b|mb-1/);
    }
    const [codigo, descricao, unidade, preco, fc, rendimento, custo, estoque] = within(linha).getAllByRole('cell');
    // em cima: código, descrição e o botão do estoque; embaixo: unidade, preço e custo líquido; por último, menor, FC e rendimento
    for (const celula of [codigo, descricao]) expect(celula.className).not.toMatch(/\border-[123]\b/);
    expect(estoque).toHaveClass('order-1');
    for (const celula of [unidade, preco, custo]) expect(celula).toHaveClass('order-2');
    expect(fc).toHaveClass('order-3');
    expect(fc).toHaveTextContent('FC1,02 · Rendimento98%');
    expect(fc.className).toMatch(/text-\[12px\]/);
    expect(rendimento).toHaveClass('hidden', 'md:table-cell'); // no celular o rendimento já está na linha do FC
    // nem a tabela nem quem está em volta dela tem largura mínima ou rolagem lateral
    for (let el: HTMLElement | null = tabela(); el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d|w-max/);
  });

  it('categorias: no computador largo, uma lista ao lado com a contagem, que dá para recolher; nas telas menores, uma lista de escolha só (sem a faixa comprida de pílulas)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('table', { name: 'Insumos' });
    const lista = screen.getByRole('navigation', { name: 'Categorias' });
    expect(lista.className).not.toMatch(/overflow-x-auto|rounded-full/);
    expect(lista.closest('aside')).toHaveClass('hidden', 'xl:block', 'xl:sticky');
    expect(within(lista).getAllByRole('listitem').length).toBeGreaterThan(2);
    expect(categoria(/^Massas Zeta/)).toHaveTextContent('Massas Zeta2');
    expect(categoria(/^Massas Zeta/).className).not.toMatch(/rounded-full/);

    // recolher e mostrar de novo
    const recolher = screen.getByRole('button', { name: 'Recolher Categorias' });
    expect(recolher).toHaveAttribute('aria-expanded', 'true');
    await u.click(recolher);
    expect(screen.queryByRole('navigation', { name: 'Categorias' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Mostrar Categorias' }));
    expect(screen.getByRole('navigation', { name: 'Categorias' })).toBeInTheDocument();

    // a lista de escolha das telas menores: as mesmas categorias, com a contagem, e some no computador largo
    const escolha = screen.getByRole('combobox', { name: 'Categoria' });
    expect(escolha.closest('div.xl\\:hidden')).not.toBeNull();
    const opcoes = within(escolha).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes[0]).toMatch(/^Todas as Categorias \(\d+\)$/);
    expect(opcoes).toContain('Massas Zeta (2)');
    expect(opcoes).toContain('Bebidas Zeta (1)');
    await u.selectOptions(escolha, 'Massas Zeta (2)');
    expect(nomesNaTabela()).toEqual(['Espaguete Zeta', 'Penne Zeta']);
    expect(categoria(/^Massas Zeta/)).toHaveAttribute('aria-pressed', 'true'); // as duas andam juntas
    await u.click(categoria(/^Todas/));
    expect(escolha).toHaveValue('');
  });

  it('erro ao carregar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.insumos.listar = () => Promise.reject(new Error('sem conexão'));
    await abrirNoAdm('/adm/insumos', repos);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Carregar os Insumos.');
  });
});

describe('ADM: Insumos (Novo Insumo)', () => {
  it('pede só Descrição, Unidade, Preço de Compra, Categoria (das que existem) e Fator de Correção; sem preço, o item nasce "Sem Preço"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo Insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Insumo' }));
    // os campos antigos saíram da ficha
    for (const antigo of [/Embalagem/, /Peso/, /Mínima/, /Subcategoria/, /Saldo/]) expect(janela.queryByLabelText(antigo)).toBeNull();
    await u.type(janela.getByLabelText('Descrição'), 'Fusilli Zeta');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    expect(within(janela.getByLabelText('Categoria (Opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Categoria', 'Bebidas Zeta', 'Massas Zeta', 'Itens das Receitas']);
    await u.selectOptions(janela.getByLabelText('Categoria (Opcional)'), 'Massas Zeta');
    await u.type(janela.getByLabelText('Fator de Correção (Opcional)'), '1,02');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Insumo Salvo.');
    expect(screen.queryByRole('dialog')).toBeNull();
    await buscar(u, 'fusilli');
    const celulas = within(linhaDe('Fusilli Zeta')).getAllByRole('cell');
    expect(celulas[0]).toHaveTextContent('Sem Código');
    expect(celulas[4]).toHaveTextContent('1,02');
    expect(celulas[6]).toHaveTextContent('Sem Preço');
    expect(await insumoDe(repos, 'Fusilli Zeta')).toMatchObject({ categoria: 'MASSAS ZETA', unidade: 'kg', fc: 1.02, semPreco: true, precoDefinido: false, quantidadeNaEmbalagem: 1, saldo: 0 });
  });

  it('com preço, ele já é da dona; mostra as mensagens das regras e não grava (obrigatórios, preço negativo, FC zero e nome repetido)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo Insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Insumo' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    const erros = within(await janela.findByRole('alert'));
    expect(erros.getByText('Informe o Nome.')).toBeInTheDocument();
    expect(erros.getByText('Informe a Unidade (g, kg, ml, L ou und).')).toBeInTheDocument();

    await u.type(janela.getByLabelText('Descrição'), 'manteiga SEM sal');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'g');
    await u.type(janela.getByLabelText('Preço de Compra por Unidade (R$) (Opcional)'), '-5');
    await u.type(janela.getByLabelText('Fator de Correção (Opcional)'), '0');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('O Preço de Compra Não Pode Ser Negativo.')).toBeInTheDocument();
    expect(janela.getByText('O Fator de Correção Precisa Ser Maior que Zero.')).toBeInTheDocument();
    expect(janela.getByText('Já Existe um Insumo com Esse Nome.')).toBeInTheDocument();
    expect(janela.queryByText('Informe o Nome.')).toBeNull();
    expect(await repos.insumos.listar()).toHaveLength(antes);

    await u.clear(janela.getByLabelText('Descrição'));
    await u.type(janela.getByLabelText('Descrição'), 'Glucose Zeta');
    await u.clear(janela.getByLabelText('Preço de Compra por Unidade (R$) (Opcional)'));
    await u.type(janela.getByLabelText('Preço de Compra por Unidade (R$) (Opcional)'), '0,02');
    await u.clear(janela.getByLabelText('Fator de Correção (Opcional)'));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Insumo Salvo.');
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ unidade: 'g', precoPorEmbalagem: 0.02, precoDefinido: true, categoria: '' });
  });
});

describe('ADM: Insumos (janela do item e estoque)', () => {
  async function abrirItem(u: Usuario, nome: string) {
    await screen.findByRole('table', { name: 'Insumos' });
    await buscar(u, nome);
    await u.click(screen.getByRole('button', { name: `Estoque: ${nome}` }));
    return within(await screen.findByRole('dialog', { name: nome }));
  }
  const dado = (janela: ReturnType<typeof within>, rotulo: string) => janela.getByText(rotulo, { selector: 'dt' }).nextElementSibling;

  it('mostra os campos da tabela só para leitura, a fonte e a data do preço de base e o tipo de embalagem; "Confirmar Este Preço" torna o preço da dona', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    let janela = await abrirItem(u, 'Espaguete Zeta');
    const ficha = within(janela.getByLabelText('Ficha do Insumo'));
    expect(dado(ficha, 'Código')).toHaveTextContent('MPZT001');
    expect(dado(ficha, 'Descrição')).toHaveTextContent('Espaguete Zeta');
    expect(dado(ficha, 'Unidade')).toHaveTextContent('kg');
    expect(dado(ficha, 'Preço de Compra por Unidade (R$)')).toHaveTextContent('R$ 6,98Preço de Base');
    expect(dado(ficha, 'Fator de Correção')).toHaveTextContent('1,02');
    expect(dado(ficha, 'Rendimento (%)')).toHaveTextContent('98%');
    expect(dado(ficha, 'Custo Líquido')).toHaveTextContent('R$ 7,12');
    expect(dado(ficha, 'Categoria')).toHaveTextContent('Massas Zeta');
    expect(janela.getByText('Preço de Base. Fonte: Mercado Zeta. Pesquisa de 10/10/2026.')).toBeInTheDocument();
    // nenhum campo da ficha é editável aqui; o aviso do estoque começa desligado, sem campo nenhum
    expect(janela.queryAllByRole('textbox')).toHaveLength(0);
    expect(janela.getByRole('switch', { name: 'Avisar quando Estiver Acabando' })).toHaveAttribute('aria-checked', 'false');

    await u.click(janela.getByRole('button', { name: 'Confirmar Este Preço' }));
    expect(await janela.findByRole('status')).toHaveTextContent('Preço Confirmado.');
    expect(janela.queryByRole('button', { name: 'Confirmar Este Preço' })).toBeNull();
    const confirmado = await insumoDe(repos, 'Espaguete Zeta');
    expect(confirmado).toMatchObject({ precoPorEmbalagem: 6.98, precoDefinido: true });
    expect(confirmado).not.toHaveProperty('precoDeBase');
    await u.keyboard('{Escape}');

    janela = await abrirItem(u, 'Licor Zeta');
    expect(dado(janela, 'Tipo de Embalagem')).toHaveTextContent('Caixa');
    expect(dado(janela, 'Categoria')).toHaveTextContent('Bebidas Zeta · Licores');
    expect(dado(janela, 'Fator de Correção')).toHaveTextContent('Sem FC');
    expect(dado(janela, 'Preço de Compra por Unidade (R$)')).toHaveTextContent('Sem Preço');
  });

  it('o aviso do estoque é opcional e diz "quando restarem X": ligar, digitar, ver a frase e salvar; desligar apaga o aviso; nada mexe no preço nem no saldo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    const estoque = within(janela.getByRole('region', { name: 'Estoque' }));
    expect(estoque.getByText('Normal')).toBeInTheDocument();
    expect(dado(estoque, 'Saldo')).toHaveTextContent('500 g');
    // os controles antigos saíram: nada de "mínimo", nem "ao atingir" ou "ao ficar abaixo"
    expect(estoque.queryByText(/Mínim|Ao Atingir|Ao Ficar Abaixo/)).toBeNull();
    const chave = estoque.getByRole('switch', { name: 'Avisar quando Estiver Acabando' });
    expect(chave).toHaveAttribute('aria-checked', 'false');
    expect(estoque.queryByLabelText('Avisar quando Restarem')).toBeNull();

    await u.click(chave);
    expect(chave).toHaveAttribute('aria-checked', 'true');
    await u.click(estoque.getByRole('button', { name: 'Salvar Aviso' }));
    expect(await estoque.findByRole('alert')).toHaveTextContent('Informe Quanto Pode Restar, como 2.');
    await u.type(estoque.getByLabelText('Avisar quando Restarem'), '500');
    expect(estoque.getByText('Você Será Avisada quando Restarem 500 g.')).toBeInTheDocument();
    await u.click(estoque.getByRole('button', { name: 'Salvar Aviso' }));
    expect(await estoque.findByRole('status')).toHaveTextContent('Aviso Salvo.');
    await waitFor(() => expect(estoque.getByText('Baixo')).toBeInTheDocument());
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ estoqueMinimo: 500, alertaQuando: 'atingir', saldo: 500, precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000 });

    await u.click(chave);
    expect(await estoque.findByRole('status')).toHaveTextContent('Aviso Desligado.');
    await waitFor(() => expect(estoque.getByText('Normal')).toBeInTheDocument());
    expect(await insumoDe(repos, 'Glucose Zeta')).not.toHaveProperty('estoqueMinimo');
  });

  it('Entrada, Perda e Ajuste mudam o saldo e voltam para a janela do item; o histórico mostra tudo, do mais novo ao mais antigo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await abrirItem(u, 'Glucose Zeta');
    const doItem = () => within(screen.getByRole('dialog', { name: 'Glucose Zeta' }));
    const saldo = () => dado(doItem(), 'Saldo');

    // entrada de 2 kg num insumo guardado em gramas
    await u.click(doItem().getByRole('button', { name: 'Entrada' }));
    let janela = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    expect(janela.getByText('Saldo Atual').nextElementSibling).toHaveTextContent('0 g');
    expect(within(janela.getByLabelText('Unidade')).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.type(janela.getByLabelText('Quantidade'), '2');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('2.000 g'));
    expect(doItem().getByRole('status')).toHaveTextContent('Movimentação Lançada.');
    expect(doItem().getByText('Normal')).toBeInTheDocument();

    // perda: sem responsável é recusada; maior que o saldo também
    await u.click(doItem().getByRole('button', { name: 'Perda' }));
    janela = within(await screen.findByRole('dialog', { name: 'Perda: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Quantidade'), '200');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Informe o Nome de Quem Está Fazendo o Ajuste ou a Perda.');
    await u.type(janela.getByLabelText('Responsável'), 'Bia');
    await u.clear(janela.getByLabelText('Quantidade'));
    await u.type(janela.getByLabelText('Quantidade'), '5000');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(janela.getByRole('alert')).toHaveTextContent('Saldo Insuficiente: A Saída É Maior que o Saldo em Estoque.'));
    await u.clear(janela.getByLabelText('Quantidade'));
    await u.type(janela.getByLabelText('Quantidade'), '200');
    await u.type(janela.getByLabelText('Observação (Opcional)'), 'Caiu no chão');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('1.800 g'));

    // ajuste: informa o saldo contado e o sistema lança a diferença
    await u.click(doItem().getByRole('button', { name: 'Ajuste' }));
    janela = within(await screen.findByRole('dialog', { name: 'Ajuste: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Saldo Contado'), '1800');
    await u.type(janela.getByLabelText('Responsável'), 'Bia');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('O Saldo Contado É Igual ao Saldo Atual.');
    await u.clear(janela.getByLabelText('Saldo Contado'));
    await u.type(janela.getByLabelText('Saldo Contado'), '1500');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('1.500 g'));

    // histórico do item
    await u.click(doItem().getByRole('button', { name: 'Histórico' }));
    const historico = within(await screen.findByRole('dialog', { name: 'Histórico: Glucose Zeta' }));
    const linhas = within(await historico.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toHaveTextContent('Ajuste');
    expect(linhas[0]).toHaveTextContent('−300 g');
    expect(linhas[0]).toHaveTextContent('Saldo Depois: 1.500 g');
    expect(linhas[0]).toHaveTextContent('Responsável: Bia');
    expect(linhas[1]).toHaveTextContent('Perda');
    expect(linhas[1]).toHaveTextContent('−200 g');
    expect(linhas[1]).toHaveTextContent('Observação: Caiu no chão');
    expect(linhas[2]).toHaveTextContent('Entrada (Compra)');
    expect(linhas[2]).toHaveTextContent('+2 kg');
    expect(linhas[2]).toHaveTextContent('Origem: Manual');
    expect(linhas[2]).toHaveTextContent('Saldo Depois: 2.000 g');
    expect(linhas[2]).toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);

    // o saldo guardado bate com a soma das movimentações
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(1500);
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('histórico vazio avisa que não há movimentação', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    await u.click(janela.getByRole('button', { name: 'Histórico' }));
    expect(await within(await screen.findByRole('dialog', { name: 'Histórico: Glucose Zeta' })).findByText('Nenhuma Movimentação.')).toBeInTheDocument();
  });

  it('clicar duas vezes em Lançar lança uma vez só', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const real = repos.estoque.lancar;
    const chaves: string[] = [];
    repos.estoque.lancar = async (nova) => {
      chaves.push(nova.chaveDaOperacao);
      await new Promise((r) => setTimeout(r, 30));
      return real(nova);
    };
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click((await abrirItem(u, 'Glucose Zeta')).getByRole('button', { name: 'Entrada' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Quantidade'), '500');
    await u.dblClick(janela.getByRole('button', { name: 'Lançar' }));
    await screen.findByRole('dialog', { name: 'Glucose Zeta' });
    expect(new Set(chaves).size).toBe(1);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(1);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(500);
  });

  it('a resposta se perdeu depois de gravar: tentar de novo na mesma janela usa a mesma chave e não lança outra vez', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const real = repos.estoque.lancar;
    const chaves: string[] = [];
    let perder = true;
    repos.estoque.lancar = async (nova) => {
      chaves.push(nova.chaveDaOperacao);
      const feita = await real(nova);
      if (perder) {
        perder = false;
        throw new Error('sem conexão');
      }
      return feita;
    };
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click((await abrirItem(u, 'Glucose Zeta')).getByRole('button', { name: 'Entrada' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Quantidade'), '500');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Não Foi Possível Lançar a Movimentação.');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    const doItem = within(await screen.findByRole('dialog', { name: 'Glucose Zeta' }));

    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toBe(chaves[1]);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(1);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(500);
    await waitFor(() => expect(dado(doItem, 'Saldo')).toHaveTextContent('500 g'));

    // outra janela é outra operação: chave nova
    await u.click(doItem.getByRole('button', { name: 'Entrada' }));
    const outra = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    await u.type(outra.getByLabelText('Quantidade'), '100');
    await u.click(outra.getByRole('button', { name: 'Lançar' }));
    await screen.findByRole('dialog', { name: 'Glucose Zeta' });
    expect(chaves[2]).not.toBe(chaves[0]);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(600);
  });
});
