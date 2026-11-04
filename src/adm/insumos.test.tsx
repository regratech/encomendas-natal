import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { ItemDaPlanilha } from '@/dominio/insumos-da-planilha';
import { abrirNoAdm, criarInsumo, lancar, type Usuario } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const lista = () => screen.getByRole('list', { name: 'Insumos' });
const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** O botão da linha deste insumo (o nome vem primeiro; depois, o preço). */
const botaoDe = (nome: string) => within(lista()).getByRole('button', { name: new RegExp(`^${escapar(nome)}\\b`) });
const linhaDe = (nome: string) => botaoDe(nome).closest('li') as HTMLElement;
const nomesNaLista = () => [...lista().querySelectorAll(':scope > li')].map((li) => (li.querySelector('button > span') as HTMLElement).textContent);
const campoDoPreco = (nome: string) => screen.getByRole('textbox', { name: `Preço de compra por unidade: ${nome}` });
const buscar = async (u: Usuario, texto: string) => {
  await u.clear(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }));
  if (texto) await u.type(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }), texto);
};
const grupo = (nome: RegExp) => within(screen.getByRole('navigation', { name: 'Grupos' })).getByRole('button', { name: nome });
const campoDaCategoria = () => screen.getByRole('combobox', { name: 'Categoria' });
const contagem = () => screen.getByLabelText('Contagem');
const janelaDe = (nome: string) => within(screen.getByRole('dialog', { name: nome }));
/** O valor de uma casa da ficha, pelo rótulo. */
const dado = (onde: ReturnType<typeof within>, rotulo: string) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling as HTMLElement;
const saldoDe = (nome: string) => janelaDe(nome).getByRole('region', { name: 'Estoque' }).querySelector('[data-saldo]') as HTMLElement;
/** Busca o insumo e abre a janela dele (clicando na linha). */
async function abrirItem(u: Usuario, nome: string) {
  await screen.findByRole('list', { name: 'Insumos' });
  await buscar(u, nome);
  await u.click(botaoDe(nome));
  return within(await screen.findByRole('dialog', { name: nome }));
}
async function fecharJanela(u: Usuario) {
  await u.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

const item = (extra: Partial<ItemDaPlanilha> & { nome: string }): ItemDaPlanilha => ({ linha: 1, codigo: null, categoria: 'MASSAS', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1, ...extra });
/** As duas linhas do modelo da dona, vindas da planilha: Espaguete (FC 1,02) e Penne (FC 0,54), as duas ainda sem preço. */
async function comOModelo(repos: Repositorios) {
  await repos.insumos.registrarDaPlanilha([
    item({ linha: 1, codigo: 'MPZT001', nome: 'Espaguete Zeta', fc: 1.02 }),
    item({ linha: 2, codigo: 'MPZT002', nome: 'Penne Zeta', fc: 0.54 }),
    item({ linha: 3, codigo: 'MPZT003', nome: 'Licor Zeta', categoria: 'BEBIDAS ALC', subcategoria: 'LICORES', unidade: 'und', embalagem: 'Caixa', fc: null }),
  ]);
}
const insumoDe = async (repos: Repositorios, nome: string) => (await repos.insumos.listar()).find((i) => i.nome === nome)!;
const comPrecosDeBase = (repos: Repositorios, data = '2026-10-10') =>
  repos.insumos.aplicarPrecosDeBase([
    { nome: 'Espaguete Zeta', preco: 6.98, unidade: 'kg', fonte: 'Mercado Zeta', data },
    { nome: 'Penne Zeta', preco: 6, unidade: 'kg', fonte: 'Mercado Zeta', data },
  ]);

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

describe('ADM: insumos (a lista limpa)', () => {
  it('o botão Inventário fica escondido (04/11/2026, a pedido da dona); Importar planilha continua', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    expect(screen.queryByRole('button', { name: 'Inventário' })).toBeNull();
  });

  it('cada linha mostra só a Descrição e o Preço de compra, sem ponto colorido antes do preço; a linha abre uma janela', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'zeta');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta']);
    const espaguete = linhaDe('Espaguete Zeta');
    // pedido da dona de 16/10/2026: o ponto colorido antes do preço saiu (o Preço de Referência fica dito na janela)
    expect(espaguete).toHaveTextContent(/^Espaguete ZetaR\$ 6,98 \/ kg$/);
    expect(espaguete.querySelector('[data-preco-de-referencia]')).toBeNull();
    expect(espaguete.querySelector('[data-preco] .rounded-full')).toBeNull();
    expect(linhaDe('Penne Zeta')).toHaveTextContent(/R\$ 6,00 \/ kg$/);
    expect(linhaDe('Licor Zeta')).toHaveTextContent(/^Licor ZetaSem preço$/);
    for (const nome of ['Espaguete Zeta', 'Licor Zeta', 'Penne Zeta']) {
      const linha = linhaDe(nome);
      expect(within(linha).getAllByRole('button')).toHaveLength(1);
      expect(linha.querySelectorAll('input, select, textarea')).toHaveLength(0);
      expect(linha).not.toHaveTextContent(/MPZT|FC|Rendimento|Custo/);
      expect(botaoDe(nome)).toHaveAttribute('aria-haspopup', 'dialog');
    }
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('clicar no item abre a janela dele com a ficha inteira: Espaguete 6,98 × 1,02 = 7,12 (98%) e Penne 6,00 × 0,54 = 3,24 (185%); Esc fecha', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const espaguete = await abrirItem(u, 'Espaguete Zeta');
    // no alto: o grupo e a categoria, o nome e os selos
    expect(espaguete.getByText('Secos e Mercearia · Massas')).toBeInTheDocument();
    expect(espaguete.getByText('Preço de referência', { selector: 'span:not(.sr-only)' })).toBeInTheDocument();
    // Descrição e Categoria são campos
    expect(espaguete.getByLabelText('Descrição')).toHaveValue('Espaguete Zeta');
    expect(espaguete.getByLabelText('Categoria')).toHaveValue('MASSAS');
    const ficha = espaguete.getByLabelText('Ficha do insumo');
    expect([...ficha.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Código', 'Unidade', 'Preço de compra', 'Fator de correção', 'Rendimento', 'Custo líquido']);
    expect(dado(within(ficha), 'Código')).toHaveTextContent('MPZT001');
    expect(espaguete.getByRole('combobox', { name: 'Unidade: Espaguete Zeta' })).toHaveValue('kg');
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('6,98');
    expect(dado(within(ficha), 'Fator de correção')).toHaveTextContent('1,02');
    expect(dado(within(ficha), 'Rendimento')).toHaveTextContent('98%');
    expect(dado(within(ficha), 'Custo líquido')).toHaveTextContent('R$ 7,12');
    // as três contas são só leitura e vêm sombreadas
    const calculadas = [...ficha.querySelectorAll('[data-calculada]')] as HTMLElement[];
    expect(calculadas.map((c) => c.querySelector('dt')!.textContent)).toEqual(['Fator de correção', 'Rendimento', 'Custo líquido']);
    for (const c of calculadas) {
      expect(c.querySelector('input, select')).toBeNull();
      expect(c.className).toMatch(/bg-muted/);
    }
    // a referência: fonte e data
    expect(espaguete.getByText(/Fonte: Mercado Zeta\. Atualizado em 10\/10\/2026\./)).toHaveTextContent('Preço de referência. Fonte: Mercado Zeta. Atualizado em 10/10/2026.');
    // o Estoque fica na mesma janela
    expect(espaguete.getByRole('region', { name: 'Estoque' })).toBeInTheDocument();
    // no celular, um painel que sobe de baixo; do tablet para cima, a janela no meio
    expect(screen.getByRole('dialog').className).toMatch(/bottom-0/);
    expect(screen.getByRole('dialog').className).toMatch(/sm:top-1\/2/);

    await fecharJanela(u);
    const penne = await abrirItem(u, 'Penne Zeta');
    expect(dado(penne, 'Fator de correção')).toHaveTextContent('0,54');
    expect(dado(penne, 'Rendimento')).toHaveTextContent('185%');
    expect(dado(penne, 'Custo líquido')).toHaveTextContent('R$ 3,24');
    await fecharJanela(u);

    // sem FC na planilha: mostra o fator usado nas contas (1), sem a marca "Sem FC" (pedido da dona de 16/10/2026)
    const licor = await abrirItem(u, 'Licor Zeta');
    expect(licor.queryByText('Sem FC')).toBeNull();
    expect(dado(licor, 'Fator de correção')).toHaveTextContent(/^1,00$/);
    expect(dado(licor, 'Rendimento')).toHaveTextContent(/^100%$/);
    expect(dado(licor, 'Custo líquido')).toHaveTextContent('Sem preço');
    await u.type(campoDoPreco('Licor Zeta'), '10{Enter}');
    await waitFor(() => expect(dado(licor, 'Custo líquido')).toHaveTextContent('R$ 10,00'));
    expect(licor.queryByText('Sem FC')).toBeNull();
    // o aviso do estoque de um item por unidade: "und", com o tipo de embalagem (nunca g ou kg)
    await u.click(licor.getByRole('switch', { name: 'Avisar quando estiver acabando' }));
    expect(licor.getByText('und (Caixa)')).toBeInTheDocument();
    expect(licor.queryByRole('combobox', { name: 'Unidade do aviso' })).toBeNull();
    expect(licor.getByText('Subcategoria: Licores · Tipo de embalagem: Caixa')).toBeInTheDocument();
    expect(within(licor.getByRole('combobox', { name: 'Unidade: Licor Zeta' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg', 'ml', 'L', 'und']);
  });

  it('o cartão do aviso dos preços fica em destaque, com a data da referência; a contagem diz quantos itens há e quantos estão sem preço', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 20, 12));
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos, '2026-10-10');
    const total = (await repos.insumos.listar()).length;
    await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    const aviso = screen.getByRole('note', { name: 'Aviso dos preços' });
    expect(aviso).toHaveTextContent('Os preços são uma base. Ajuste o valor de cada insumo conforme a sua região.');
    expect(aviso).toHaveTextContent('Preço de referência. Atualizado em 10/10/2026.');
    expect(aviso).not.toHaveTextContent('Referência com Mais de 30 Dias.');
    expect(aviso.className).toMatch(/rounded-xl/);
    expect(aviso.querySelector('svg')).not.toBeNull();
    expect(contagem()).toHaveTextContent(`${total} itens, 1 sem preço`);
    // nada obriga a página a rolar para o lado
    for (let el: HTMLElement | null = lista(); el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d|w-max/);
  });

  it('passados 30 dias da referência, o cartão muda de tom e pede para conferir os valores da região', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos, '2026-10-10');
    await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    const antigo = screen.getByRole('note', { name: 'Aviso dos preços' });
    expect(antigo).toHaveTextContent('Atualizado em 10/10/2026.');
    expect(antigo).toHaveTextContent('Referência com mais de 30 dias. Confira os valores da sua região.');
    expect(antigo).toHaveAttribute('data-antiga', 'true');
  });

  it('o OK dentro do cartão do aviso dos preços esconde o aviso, e ele não volta ao abrir a tela de novo na mesma sessão', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u, unmount } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    const aviso = screen.getByRole('note', { name: 'Aviso dos preços' });
    await u.click(within(aviso).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('note', { name: 'Aviso dos preços' })).toBeNull();
    unmount();
    renderizarApp('/adm/insumos', { repositorios: repos });
    await screen.findByRole('list', { name: 'Insumos' });
    expect(screen.queryByRole('note', { name: 'Aviso dos preços' })).toBeNull();
  });

  it('digitar o preço na janela e sair do campo grava: diz "Salvo", o preço passa a ser da dona e a linha mostra o preço novo; Enter também grava', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    let janela = await abrirItem(u, 'Espaguete Zeta');
    expect(campoDoPreco('Espaguete Zeta')).toHaveValue('');

    await u.type(campoDoPreco('Espaguete Zeta'), '6,98');
    await u.tab();
    expect(await janela.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(dado(janela, 'Custo líquido')).toHaveTextContent('R$ 7,12'));
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(salvo).not.toHaveProperty('semPreco');
    await fecharJanela(u);
    expect(botaoDe('Espaguete Zeta')).toHaveTextContent('R$ 6,98 / kg');

    janela = await abrirItem(u, 'Penne Zeta');
    await u.type(campoDoPreco('Penne Zeta'), '6{Enter}');
    await waitFor(() => expect(dado(janela, 'Custo líquido')).toHaveTextContent('R$ 3,24'));
    expect(campoDoPreco('Penne Zeta')).toHaveValue('6,00');
    expect(await insumoDe(repos, 'Penne Zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('Preço de referência vem marcado; ao digitar outro valor, a marca some e o preço é da dona; "Confirmar este preço" também', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await comPrecosDeBase(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Espaguete Zeta');
    expect(janela.getByText('Preço de referência', { selector: '.sr-only' })).toBeInTheDocument();
    // sair do campo sem mexer não grava nem tira a marca
    await u.click(campoDoPreco('Espaguete Zeta'));
    await u.tab();
    expect(await insumoDe(repos, 'Espaguete Zeta')).toMatchObject({ precoDeBase: { fonte: 'Mercado Zeta', data: '2026-10-10' }, precoDefinido: false });

    await u.clear(campoDoPreco('Espaguete Zeta'));
    await u.type(campoDoPreco('Espaguete Zeta'), '7,50');
    await u.tab();
    await waitFor(() => expect(janela.queryByText('Preço de referência', { selector: '.sr-only' })).toBeNull());
    const salvo = await insumoDe(repos, 'Espaguete Zeta');
    expect(salvo).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(salvo).not.toHaveProperty('precoDeBase');
    await fecharJanela(u);
    expect(linhaDe('Espaguete Zeta').querySelector('[data-preco-de-referencia]')).toBeNull();

    const penne = await abrirItem(u, 'Penne Zeta');
    await u.click(penne.getByRole('button', { name: 'Confirmar este preço' }));
    expect(await penne.findByText('Preço confirmado.')).toBeInTheDocument();
    await waitFor(() => expect(penne.queryByRole('button', { name: 'Confirmar este preço' })).toBeNull());
    expect(await insumoDe(repos, 'Penne Zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('preço que não é número avisa e não grava; apagar o campo não apaga o preço; falha ao gravar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Glucose Zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), 'doze');
    await u.tab();
    expect(await janela.findByRole('alert')).toHaveTextContent('Informe um preço válido, como 6,98.');
    expect(campoDoPreco('Glucose Zeta')).toHaveAttribute('aria-invalid', 'true');
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.tab();
    expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00');
    expect((await insumoDe(repos, 'Glucose Zeta')).precoPorEmbalagem).toBe(20);

    repos.insumos.salvar = () => Promise.reject(new Error('sem conexão'));
    await u.clear(campoDoPreco('Glucose Zeta'));
    await u.type(campoDoPreco('Glucose Zeta'), '25');
    await u.tab();
    expect(await janela.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });

  it('a Descrição e a Categoria se editam na janela; nome repetido é recusado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Penne Zeta');
    await u.clear(janela.getByLabelText('Descrição'));
    await u.type(janela.getByLabelText('Descrição'), 'Espaguete Zeta{Enter}');
    expect(await janela.findByRole('alert')).toHaveTextContent('Já existe um insumo com esse nome.');
    await u.clear(janela.getByLabelText('Descrição'));
    await u.type(janela.getByLabelText('Descrição'), 'Penne Rigate Zeta{Enter}');
    await waitFor(async () => expect(await insumoDe(repos, 'Penne Rigate Zeta')).toBeDefined());
    await u.selectOptions(janela.getByLabelText('Categoria'), 'BEBIDAS ALC');
    await waitFor(async () => expect((await insumoDe(repos, 'Penne Rigate Zeta')).categoria).toBe('BEBIDAS ALC'));
  });

  it('trocar a Unidade grava na hora; com movimentações no estoque, só dentro da mesma medida', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const glucose = await criarInsumo(repos, { nome: 'Glucose Zeta' }); // em g
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const licor = await abrirItem(u, 'Licor Zeta');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Licor Zeta' }), 'L');
    expect(await licor.findByText('Salvo')).toBeInTheDocument();
    expect(await insumoDe(repos, 'Licor Zeta')).toMatchObject({ unidade: 'L', semPreco: true });
    await fecharJanela(u);

    await abrirItem(u, 'Glucose Zeta');
    expect(within(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade: Glucose Zeta' }), 'kg');
    await waitFor(() => expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00'));
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, saldo: 0.5 });
  });
});

