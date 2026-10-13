import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, cartaoDe, criarInsumo, lancar, type Usuario } from '../../testes/estoque';

const lista = () => within(screen.getByRole('list', { name: 'Insumos' }));
const nomesNaLista = () => lista().getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent);
const buscar = async (u: Usuario, texto: string) => {
  await u.clear(screen.getByRole('searchbox', { name: 'Buscar Insumo' }));
  await u.type(screen.getByRole('searchbox', { name: 'Buscar Insumo' }), texto);
};

describe('ADM: Insumos (cadastro)', () => {
  it('cadastrar um insumo com todos os campos: aparece na lista com unidade, preço, custo por kg, saldo zero e o selo Zerado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo Insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Insumo' }));
    await u.type(janela.getByLabelText('Nome Do Item'), 'Glucose Zeta');
    await u.type(janela.getByLabelText('Categoria'), 'Confeitaria');
    await u.type(janela.getByLabelText('Subcategoria'), 'Açúcares');
    await u.type(janela.getByLabelText('Peso Por Embalagem Em Gramas'), '1000');
    await u.type(janela.getByLabelText('Preço Por Embalagem'), '20,00');
    await u.selectOptions(janela.getByLabelText('Unidade De Medida'), 'g');
    await u.type(janela.getByLabelText('Quantidade Contida Na Embalagem'), '1000');
    await u.type(janela.getByLabelText('Quantidade Mínima Para Alerta'), '200');
    await u.selectOptions(janela.getByLabelText('Alertar'), 'Ao Ficar Abaixo');
    // o saldo não é um campo do cadastro
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Insumo Salvo.');
    expect(screen.queryByRole('dialog')).toBeNull();
    await buscar(u, 'glucose');
    const cartao = within(cartaoDe('Glucose Zeta'));
    expect(cartao.getByText('Confeitaria · Açúcares')).toBeInTheDocument();
    expect(cartao.getByText('Zerado')).toBeInTheDocument();
    expect(cartao.getByText('Unidade').nextElementSibling).toHaveTextContent('g');
    expect(cartao.getByText('Preço Por Embalagem').nextElementSibling).toHaveTextContent('R$ 20,00 / 1.000 g');
    expect(cartao.getByText('Custo').nextElementSibling).toHaveTextContent('R$ 20,00 / kg');
    expect(cartao.getByText('Saldo').nextElementSibling).toHaveTextContent('0 g');

    const salvo = (await repos.insumos.listar()).find((i) => i.nome === 'Glucose Zeta');
    expect(salvo).toMatchObject({
      categoria: 'Confeitaria',
      subcategoria: 'Açúcares',
      unidade: 'g',
      pesoPorEmbalagemG: 1000,
      precoPorEmbalagem: 20,
      quantidadeNaEmbalagem: 1000,
      estoqueMinimo: 200,
      alertaQuando: 'abaixo',
      saldo: 0,
    });
  });

  it('mostra as mensagens das regras e não grava: obrigatórios, preço negativo e nome repetido', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.insumos.listar()).length;
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await u.click(await screen.findByRole('button', { name: 'Novo Insumo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Insumo' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    const erros = within(await janela.findByRole('alert'));
    for (const mensagem of [
      'Informe O Nome.',
      'Informe A Categoria.',
      'Informe A Unidade (g, kg, ml, L Ou und).',
      'Informe O Preço Por Embalagem.',
      'Informe A Quantidade Na Embalagem.',
    ]) {
      expect(erros.getByText(mensagem)).toBeInTheDocument();
    }

    await u.type(janela.getByLabelText('Nome Do Item'), 'manteiga SEM sal');
    await u.type(janela.getByLabelText('Categoria'), 'Laticínios');
    await u.selectOptions(janela.getByLabelText('Unidade De Medida'), 'kg');
    await u.type(janela.getByLabelText('Preço Por Embalagem'), '-5');
    await u.type(janela.getByLabelText('Quantidade Contida Na Embalagem'), '0');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('O Preço Por Embalagem Não Pode Ser Negativo.')).toBeInTheDocument();
    expect(janela.getByText('A Quantidade Na Embalagem Precisa Ser Maior Que Zero.')).toBeInTheDocument();
    expect(janela.getByText('Já Existe Um Insumo Com Esse Nome.')).toBeInTheDocument();
    expect(janela.queryByText('Informe O Nome.')).toBeNull();
    expect(await repos.insumos.listar()).toHaveLength(antes);
  });

  it('editar muda o preço e o custo; o saldo aparece só para leitura e não muda ao salvar', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 500 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    await u.click(screen.getByRole('button', { name: 'Editar: Glucose Zeta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar Insumo' }));
    expect(janela.getByLabelText('Nome Do Item')).toHaveValue('Glucose Zeta');
    expect(janela.getByLabelText('Unidade De Medida')).toHaveValue('g');
    expect(janela.getByText('Saldo Em Estoque').nextElementSibling).toHaveTextContent('500 g');
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    await u.clear(janela.getByLabelText('Preço Por Embalagem'));
    await u.type(janela.getByLabelText('Preço Por Embalagem'), '30,5');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(within(cartaoDe('Glucose Zeta')).getByText('Custo').nextElementSibling).toHaveTextContent('R$ 30,50 / kg'));
    expect(within(cartaoDe('Glucose Zeta')).getByText('Saldo').nextElementSibling).toHaveTextContent('500 g');
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)).toMatchObject({ precoPorEmbalagem: 30.5, saldo: 500 });
  });

  it('selos Normal, Baixo e Zerado conforme o mínimo e o alerta; busca e filtros por categoria e situação', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const noMinimo = await criarInsumo(repos, { nome: 'Zeta No Mínimo', estoqueMinimo: 200, alertaQuando: 'atingir' });
    const sóAbaixo = await criarInsumo(repos, { nome: 'Zeta Só Abaixo', estoqueMinimo: 200, alertaQuando: 'abaixo' });
    await criarInsumo(repos, { nome: 'Zeta Sem Saldo', categoria: 'Outra Zeta' });
    for (const i of [noMinimo, sóAbaixo]) await lancar(repos, { alvo: 'insumo', alvoId: i.id, tipo: 'compra', quantidade: 200 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });

    await buscar(u, 'zeta');
    expect(nomesNaLista()).toEqual(['Zeta No Mínimo', 'Zeta Sem Saldo', 'Zeta Só Abaixo']);
    expect(within(cartaoDe('Zeta No Mínimo')).getByText('Baixo')).toBeInTheDocument();
    expect(within(cartaoDe('Zeta Só Abaixo')).getByText('Normal')).toBeInTheDocument();
    expect(within(cartaoDe('Zeta Sem Saldo')).getByText('Zerado')).toBeInTheDocument();

    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação Do Estoque' }), 'Baixo');
    expect(nomesNaLista()).toEqual(['Zeta No Mínimo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação Do Estoque' }), 'Normal');
    expect(nomesNaLista()).toEqual(['Zeta Só Abaixo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação Do Estoque' }), 'Todas As Situações');

    await u.clear(screen.getByRole('searchbox', { name: 'Buscar Insumo' }));
    await u.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'Zeta');
    expect(nomesNaLista()).toEqual(['Zeta No Mínimo', 'Zeta Só Abaixo']);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'Outra Zeta');
    expect(nomesNaLista()).toEqual(['Zeta Sem Saldo']);
    // os insumos que nasceram das receitas ainda não têm categoria
    await u.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'Sem Categoria');
    expect(nomesNaLista()).not.toContain('Zeta Sem Saldo');
    expect(nomesNaLista().length).toBeGreaterThan(0);

    await buscar(u, 'nada com este nome');
    expect(screen.getByText('Nenhum Insumo Encontrado.')).toBeInTheDocument();
  });

  it('erro ao carregar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.insumos.listar = () => Promise.reject(new Error('sem conexão'));
    await abrirNoAdm('/adm/insumos', repos);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Carregar Os Insumos.');
  });
});

