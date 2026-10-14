import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { ItemDaPlanilha } from '@/dominio/insumos-da-planilha';
import { abrirNoAdm, criarInsumo, lancar, type Usuario } from '../../testes/estoque';

const lista = () => screen.getByRole('list', { name: 'Insumos' });
const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** O botão da linha deste insumo (o nome vem primeiro; depois, o preço). */
const botaoDe = (nome: string) => within(lista()).getByRole('button', { name: new RegExp(`^${escapar(nome)}\\b`) });
const linhaDe = (nome: string) => botaoDe(nome).closest('li') as HTMLElement;
const nomesNaLista = () => [...lista().querySelectorAll(':scope > li')].map((li) => (li.querySelector('button > span') as HTMLElement).textContent);
const campoDoPreco = (nome: string) => screen.getByRole('textbox', { name: `Preço de Compra por Unidade: ${nome}` });
const buscar = async (u: Usuario, texto: string) => {
  await u.clear(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }));
  await u.type(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }), texto);
};
const categoria = (nome: RegExp) => within(screen.getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: nome });
const contagem = () => screen.getByLabelText('Contagem');
const painelDe = (nome: string) => within(screen.getByRole('region', { name: `Detalhes: ${nome}` }));
/** O valor de uma casa da ficha (ou de um dado do estoque), pelo rótulo. */
const dado = (onde: ReturnType<typeof within>, rotulo: string) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling as HTMLElement;
/** Busca o insumo e abre a ficha dele (clicando na linha). */
async function abrirItem(u: Usuario, nome: string) {
  await screen.findByRole('list', { name: 'Insumos' });
  await buscar(u, nome);
  await u.click(botaoDe(nome));
  return within(await screen.findByRole('region', { name: `Detalhes: ${nome}` }));
}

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
const comPrecosDeBase = (repos: Repositorios) =>
  repos.insumos.aplicarPrecosDeBase([
    { nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' },
    { nome: 'Penne Zeta', preco: 6, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' },
  ]);

describe('ADM: Insumos (a lista limpa)', () => {
  it('cada linha mostra só a Descrição e o Preço de Compra, com o ponto pequeno do Preço de Base; sem botão de estoque nem campos', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'zeta');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta']);
    const espaguete = linhaDe('Espaguete Zeta');
    expect(espaguete).toHaveTextContent(/^Espaguete ZetaPreço de BaseR\$ 6,98 \/ kg$/);
    const marca = espaguete.querySelector('[data-preco-de-base]')!;
    expect(marca).toHaveAttribute('title', 'Preço de Base');
    expect(marca).toHaveClass('rounded-full');
    expect(within(marca as HTMLElement).getByText('Preço de Base')).toHaveClass('sr-only');
    expect(linhaDe('Penne Zeta')).toHaveTextContent(/R\$ 6,00 \/ kg$/);
    expect(linhaDe('Licor Zeta')).toHaveTextContent(/^Licor ZetaSem Preço$/);
    // nada além do nome e do preço: nem código, nem FC, nem o ícone do estoque, nem campos
    for (const nome of ['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta']) {
      const linha = linhaDe(nome);
      expect(within(linha).getAllByRole('button')).toHaveLength(1);
      expect(linha.querySelectorAll('input, select, textarea')).toHaveLength(0);
      expect(linha).not.toHaveTextContent(/MPZT|FC|Rendimento|Custo/);
      expect(botaoDe(nome)).toHaveAttribute('aria-expanded', 'false');
    }
    expect(screen.queryByRole('button', { name: /^Estoque:/ })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('clicar no item abre ali mesmo a ficha inteira, como a tabela da dona: Espaguete 6,98 × 1,02 = 7,12 (98%) e Penne 6,00 × 0,54 = 3,24 (185%); um aberto de cada vez', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const espaguete = await abrirItem(u, 'Espaguete Zeta');
    expect(botaoDe('Espaguete Zeta')).toHaveAttribute('aria-expanded', 'true');
    expect(botaoDe('Espaguete Zeta')).toHaveAttribute('aria-controls', screen.getByRole('region', { name: 'Detalhes: Espaguete Zeta' }).id);
    const ficha = within(espaguete.getByLabelText('Ficha do Insumo'));
    expect([...espaguete.getByLabelText('Ficha do Insumo').querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual([
      'Código',
      'Unidade',
      'Preço de Compra',
      'Fator de Correção',
      'Rendimento',
      'Custo Líquido',
    ]);
    expect(dado(ficha, 'Código')).toHaveTextContent('MPZT001');
    expect(within(dado(ficha, 'Unidade')).getByRole('combobox', { name: 'Unidade: Espaguete Zeta' })).toHaveValue('kg');
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('6,98');
    expect(dado(ficha, 'Fator de Correção')).toHaveTextContent('1,02');
    expect(dado(ficha, 'Rendimento')).toHaveTextContent('98%');
    expect(dado(ficha, 'Custo Líquido')).toHaveTextContent('R$ 7,12');
    // só a Unidade e o Preço são campos; as três contas são só leitura e vêm sombreadas
    expect(espaguete.getByLabelText('Ficha do Insumo').querySelectorAll('input, select')).toHaveLength(2);
    const calculadas = [...espaguete.getByLabelText('Ficha do Insumo').querySelectorAll('[data-calculada]')] as HTMLElement[];
    expect(calculadas.map((c) => c.querySelector('dt')!.textContent)).toEqual(['Fator de Correção', 'Rendimento', 'Custo Líquido']);
    for (const c of calculadas) {
      expect(c.querySelector('input, select')).toBeNull();
      expect(c.className).toMatch(/bg-muted/);
    }
    // os nomes inteiros aparecem ao passar o mouse
    expect(espaguete.getByText('Preço de Compra', { selector: 'dt' })).toHaveAttribute('title', 'Preço de Compra por Unidade (R$)');
    expect(espaguete.getByText('Rendimento', { selector: 'dt' })).toHaveAttribute('title', 'Rendimento (%)');

    // abrir outro fecha o primeiro
    await buscar(u, 'zeta');
    await u.click(botaoDe('Penne Zeta'));
    const penne = within(await screen.findByRole('region', { name: 'Detalhes: Penne Zeta' }));
    expect(screen.queryByRole('region', { name: 'Detalhes: Espaguete Zeta' })).toBeNull();
    expect(dado(penne, 'Fator de Correção')).toHaveTextContent('0,54');
    expect(dado(penne, 'Rendimento')).toHaveTextContent('185%');
    expect(dado(penne, 'Custo Líquido')).toHaveTextContent('R$ 3,24');
    // clicar de novo fecha
    await u.click(botaoDe('Penne Zeta'));
    expect(screen.queryByRole('region', { name: 'Detalhes: Penne Zeta' })).toBeNull();

    // sem FC na planilha: a marca "Sem FC", nunca um fator presumido
    await u.click(botaoDe('Licor Zeta'));
    const licor = within(await screen.findByRole('region', { name: 'Detalhes: Licor Zeta' }));
    expect(dado(licor, 'Fator de Correção')).toHaveTextContent('Sem FC');
    expect(dado(licor, 'Rendimento')).toHaveTextContent('Sem FC');
    expect(dado(licor, 'Custo Líquido')).toHaveTextContent('Sem Preço');
    expect(licor.getByText(/Categoria:/).closest('p')).toHaveTextContent('Categoria: Bebidas Zeta · Licores · Tipo de Embalagem: Caixa');
    // o texto fixo das unidades fica como é
    expect(within(licor.getByRole('combobox', { name: 'Unidade: Licor Zeta' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg', 'ml', 'L', 'und']);
  });

  it('o aviso da região fica sempre à vista, e a contagem diz quantos itens há e quantos estão sem preço', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const total = (await repos.insumos.listar()).length;
    await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    expect(screen.getByRole('note')).toHaveTextContent('Os Preços São uma Base. Ajuste o Valor de Cada Insumo Conforme a Sua Região.');
    expect(contagem()).toHaveTextContent(`${total} Itens, 3 sem Preço`);
    expect(screen.getByRole('note').className).not.toMatch(/\bborder\b|\bbg-accent\b|py-3/);
    expect(contagem().className).toMatch(/text-\[12px\]/);
    // a busca e os filtros ficam numa barra só, presa no alto da tela a partir do tablet
    const barra = screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }).closest('[data-filtros]')! as HTMLElement;
    expect(barra.className).toMatch(/md:sticky/);
    expect(barra).toHaveClass('md:flex', 'md:items-center');
    expect(within(barra).getAllByRole('combobox').map((c) => c.getAttribute('aria-label'))).toEqual(['Categoria', 'Preço', 'Situação do Estoque']);
    // nada obriga a página a rolar para o lado
    for (let el: HTMLElement | null = lista(); el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d|w-max/);
  });

  it('digitar o preço na ficha e sair do campo grava: diz "Salvo", o preço passa a ser da dona e a linha mostra o preço novo; Enter também grava', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    let painel = await abrirItem(u, 'Espaguete Zeta');
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('');
    expect(linhaDe('Espaguete Zeta')).toHaveTextContent('Sem Preço');

    await u.type(campoDoPreco('Espaguete Zeta'), '6,98');
    await u.tab();
    expect(await painel.findByRole('status')).toHaveTextContent('Salvo');
    await waitFor(() => expect(dado(painel, 'Custo Líquido')).toHaveTextContent('R$ 7,12'));
    expect(within(botaoDe('Espaguete Zeta')).queryByText('Sem Preço')).toBeNull();
    expect(botaoDe('Espaguete Zeta')).toHaveTextContent('R$ 6,98 / kg');
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(salvo).not.toHaveProperty('semPreco');
    expect(contagem()).toHaveTextContent('2 sem Preço');

    painel = await abrirItem(u, 'Penne Zeta');
    await u.type(campoDoPreco('Penne Zeta'), '6{Enter}');
    await waitFor(() => expect(dado(painel, 'Custo Líquido')).toHaveTextContent('R$ 3,24'));
    expect(campoDoPreco('Penne Zeta')).toHaveValue('6,00');
    expect(await insumoDe(repos, 'Penne Zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('preço de base vem marcado; ao digitar outro valor, a marca some (na ficha e na linha) e o preço é da dona', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const painel = await abrirItem(u, 'Espaguete Zeta');
    expect(painel.getByText('Preço de Base', { selector: '.sr-only' })).toBeInTheDocument();
    // sair do campo sem mexer não grava nem tira a marca
    await u.click(campoDoPreco('Espaguete Zeta'));
    await u.tab();
    expect(await insumoDe(repos, 'Espaguete Zeta')).toMatchObject({ precoDeBase: { fonte: 'Mercado Zeta', data: '2026-10-10' }, precoDefinido: false });

    await u.clear(campoDoPreco('Espaguete Zeta'));
    await u.type(campoDoPreco('Espaguete Zeta'), '7,50');
    await u.tab();
    await waitFor(() => expect(linhaDe('Espaguete Zeta').querySelector('[data-preco-de-base]')).toBeNull());
    expect(painel.queryByText('Preço de Base', { selector: '.sr-only' })).toBeNull();
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(salvo).not.toHaveProperty('precoDeBase');
  });

  it('preço que não é número avisa na ficha e não grava; apagar o campo não apaga o preço; falha ao gravar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const painel = await abrirItem(u, 'Glucose Zeta');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), 'doze');
    await u.tab();
    expect(await painel.findByRole('alert')).toHaveTextContent('Informe um Preço Válido, como 6,98.');
    expect(campoDoPreco('Glucose Zeta')).toHaveAttribute('aria-invalid', 'true');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.tab();
    expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00');
    expect((await insumoDe(repos, 'Glucose Zeta')).precoPorEmbalagem).toBe(20);

    repos.insumos.salvar = () => Promise.reject(new Error('sem conexão'));
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), '25');
    await u.tab();
    expect(await painel.findByRole('alert')).toHaveTextContent('Não Foi Possível Salvar.');
    expect(insumo.precoPorEmbalagem).toBe(20);
  });

  it('trocar a Unidade na ficha grava na hora; com movimentações no estoque, só dentro da mesma medida', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const glucose = await criarInsumo(repos, { nome: 'Glucose Zeta' }); // em g
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const licor = await abrirItem(u, 'Licor Zeta');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Licor Zeta' }), 'L');
    expect(await licor.findByRole('status')).toHaveTextContent('Salvo');
    expect(await insumoDe(repos, 'Licor Zeta')).toMatchObject({ unidade: 'L', semPreco: true });

    await abrirItem(u, 'Glucose Zeta');
    expect(within(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    // de g para kg: o preço acompanha (R$ 0,02 por g são R$ 20,00 por kg) e o saldo também
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' }), 'kg');
    await waitFor(() => expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00'));
    expect(botaoDe('Glucose Zeta')).toHaveTextContent('R$ 20,00 / kg');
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
    await screen.findByRole('list', { name: 'Insumos' });

    await buscar(u, 'zeta');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta', 'Zeta no Mínimo']);
    expect(contagem()).toHaveTextContent('Mostrando 4');
    await buscar(u, 'mpzt002');
    expect(nomesNaLista()).toEqual(['Penne Zeta']);
    await buscar(u, 'nada com este nome');
    expect(screen.getByText('Nenhum Insumo Encontrado.')).toBeInTheDocument();
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }));

    // categorias: o nome como a tela escreve e quantos itens tem; maiúsculas não separam ("MASSAS ZETA" e "Massas Zeta")
    expect(categoria(/^Todas/)).toHaveAttribute('aria-pressed', 'true');
    expect(categoria(/^Massas Zeta/)).toHaveTextContent('Massas Zeta3');
    expect(categoria(/^Itens das Receitas/)).toHaveTextContent(/Itens das Receitas\d+/);
    await u.click(categoria(/^Massas Zeta/));
    expect(categoria(/^Massas Zeta/)).toHaveAttribute('aria-pressed', 'true');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Penne Zeta', 'Zeta no Mínimo']);
    expect(screen.queryByRole('combobox', { name: 'Subcategoria' })).toBeNull();

    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Sem Preço');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço de Base');
    expect(nomesNaLista()).toEqual(['Penne Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço Ajustado');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Todos os Preços');

    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Estoque Baixo');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Estoque Zerado');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Penne Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do Estoque' }), 'Todo o Estoque');

    // a categoria com subcategorias mostra o seletor delas
    await u.click(categoria(/^Bebidas Zeta/));
    expect(within(screen.getByRole('combobox', { name: 'Subcategoria' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todas as Subcategorias', 'Licores (1)']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Subcategoria' }), 'Licores (1)');
    expect(nomesNaLista()).toEqual(['Licor Zeta']);
    await u.click(categoria(/^Todas/));
    expect(nomesNaLista().length).toBeGreaterThan(4);
  });

  it('com muitos itens a tela desenha só uma página (50 linhas) e anda com Anterior e Próxima', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.registrarDaPlanilha(Array.from({ length: 400 }, (_, n) => item({ linha: n + 1, codigo: `MPZT${n}`, nome: `Zeta Item ${String(n + 1).padStart(3, '0')}` })));
    const total = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    expect(nomesNaLista()).toHaveLength(50);
    expect(contagem()).toHaveTextContent(`${total} Itens, 400 sem Preço`);
    const paginas = Math.ceil(total / 50);
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText(`Página 1 de ${paginas}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await u.click(categoria(/^Massas Zeta/));
    expect(nomesNaLista()).toHaveLength(50);
    expect(nomesNaLista()[0]).toBe('Zeta Item 001');
    await u.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(nomesNaLista()[0]).toBe('Zeta Item 051');
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText('Página 2 de 8')).toBeInTheDocument();
    // filtrar de novo volta à primeira página; com poucos resultados não há páginas
    await buscar(u, 'item 399');
    expect(nomesNaLista()).toEqual(['Zeta Item 399']);
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).toBeNull();
  });

  it('categorias: no computador largo, uma lista ao lado com a contagem, que dá para recolher; nas telas menores, uma lista de escolha só', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    const navegacao = screen.getByRole('navigation', { name: 'Categorias' });
    expect(navegacao.className).not.toMatch(/overflow-x-auto|rounded-full/);
    expect(navegacao.closest('aside')).toHaveClass('hidden', 'xl:block', 'xl:sticky');
    expect(within(navegacao).getAllByRole('listitem').length).toBeGreaterThan(2);
    expect(categoria(/^Massas Zeta/)).toHaveTextContent('Massas Zeta2');

    const recolher = screen.getByRole('button', { name: 'Recolher Categorias' });
    expect(recolher).toHaveAttribute('aria-expanded', 'true');
    await u.click(recolher);
    expect(screen.queryByRole('navigation', { name: 'Categorias' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Mostrar Categorias' }));
    expect(screen.getByRole('navigation', { name: 'Categorias' })).toBeInTheDocument();

    const escolha = screen.getByRole('combobox', { name: 'Categoria' });
    expect(escolha.closest('div.xl\\:hidden')).not.toBeNull();
    const opcoes = within(escolha).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes[0]).toMatch(/^Todas as Categorias \(\d+\)$/);
    expect(opcoes).toContain('Massas Zeta (2)');
    expect(opcoes).toContain('Bebidas Zeta (1)');
    await u.selectOptions(escolha, 'Massas Zeta (2)');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Penne Zeta']);
    expect(categoria(/^Massas Zeta/)).toHaveAttribute('aria-pressed', 'true');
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
    for (const antigo of [/Embalagem/, /Peso/, /Mínima/, /Subcategoria/, /Saldo/]) expect(janela.queryByLabelText(antigo)).toBeNull();
    await u.type(janela.getByLabelText('Descrição'), 'Fusilli Zeta');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    expect(within(janela.getByLabelText('Categoria (Opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Categoria', 'Bebidas Zeta', 'Massas Zeta', 'Itens das Receitas']);
    await u.selectOptions(janela.getByLabelText('Categoria (Opcional)'), 'Massas Zeta');
    await u.type(janela.getByLabelText('Fator de Correção (Opcional)'), '1,02');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Insumo Salvo.');
    expect(screen.queryByRole('dialog')).toBeNull();
    const painel = await abrirItem(u, 'Fusilli Zeta');
    expect(dado(painel, 'Código')).toHaveTextContent('Sem Código');
    expect(dado(painel, 'Fator de Correção')).toHaveTextContent('1,02');
    expect(dado(painel, 'Custo Líquido')).toHaveTextContent('Sem Preço');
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

describe('ADM: Insumos (ficha aberta: preço de base e estoque)', () => {
  it('mostra a fonte e a data do preço de base; "Confirmar Este Preço" torna o preço da dona', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const painel = await abrirItem(u, 'Espaguete Zeta');
    expect(painel.getByText('Preço de Base. Fonte: Mercado Zeta. Pesquisa de 10/10/2026.')).toBeInTheDocument();
    expect(painel.getByText(/Categoria:/).closest('p')).toHaveTextContent('Categoria: Massas Zeta');
    // o aviso do estoque começa desligado, sem campo nenhum
    expect(painel.getByRole('switch', { name: 'Avisar quando Estiver Acabando' })).toHaveAttribute('aria-checked', 'false');
    expect(painel.queryByLabelText('Avisar quando Restarem')).toBeNull();

    await u.click(painel.getByRole('button', { name: 'Confirmar Este Preço' }));
    expect(await painel.findByText('Preço Confirmado.')).toBeInTheDocument();
    await waitFor(() => expect(painel.queryByRole('button', { name: 'Confirmar Este Preço' })).toBeNull());
    const confirmado = await insumoDe(repos, 'Espaguete Zeta');
    expect(confirmado).toMatchObject({ precoPorEmbalagem: 6.98, precoDefinido: true });
    expect(confirmado).not.toHaveProperty('precoDeBase');
  });

  it('o aviso do estoque é opcional e diz "quando restarem X": ligar, digitar, ver a frase e salvar; desligar apaga o aviso; nada mexe no preço nem no saldo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const painel = await abrirItem(u, 'Glucose Zeta');
    const estoque = within(painel.getByRole('region', { name: 'Estoque' }));
    expect(estoque.getByText('Normal')).toBeInTheDocument();
    expect(dado(estoque, 'Saldo')).toHaveTextContent('500 g');
    // os controles antigos saíram: nada de "mínimo", nem "ao atingir" ou "ao ficar abaixo"
    expect(estoque.queryByText(/Mínim|Ao Atingir|Ao Ficar Abaixo/)).toBeNull();
    const chave = estoque.getByRole('switch', { name: 'Avisar quando Estiver Acabando' });
    expect(chave).toHaveAttribute('aria-checked', 'false');

    await u.click(chave);
    expect(chave).toHaveAttribute('aria-checked', 'true');
    await u.click(estoque.getByRole('button', { name: 'Salvar Aviso' }));
    expect(await estoque.findByRole('alert')).toHaveTextContent('Informe Quanto Pode Restar, como 2.');
    await u.type(estoque.getByLabelText('Avisar quando Restarem'), '500');
    expect(estoque.getByText('Você Será Avisada quando Restarem 500 g.')).toBeInTheDocument();
    await u.click(estoque.getByRole('button', { name: 'Salvar Aviso' }));
    expect(await estoque.findByText('Aviso Salvo.')).toBeInTheDocument();
    await waitFor(() => expect(estoque.getByText('Baixo')).toBeInTheDocument());
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ estoqueMinimo: 500, alertaQuando: 'atingir', saldo: 500, precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000 });

    await u.click(chave);
    expect(await estoque.findByText('Aviso Desligado.')).toBeInTheDocument();
    await waitFor(() => expect(estoque.getByText('Normal')).toBeInTheDocument());
    expect(await insumoDe(repos, 'Glucose Zeta')).not.toHaveProperty('estoqueMinimo');
  });

  it('Entrada, Perda e Ajuste mudam o saldo e a ficha continua aberta; o histórico aparece ali mesmo, do mais novo ao mais antigo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await abrirItem(u, 'Glucose Zeta');
    const doItem = () => painelDe('Glucose Zeta');
    const saldo = () => dado(doItem(), 'Saldo');
    expect(await doItem().findByText('Nenhuma Movimentação.')).toBeInTheDocument();

    // entrada de 2 kg num insumo guardado em gramas
    await u.click(doItem().getByRole('button', { name: 'Entrada' }));
    let janela = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    expect(janela.getByText('Saldo Atual').nextElementSibling).toHaveTextContent('0 g');
    expect(within(janela.getByLabelText('Unidade')).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.type(janela.getByLabelText('Quantidade'), '2');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('2.000 g'));
    expect(doItem().getByText('Movimentação Lançada.')).toBeInTheDocument();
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

    // o histórico do item, dentro da ficha (a página Movimentações saiu do menu)
    const historico = within(doItem().getByRole('region', { name: 'Histórico' }));
    await waitFor(() => expect(within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem')).toHaveLength(3));
    const linhas = within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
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
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toBe(chaves[1]);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(1);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(500);
    await waitFor(() => expect(dado(painelDe('Glucose Zeta'), 'Saldo')).toHaveTextContent('500 g'));

    // outra janela é outra operação: chave nova
    await u.click(painelDe('Glucose Zeta').getByRole('button', { name: 'Entrada' }));
    const outra = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    await u.type(outra.getByLabelText('Quantidade'), '100');
    await u.click(outra.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chaves[2]).not.toBe(chaves[0]);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(600);
  });
});
