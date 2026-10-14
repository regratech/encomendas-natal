import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, cartaoDe, criarInsumo, lancar } from '../../testes/estoque';

describe('ADM: Preparos Prontos', () => {
  it('sem preparos, avisa; cadastrar mostra na lista com unidade, custo registrado, armazenamento, validade e saldo zero', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    expect(await screen.findByRole('heading', { name: 'Preparos Prontos', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Nenhum Preparo Pronto Cadastrado.')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Novo Preparo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Preparo' }));
    // as regras do domínio aparecem na tela
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe o Nome.')).toBeInTheDocument();
    expect(janela.getByText('Informe a Unidade (g, kg, ml, L ou und).')).toBeInTheDocument();

    await u.type(janela.getByLabelText('Nome'), 'Creme Zeta');
    await u.selectOptions(janela.getByLabelText('Unidade de Controle'), 'kg');
    expect(janela.getByLabelText('Receita de Origem (Opcional)')).toHaveValue('');
    await u.type(janela.getByLabelText('Custo Registrado (R$)'), '12,5');
    await u.type(janela.getByLabelText('Armazenamento (Opcional)'), 'Geladeira');
    await u.type(janela.getByLabelText('Validade (Opcional)'), '3 dias');
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Preparo Salvo.');
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText('Unidade de Controle').nextElementSibling).toHaveTextContent('kg');
    expect(cartao.getByText('Custo Registrado').nextElementSibling).toHaveTextContent('R$ 12,50 / kg');
    expect(cartao.getByText('Receita de Origem').nextElementSibling).toHaveTextContent('Sem Receita');
    expect(cartao.getByText('Armazenamento').nextElementSibling).toHaveTextContent('Geladeira');
    expect(cartao.getByText('Validade').nextElementSibling).toHaveTextContent('3 dias');
    expect(cartao.getByText('Saldo').nextElementSibling).toHaveTextContent('0 kg');
    expect(await repos.preparos.listar()).toMatchObject([{ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias', saldo: 0 }]);
  });

  it('o saldo muda por Produção, Consumo, Perda e Ajuste, com histórico; saída maior que o saldo é recusada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    const saldo = () => within(cartaoDe('Creme Zeta')).getByText('Saldo').nextElementSibling;
    const lancarNaTela = async (acao: string, campos: Record<string, string>) => {
      await u.click(screen.getByRole('button', { name: `${acao}: Creme Zeta` }));
      const janela = within(await screen.findByRole('dialog', { name: `${acao}: Creme Zeta` }));
      for (const [rotulo, valor] of Object.entries(campos)) await u.type(janela.getByLabelText(rotulo), valor);
      await u.click(janela.getByRole('button', { name: 'Lançar' }));
      return janela;
    };

    await lancarNaTela('Produção', { Quantidade: '4' });
    await waitFor(() => expect(saldo()).toHaveTextContent('4 kg'));
    await lancarNaTela('Consumo', { Quantidade: '1,5' });
    await waitFor(() => expect(saldo()).toHaveTextContent('2,5 kg'));

    const recusada = await lancarNaTela('Consumo', { Quantidade: '10' });
    expect(await recusada.findByRole('alert')).toHaveTextContent('Saldo Insuficiente: A Saída É Maior que o Saldo em Estoque.');
    await u.click(recusada.getByRole('button', { name: 'Cancelar' }));

    await lancarNaTela('Perda', { Quantidade: '0,5', Responsável: 'Bia' });
    await waitFor(() => expect(saldo()).toHaveTextContent('2 kg'));
    await lancarNaTela('Ajuste', { 'Saldo Contado': '2,2', Responsável: 'Bia' });
    await waitFor(() => expect(saldo()).toHaveTextContent('2,2 kg'));

    await u.click(screen.getByRole('button', { name: 'Histórico: Creme Zeta' }));
    const historico = within(await screen.findByRole('dialog', { name: 'Histórico: Creme Zeta' }));
    const linhas = within(await historico.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas.map((l) => l.querySelector('p')?.textContent)).toEqual(['Ajuste', 'Perda', 'Consumo', 'Produção']);
    expect(linhas[0]).toHaveTextContent('+0,2 kg');
    expect(linhas[3]).toHaveTextContent('+4 kg');
    expect(linhas[3]).toHaveTextContent('Saldo Depois: 4 kg');

    expect(await repos.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).toHaveLength(4);
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('editar: escolher a receita de origem liga o preparo a ela e a lista mostra a receita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    const receita = (await repos.receitas.listar()).find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    await u.click(screen.getByRole('button', { name: 'Editar: Creme Zeta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar Preparo' }));
    expect(janela.getByLabelText('Nome')).toHaveValue('Creme Zeta');
    expect(janela.getByLabelText('Custo Registrado (R$)')).toHaveValue('12,5');
    expect(janela.getByText('Saldo em Estoque').nextElementSibling).toHaveTextContent('0 kg');
    expect(janela.queryByLabelText('Preparo da Receita')).toBeNull();
    await u.selectOptions(janela.getByLabelText('Receita de Origem (Opcional)'), receita.titulo);
    // receita da planilha com mais de um preparo: escolhe-se qual
    expect(receita.blocos.length).toBeGreaterThan(1);
    await u.selectOptions(janela.getByLabelText('Preparo da Receita'), receita.blocos[1].nome);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(within(cartaoDe('Creme Zeta')).getByText('Receita de Origem').nextElementSibling).toHaveTextContent(receita.titulo));
    const [salvo] = await repos.preparos.listar();
    expect(salvo).toMatchObject({ receitaId: receita.id, blocoDaReceita: 1 });
    expect(within(cartaoDe('Creme Zeta')).getByText(salvo.custoCalculado ? 'Custo Calculado' : 'Custo Registrado')).toBeInTheDocument();
  });
});