describe('ADM: Insumos (saldo por movimentações)', () => {
  it('Entrada, Perda e Ajuste mudam o saldo; o histórico do item mostra tudo, do mais novo ao mais antigo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const insumo = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    const saldo = () => within(cartaoDe('Glucose Zeta')).getByText('Saldo').nextElementSibling;

    // entrada de 2 kg num insumo guardado em gramas
    await u.click(screen.getByRole('button', { name: 'Entrada: Glucose Zeta' }));
    let janela = within(await screen.findByRole('dialog', { name: 'Entrada: Glucose Zeta' }));
    expect(janela.getByText('Saldo Atual').nextElementSibling).toHaveTextContent('0 g');
    expect(within(janela.getByLabelText('Unidade')).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg']);
    await u.type(janela.getByLabelText('Quantidade'), '2');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('2.000 g'));
    expect(screen.getByRole('status')).toHaveTextContent('Movimentação Lançada.');
    expect(within(cartaoDe('Glucose Zeta')).getByText('Normal')).toBeInTheDocument();

    // perda: sem responsável é recusada; maior que o saldo também
    await u.click(screen.getByRole('button', { name: 'Perda: Glucose Zeta' }));
    janela = within(await screen.findByRole('dialog', { name: 'Perda: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Quantidade'), '200');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Informe O Nome De Quem Está Fazendo O Ajuste Ou A Perda.');
    await u.type(janela.getByLabelText('Responsável'), 'Bia');
    await u.clear(janela.getByLabelText('Quantidade'));
    await u.type(janela.getByLabelText('Quantidade'), '5000');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(janela.getByRole('alert')).toHaveTextContent('Saldo Insuficiente: A Saída É Maior Que O Saldo Em Estoque.'));
    await u.clear(janela.getByLabelText('Quantidade'));
    await u.type(janela.getByLabelText('Quantidade'), '200');
    await u.type(janela.getByLabelText('Observação (Opcional)'), 'Caiu no chão');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('1.800 g'));

    // ajuste: informa o saldo contado e o sistema lança a diferença
    await u.click(screen.getByRole('button', { name: 'Ajuste: Glucose Zeta' }));
    janela = within(await screen.findByRole('dialog', { name: 'Ajuste: Glucose Zeta' }));
    await u.type(janela.getByLabelText('Saldo Contado'), '1800');
    await u.type(janela.getByLabelText('Responsável'), 'Bia');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('O Saldo Contado É Igual Ao Saldo Atual.');
    await u.clear(janela.getByLabelText('Saldo Contado'));
    await u.type(janela.getByLabelText('Saldo Contado'), '1500');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(saldo()).toHaveTextContent('1.500 g'));

    // histórico do item
    await u.click(screen.getByRole('button', { name: 'Histórico: Glucose Zeta' }));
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
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    await u.click(screen.getByRole('button', { name: 'Histórico: Glucose Zeta' }));
    expect(await within(await screen.findByRole('dialog')).findByText('Nenhuma Movimentação.')).toBeInTheDocument();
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
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    await u.click(screen.getByRole('button', { name: 'Entrada: Glucose Zeta' }));
    const janela = within(await screen.findByRole('dialog'));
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
    await screen.findByRole('list', { name: 'Insumos' });
    await buscar(u, 'glucose zeta');
    await u.click(screen.getByRole('button', { name: 'Entrada: Glucose Zeta' }));
    const janela = within(await screen.findByRole('dialog'));
    await u.type(janela.getByLabelText('Quantidade'), '500');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Não Foi Possível Lançar A Movimentação.');
    await u.click(janela.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toBe(chaves[1]);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: insumo.id })).toHaveLength(1);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(500);
    await waitFor(() => expect(within(cartaoDe('Glucose Zeta')).getByText('Saldo').nextElementSibling).toHaveTextContent('500 g'));

    // outra janela é outra operação: chave nova
    await u.click(screen.getByRole('button', { name: 'Entrada: Glucose Zeta' }));
    const outra = within(await screen.findByRole('dialog'));
    await u.type(outra.getByLabelText('Quantidade'), '100');
    await u.click(outra.getByRole('button', { name: 'Lançar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chaves[2]).not.toBe(chaves[0]);
    expect((await repos.insumos.listar()).find((i) => i.id === insumo.id)?.saldo).toBe(600);
  });
});