describe('ADM: insumos (organização da lista)', () => {
  it('a busca põe primeiro o nome igual e os que começam pelo termo; também acha pelo código', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.registrarDaPlanilha([
      item({ linha: 1, nome: 'Biscoito Zeta de Tomate', categoria: 'SECOS' }),
      item({ linha: 2, nome: 'Tomate italiano', categoria: 'HORTIFRUTI' }),
      item({ linha: 3, nome: 'Tomate', categoria: 'HORTIFRUTI', codigo: 'TOM001' }),
    ]);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'tomate');
    const nomes = nomesNaLista();
    expect(nomes[0]).toBe('Tomate');
    expect(nomes.indexOf('Tomate italiano')).toBeLessThan(nomes.indexOf('Biscoito Zeta de Tomate'));
    await buscar(u, 'tom001');
    expect(nomesNaLista()).toEqual(['Tomate']);
    await buscar(u, 'nada com este nome');
    expect(screen.getByText('Nenhum insumo encontrado.')).toBeInTheDocument();
  });

  it('grupos principais com a contagem; categoria exata com busca (as do grupo); subcategoria e os filtros de preço e de estoque', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    await repos.insumos.aplicarPrecosDeBase([{ nome: 'Penne Zeta', preco: 6, unidade: 'kg', fonte: 'Mercado Zeta', data: '2026-10-10' }]);
    const noMinimo = await criarInsumo(repos, { nome: 'Zeta no Mínimo', categoria: 'Massas', estoqueMinimo: 200 });
    await lancar(repos, { alvo: 'insumo', alvoId: noMinimo.id, tipo: 'compra', quantidade: 200 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });

    // a faixa dos grupos: "Todos" e os grupos em uso, com a contagem; o resto vai para "Outros"
    expect(grupo(/^Todos/)).toHaveAttribute('aria-pressed', 'true');
    expect(grupo(/^Secos e mercearia/)).toHaveTextContent('Secos e mercearia3');
    expect(grupo(/^Bebidas/)).toHaveTextContent('Bebidas1');
    expect(grupo(/^Outros/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Congelados/ })).toBeNull();
    await u.click(grupo(/^Secos e mercearia/));
    expect(grupo(/^Secos e mercearia/)).toHaveAttribute('aria-pressed', 'true');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Penne Zeta', 'Zeta no Mínimo']);
    // a categoria exata: as sugestões são as do grupo escolhido
    expect(campoDaCategoria()).toHaveAttribute('placeholder', 'Categorias de secos e mercearia');
    const sugestoes = document.getElementById(campoDaCategoria().getAttribute('list')!)!;
    expect([...sugestoes.querySelectorAll('option')].map((o) => o.getAttribute('value'))).toEqual(['Massas']);
    await u.type(campoDaCategoria(), 'massas');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta', 'Penne Zeta', 'Zeta no Mínimo']);

    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Sem preço');
    expect(nomesNaLista()).toEqual(['Espaguete Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço de referência');
    expect(nomesNaLista()).toEqual(['Penne Zeta']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Preço ajustado');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Preço' }), 'Todos os preços');

    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do estoque' }), 'Estoque baixo');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação do estoque' }), 'Todo o estoque');

    // a categoria com subcategorias mostra o seletor delas; trocar de grupo limpa a categoria
    await u.click(grupo(/^Bebidas/));
    expect(campoDaCategoria()).toHaveValue('');
    await u.type(campoDaCategoria(), 'Bebidas Alc');
    expect(within(screen.getByRole('combobox', { name: 'Subcategoria' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todas as subcategorias', 'Licores (1)']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Subcategoria' }), 'Licores (1)');
    expect(nomesNaLista()).toEqual(['Licor Zeta']);
    await u.click(screen.getByRole('button', { name: 'Limpar categoria' }));
    await u.click(grupo(/^Todos/));
    expect(nomesNaLista().length).toBeGreaterThan(4);
  });

  it('com muitos itens a tela desenha só uma página (50 linhas) e anda com Anterior e Próxima', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.registrarDaPlanilha(Array.from({ length: 400 }, (_, n) => item({ linha: n + 1, codigo: `MPZT${n}`, nome: `Zeta Item ${String(n + 1).padStart(3, '0')}` })));
    const total = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    expect(nomesNaLista()).toHaveLength(50);
    expect(contagem()).toHaveTextContent(`${total} itens, 400 sem preço`);
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await u.click(grupo(/^Secos e mercearia/));
    expect(nomesNaLista()[0]).toBe('Zeta Item 001');
    await u.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(nomesNaLista()[0]).toBe('Zeta Item 051');
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText('Página 2 de 8')).toBeInTheDocument();
    await buscar(u, 'item 399');
    expect(nomesNaLista()).toEqual(['Zeta Item 399']);
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).toBeNull();
  });

  it('erro ao carregar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.insumos.listar = () => Promise.reject(new Error('sem conexão'));
    await abrirNoAdm('/adm/insumos', repos);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os insumos.');
  });
});

