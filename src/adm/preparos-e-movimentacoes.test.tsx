import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, cartaoDe, criarInsumo, lancar } from '../../testes/estoque';

describe('ADM: Preparos Prontos', () => {
  it('sem preparos, avisa; cadastrar mostra na lista com unidade, custo registrado, formato de armazenamento, validade e saldo zero', async () => {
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
    await u.type(janela.getByLabelText('Formato de Armazenamento (Opcional)'), 'Geladeira');
    await u.type(janela.getByLabelText('Validade (Opcional)'), '3 dias');
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Preparo Salvo.');
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText('Unidade de Controle').nextElementSibling).toHaveTextContent('kg');
    expect(cartao.getByText('Custo Registrado').nextElementSibling).toHaveTextContent('R$ 12,50 / kg');
    expect(cartao.getByText('Sem Receita · Preparo Pronto Independente')).toBeInTheDocument();
    expect(cartao.getByText('Formato de Armazenamento').nextElementSibling).toHaveTextContent('Geladeira');
    expect(cartao.getByText('Validade').nextElementSibling).toHaveTextContent('3 dias');
    expect(cartao.getByText('Saldo').nextElementSibling).toHaveTextContent('0 kg');
    expect(await repos.preparos.listar()).toMatchObject([{ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias', saldo: 0 }]);
  });

  it('as ações do preparo são Registrar Pronto, Editar e Excluir: sem Produção, Consumo, Perda, Ajuste nem Histórico; o saldo muda pelas movimentações (a cozinha)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    await lancar(repos, { alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 4 });
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText('Saldo').nextElementSibling).toHaveTextContent('4 kg');
    expect(cartao.getAllByRole('button').map((b) => b.textContent)).toEqual(['Registrar Pronto', 'Editar', 'Excluir']);
    for (const acao of ['Produção', 'Consumo', 'Perda', 'Ajuste', 'Histórico']) expect(cartao.queryByRole('button', { name: new RegExp(acao) })).toBeNull();
  });

  it('excluir: o preparo nunca usado sai de vez, com confirmação; o que tem histórico não sai e pode ser desativado e reativado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.preparos.salvar({ nome: 'Creme Novo', unidade: 'kg', custoUnitario: 1 });
    const usado = await repos.preparos.salvar({ nome: 'Creme Usado', unidade: 'kg', custoUnitario: 1 });
    await lancar(repos, { alvo: 'preparo', alvoId: usado.id, tipo: 'producao', quantidade: 1 });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });

    await u.click(screen.getByRole('button', { name: 'Excluir: Creme Novo' }));
    const confirmar = within(await screen.findByRole('dialog', { name: 'Excluir: Creme Novo' }));
    expect(confirmar.getByText(/Será Excluído de Vez/)).toBeInTheDocument();
    await u.click(confirmar.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo Excluído.');
    expect((await repos.preparos.listar()).map((p) => p.nome)).toEqual(['Creme Usado']);

    await u.click(screen.getByRole('button', { name: 'Excluir: Creme Usado' }));
    const recusa = within(await screen.findByRole('dialog', { name: 'Excluir: Creme Usado' }));
    expect(recusa.getByText('Este Preparo Não Pode Ser Excluído.')).toBeInTheDocument();
    expect(recusa.getByText('Tem Histórico de Movimentações.')).toBeInTheDocument();
    expect(recusa.queryByRole('button', { name: 'Excluir' })).toBeNull();
    await u.click(recusa.getByRole('button', { name: 'Desativar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo Desativado.');
    expect(within(cartaoDe('Creme Usado')).getByText('Inativo')).toBeInTheDocument();
    expect((await repos.preparos.listar())[0]).toMatchObject({ ativo: false, saldo: 1 });
    // o repositório recusa excluir o que tem histórico
    await expect(repos.preparos.excluir(usado.id)).rejects.toThrow('não pode ser excluído');

    await u.click(screen.getByRole('button', { name: 'Reativar: Creme Usado' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo Reativado.');
    expect((await repos.preparos.listar())[0].ativo).toBeUndefined();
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

    await waitFor(() => expect(within(cartaoDe('Creme Zeta')).getByText(`Receita: ${receita.titulo} · Preparo Pronto: ${receita.blocos[1].nome}`)).toBeInTheDocument());
    const [salvo] = await repos.preparos.listar();
    expect(salvo).toMatchObject({ receitaId: receita.id, blocoDaReceita: 1 });
    expect(within(cartaoDe('Creme Zeta')).getByText(salvo.custoCalculado ? 'Custo Calculado' : 'Custo Registrado')).toBeInTheDocument();
  });
});

describe('Preparos Prontos: registrar pronto sem usar numa receita (rodada de 14/10)', () => {
  it('"Registrar Pronto" lança uma produção uma vez só (clicar de novo não repete) e aceita outra unidade da mesma medida', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Recheio de Maçã', unidade: 'kg', custoUnitario: 10 });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    await u.click(screen.getByRole('button', { name: 'Registrar Pronto: Recheio de Maçã' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Registrar Pronto: Recheio de Maçã' }));
    await u.click(janela.getByRole('button', { name: 'Registrar' }));
    expect(await janela.findByRole('alert')).toBeInTheDocument();
    expect(await repos.estoque.movimentacoes()).toHaveLength(0);
    await u.type(janela.getByLabelText('Quantidade Pronta'), '1500');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'g');
    await u.dblClick(janela.getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Quantidade Registrada em Preparos Prontos.');
    await waitFor(() => expect(within(cartaoDe('Recheio de Maçã')).getByText('Saldo').nextElementSibling).toHaveTextContent('1,5 kg'));
    const movimentacoes = await repos.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id });
    expect(movimentacoes.map((m) => [m.tipo, m.quantidade, m.unidade])).toEqual([['producao', 1500, 'g']]);
  });

  it('o preparo sem receita precisa de um nome claro; o desativado não oferece "Registrar Pronto"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await expect(repos.preparos.salvar({ nome: 'X1', unidade: 'kg' })).rejects.toThrow('Sem receita, dê ao preparo um nome claro');
    const comReceita = await repos.preparos.salvar({ nome: 'R1', unidade: 'g', receitaId: 'torta-de-limao-e-merengue', blocoDaReceita: 1 });
    await repos.preparos.definirAtivo(comReceita.id, false);
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    expect(screen.queryByRole('button', { name: 'Registrar Pronto: R1' })).toBeNull();
  });
});

describe('ADM: Movimentações (saiu do menu)', () => {
  it('o endereço antigo leva a Insumos; as movimentações continuam guardadas e aparecem no histórico de cada item', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const glucose = await criarInsumo(repos, { nome: 'Glucose Zeta' });
    await lancar(repos, { alvo: 'insumo', alvoId: glucose.id, tipo: 'compra', quantidade: 2, unidade: 'kg', responsavel: 'Ana' });
    const { u } = await abrirNoAdm('/adm/movimentacoes', repos);
    expect(await screen.findByRole('heading', { name: 'Insumos', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Movimentações' })).toBeNull();
    expect(await repos.estoque.movimentacoes()).toHaveLength(1);

    await u.type(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }), 'glucose zeta');
    await u.click(within(screen.getByRole('list', { name: 'Insumos' })).getByRole('button', { name: /^Glucose Zeta/ }));
    const historico = within(await screen.findByRole('region', { name: 'Histórico' }));
    const linhas = within(await historico.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toHaveTextContent('Entrada (Compra)');
    expect(linhas[0]).toHaveTextContent('Responsável: Ana');
  });
});