describe('ADM: Movimentações', () => {
  it('sem movimentações, avisa', async () => {
    await abrirNoAdm('/adm/movimentacoes');
    expect(await screen.findByRole('heading', { name: 'Movimentações', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Nenhuma Movimentação.')).toBeInTheDocument();
  });

  it('histórico completo, a mais nova primeiro, com data, item, tipo, quantidade com sinal, origem, responsável e saldo depois; filtros', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const glucose = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    const creme = await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'compra', quantidade: 2, unidade: 'kg', responsavel: 'Ana' });
    await lancar(repos, { alvo: 'preparo', alvoId: creme.id, tipo: 'producao', quantidade: 4 });
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'perda', quantidade: 500, responsavel: 'Bia', observacao: 'Vencido' });
    const { u } = await abrirNoAdm('/adm/movimentacoes', repos);
    const linhas = () => within(screen.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');

    await screen.findByRole('list', { name: 'Movimentações' });
    expect(linhas()).toHaveLength(3);
    const [perda, producao, entrada] = linhas();
    expect(perda).toHaveTextContent('Glucose Zeta');
    expect(perda).toHaveTextContent('Perda');
    expect(perda).toHaveTextContent('−500 g');
    expect(perda).toHaveTextContent('Origem: Manual');
    expect(perda).toHaveTextContent('Responsável: Bia');
    expect(perda).toHaveTextContent('Saldo Depois: 1.500 g');
    expect(perda).toHaveTextContent(/\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}/);
    expect(producao).toHaveTextContent('Creme Zeta');
    expect(producao).toHaveTextContent('Produção');
    expect(producao).toHaveTextContent('+4 kg');
    expect(entrada).toHaveTextContent('Entrada (Compra)');
    expect(entrada).toHaveTextContent('+2 kg');
    expect(entrada).toHaveTextContent('Saldo Depois: 2.000 g');

    await u.selectOptions(screen.getByRole('combobox', { name: 'Insumo ou Preparo' }), 'Preparos Prontos');
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toHaveTextContent('Creme Zeta');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Insumo ou Preparo' }), 'Insumos');
    expect(linhas()).toHaveLength(2);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Perda');
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toHaveTextContent('−500 g');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Produção');
    expect(screen.getByText('Nenhuma Movimentação Encontrada.')).toBeInTheDocument();

    await u.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Todos os Tipos');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Insumo ou Preparo' }), 'Insumos e Preparos');
    await u.type(screen.getByRole('searchbox', { name: 'Buscar Movimentação' }), 'ana');
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toHaveTextContent('Responsável: Ana');
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar Movimentação' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar Movimentação' }), 'creme');
    expect(linhas()).toHaveLength(1);
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar Movimentação' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar Movimentação' }), 'vencido');
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toHaveTextContent('Observação: Vencido');
  });

  it('erro ao carregar avisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.estoque.movimentacoes = () => Promise.reject(new Error('sem conexão'));
    await abrirNoAdm('/adm/movimentacoes', repos);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Carregar as Movimentações.');
  });
});