describe('ADM: insumos (Novo insumo)', () => {
  it('pede só Descrição, Unidade, Preço de compra, Categoria (das que existem) e Fator de correção; sem preço, o item nasce "Sem preço"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await comOModelo(repos);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo insumo' }));
    for (const antigo of [/Embalagem/, /Peso/, /Mínima/, /Subcategoria/, /Saldo/]) expect(janela.queryByLabelText(antigo)).toBeNull();
    await u.type(janela.getByLabelText('Descrição'), 'Fusilli Zeta');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    expect(within(janela.getByLabelText('Categoria (opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem categoria', 'Bebidas alc', 'Massas', 'Itens das receitas']);
    await u.selectOptions(janela.getByLabelText('Categoria (opcional)'), 'Massas');
    await u.type(janela.getByLabelText('Fator de correção (opcional)'), '1,02');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Insumo salvo.');
    const ficha = await abrirItem(u, 'Fusilli Zeta');
    expect(dado(ficha, 'Código')).toHaveTextContent('Sem código');
    expect(dado(ficha, 'Fator de correção')).toHaveTextContent('1,02');
    expect(dado(ficha, 'Custo líquido')).toHaveTextContent('Sem preço');
    expect(await insumoDe(repos, 'Fusilli Zeta')).toMatchObject({ categoria: 'MASSAS', unidade: 'kg', fc: 1.02, semPreco: true, precoDefinido: false, quantidadeNaEmbalagem: 1, saldo: 0 });
  });

  it('com preço, ele já é da dona; mostra as mensagens das regras e não grava (obrigatórios, preço negativo, FC zero e nome repetido)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo insumo' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    const erros = within(await janela.findByRole('alert'));
    expect(erros.getByText('Informe o nome.')).toBeInTheDocument();
    expect(erros.getByText('Informe a unidade (g, kg, ml, L ou und).')).toBeInTheDocument();

    await u.type(janela.getByLabelText('Descrição'), 'manteiga SEM sal');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'g');
    await u.type(janela.getByLabelText('Preço de compra por unidade (R$) (opcional)'), '-5');
    await u.type(janela.getByLabelText('Fator de correção (opcional)'), '0');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('O preço de compra não pode ser negativo.')).toBeInTheDocument();
    expect(janela.getByText('O fator de correção precisa ser maior que zero.')).toBeInTheDocument();
    expect(janela.getByText('Já existe um insumo com esse nome.')).toBeInTheDocument();
    expect(await repos.insumos.listar()).toHaveLength(antes);

    await u.clear(janela.getByLabelText('Descrição'));
    await u.type(janela.getByLabelText('Descrição'), 'Glucose Zeta');
    await u.clear(janela.getByLabelText('Preço de compra por unidade (R$) (opcional)'));
    await u.type(janela.getByLabelText('Preço de compra por unidade (R$) (opcional)'), '0,02');
    await u.clear(janela.getByLabelText('Fator de correção (opcional)'));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Insumo salvo.');
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ unidade: 'g', precoPorEmbalagem: 0.02, precoDefinido: true, categoria: '' });
  });
});

describe('ADM: insumos (janela: estoque)', () => {
  it('o aviso do estoque é opcional e aceita uma unidade da mesma medida: 0,5 kg num insumo em g fica 500 g; desligar apaga', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    const estoque = within(janela.getByRole('region', { name: 'Estoque' }));
    expect(saldoDe('Glucose Zeta')).toHaveTextContent('500 g');
    const chave = estoque.getByRole('switch', { name: 'Avisar quando estiver acabando' });
    expect(chave).toHaveAttribute('aria-checked', 'false');

    await u.click(chave);
    await u.click(estoque.getByRole('button', { name: 'Salvar aviso' }));
    expect(await estoque.findByRole('alert')).toHaveTextContent('Informe quanto pode restar, como 2.');
    expect(within(estoque.getByRole('combobox', { name: 'Unidade do aviso' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.selectOptions(estoque.getByRole('combobox', { name: 'Unidade do aviso' }), 'kg');
    await u.type(estoque.getByLabelText('Avisar quando restarem'), '0,5');
    expect(estoque.getByText('Você será avisada quando restarem 0,5 kg.')).toBeInTheDocument();
    await u.click(estoque.getByRole('button', { name: 'Salvar aviso' }));
    expect(await estoque.findByText('Aviso salvo.')).toBeInTheDocument();
    await waitFor(() => expect(estoque.getByText('Baixo')).toBeInTheDocument());
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ estoqueMinimo: 500, unidadeDoAviso: 'kg', alertaQuando: 'atingir', saldo: 500, precoPorEmbalagem: 20 });

    await u.click(chave);
    expect(await estoque.findByText('Aviso desligado.')).toBeInTheDocument();
    const desligado = await insumoDe(repos, 'Glucose Zeta');
    expect(desligado).not.toHaveProperty('estoqueMinimo');
    expect(desligado).not.toHaveProperty('unidadeDoAviso');
  });

  it('Entrada e Perda (sem Ajuste): botões diferentes, cada um diz o que faz, o painel mostra o saldo novo antes de confirmar; a Perda pede motivo e responsável', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    // o Ajuste saiu da janela do insumo (16/10/2026), mas o ajuste lançado antes continua legível no histórico
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'ajuste', quantidade: 0, saldoContado: 0.5, unidade: 'kg', responsavel: 'Bia', motivo: 'Contagem do estoque' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    const botoes = within(janela.getByRole('group', { name: 'Lançar no estoque' })).getAllByRole('button');
    expect(botoes.map((b) => b.textContent)).toEqual(['EntradaSoma ao saldo', 'PerdaTira do saldo']);
    expect(janela.queryByRole('button', { name: /^Ajuste/ })).toBeNull();
    for (const b of botoes) expect(b.querySelector('svg')).not.toBeNull();

    // entrada (recebimento ou compra) de 2 kg num insumo guardado em gramas
    await u.click(botoes[0]);
    let painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    expect(painel.getByText(/Recebimento ou compra/)).toBeInTheDocument();
    expect(within(painel.getByLabelText('Unidade')).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.type(painel.getByLabelText('Quantidade recebida'), '2');
    await u.selectOptions(painel.getByLabelText('Unidade'), 'kg');
    const previa = painel.getByRole('group', { name: 'O que vai mudar' });
    expect(previa).toHaveTextContent('Saldo atual500 gNovo saldo2.500 g+2.000 g');
    await u.click(painel.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('2.500 g'));
    expect(janela.getByText('Movimentação lançada.')).toBeInTheDocument();

    // perda: maior que o saldo já avisa na prévia (e diz quanto há); sem motivo e sem responsável é recusada
    await u.click(janela.getByRole('button', { name: /^Perda/ }));
    painel = within(janela.getByRole('region', { name: 'Perda: Glucose Zeta' }));
    expect(painel.getByText(/Descarte, vencimento, deterioração ou outro motivo/)).toBeInTheDocument();
    await u.type(painel.getByLabelText('Quantidade perdida'), '5000');
    expect(painel.getByRole('group', { name: 'O que vai mudar' })).toHaveTextContent('A perda é maior que o saldo em estoque (2500 g).');
    await u.clear(painel.getByLabelText('Quantidade perdida'));
    await u.type(painel.getByLabelText('Quantidade perdida'), '200');
    expect(painel.getByRole('group', { name: 'O que vai mudar' })).toHaveTextContent('Novo saldo2.300 g−200 g');
    await u.click(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await painel.findByRole('alert')).toHaveTextContent('Informe o nome de quem está fazendo o ajuste ou a perda.');
    await u.type(painel.getByLabelText('Responsável'), 'Bia');
    await u.click(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await painel.findByRole('alert')).toHaveTextContent('Informe o motivo da perda.');
    expect(within(painel.getByLabelText('Motivo da perda')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha', 'Descarte', 'Vencimento', 'Deterioração', 'Outro motivo']);
    await u.selectOptions(painel.getByLabelText('Motivo da perda'), 'Deterioração');
    await u.type(painel.getByLabelText('Detalhe do motivo (opcional)'), 'mofo');
    await u.type(painel.getByLabelText('Observação (opcional)'), 'Caiu no chão');
    await u.click(painel.getByRole('button', { name: 'Confirmar perda' }));
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('2.300 g'));

    // o histórico do item, na mesma janela: data, quantidade com sinal, unidade, motivo e responsável
    const historico = within(janela.getByRole('region', { name: 'Histórico' }));
    await waitFor(() => expect(within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem')).toHaveLength(3));
    const linhas = within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas[0]).toHaveTextContent('Perda');
    expect(linhas[0]).toHaveTextContent('Motivo: Deterioração: mofo');
    expect(linhas[0]).toHaveTextContent('Observação: Caiu no chão');
    expect(linhas[1]).toHaveTextContent('Entrada (compra)');
    expect(linhas[1]).toHaveTextContent('+2 kg');
    expect(linhas[2]).toHaveTextContent('Ajuste');
    expect(linhas[2]).toHaveTextContent('+0,5 kg');
    expect(linhas[2]).toHaveTextContent('Motivo: Contagem do estoque');
    expect(linhas[2]).toHaveTextContent('Responsável: Bia');
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(2300);
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('clicar duas vezes em Confirmar lança uma vez só; a resposta perdida, tentada de novo no mesmo painel, usa a mesma chave', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const real = repos.estoque.lancar;
    const chaves: string[] = [];
    let perder = false;
    repos.estoque.lancar = async (nova) => {
      chaves.push(nova.chaveDaOperacao);
      await new Promise((r) => setTimeout(r, 30));
      const feita = await real(nova);
      if (perder) {
        perder = false;
        throw new Error('sem conexão');
      }
      return feita;
    };
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    await u.click(janela.getByRole('button', { name: /^Entrada/ }));
    let painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    await u.type(painel.getByLabelText('Quantidade recebida'), '500');
    await u.dblClick(painel.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(janela.queryByRole('region', { name: 'Entrada: Glucose Zeta' })).toBeNull());
    expect(new Set(chaves).size).toBe(1);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(1);

    perder = true;
    await u.click(janela.getByRole('button', { name: /^Entrada/ }));
    painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    await u.type(painel.getByLabelText('Quantidade recebida'), '100');
    await u.click(painel.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await painel.findByRole('alert')).toHaveTextContent('Não foi possível lançar a movimentação.');
    await u.click(painel.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(janela.queryByRole('region', { name: 'Entrada: Glucose Zeta' })).toBeNull());
    expect(chaves.at(-1)).toBe(chaves.at(-2));
    expect(chaves.at(-1)).not.toBe(chaves[0]);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(2);
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('600 g'));
  });
});

describe('ADM: insumos (Excluir e Desativar)', () => {
  it('sem ligação nenhuma: "Excluir" confere e exclui de vez', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    expect(exclusao.getByText('Excluir este insumo de vez?')).toBeInTheDocument();
    await u.click(exclusao.getByRole('button', { name: 'Excluir de vez' }));
    expect(await screen.findByText('Insumo excluído.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await insumoDe(repos, 'Glucose Zeta')).toBeUndefined();
  });

  it('com histórico: recusa e oferece "Desativar"; o desativado some da lista até "Mostrar Inativos" e pode ser reativado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    const janela = await abrirItem(u, 'Glucose Zeta');
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    expect(exclusao.getByText('Este insumo não pode ser excluído.')).toBeInTheDocument();
    expect(exclusao.getByRole('list', { name: 'Ligações do insumo' })).toHaveTextContent('Tem histórico de movimentações.');
    expect(exclusao.queryByRole('button', { name: 'Excluir de vez' })).toBeNull();
    await u.click(exclusao.getByRole('button', { name: 'Desativar' }));
    expect(await janela.findByText('Insumo desativado.')).toBeInTheDocument();
    expect(await insumoDe(repos, 'Glucose Zeta')).toMatchObject({ ativo: false, saldo: 500 });
    await fecharJanela(u);

    await buscar(u, 'glucose zeta');
    expect(screen.getByText('Nenhum insumo encontrado.')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Mostrar inativos (1)' }));
    expect(linhaDe('Glucose Zeta')).toHaveTextContent('Inativo');
    await u.click(botaoDe('Glucose Zeta'));
    const deNovo = within(await screen.findByRole('dialog', { name: 'Glucose Zeta' }));
    await u.click(deNovo.getByRole('button', { name: 'Reativar' }));
    expect(await deNovo.findByText('Insumo reativado.')).toBeInTheDocument();
    expect(await insumoDe(repos, 'Glucose Zeta')).not.toHaveProperty('ativo');
  });
});
