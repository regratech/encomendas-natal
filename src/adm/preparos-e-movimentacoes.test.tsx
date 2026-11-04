import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, cartaoDe, criarInsumo, lancar } from '../../testes/estoque';

/** O cartão do preparo na lista. */
const cartaoDoPreparo = (nome: string) => within(screen.getByRole('list', { name: 'Preparos prontos' })).getByRole('listitem', { name: nome });
/** Toca no cartão e devolve a janela com tudo do preparo (a capa só tem nome, saldo e custo; pedido de 16/10/2026). */
async function verTudo(u: { click(el: Element): Promise<void> }, nome: string) {
  await u.click(screen.getByRole('button', { name: `Ver tudo: ${nome}` }));
  return within(await screen.findByRole('dialog', { name: nome }));
}

describe('ADM: Preparos prontos', () => {
  it('sem preparos, avisa; cadastrar mostra na lista com unidade, custo registrado, formato de armazenamento, validade e saldo zero', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    expect(await screen.findByRole('heading', { name: 'Preparos prontos', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Nenhum preparo pronto cadastrado.')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Novo preparo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo preparo' }));
    // as regras do domínio aparecem na tela
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe o nome.')).toBeInTheDocument();
    expect(janela.getByText('Informe a unidade (g, kg, ml, L ou und).')).toBeInTheDocument();

    await u.type(janela.getByLabelText('Nome'), 'Creme Zeta');
    await u.selectOptions(janela.getByLabelText('Unidade de controle'), 'kg');
    expect(janela.getByLabelText('Receita de origem (opcional)')).toHaveValue('');
    await u.type(janela.getByLabelText('Custo registrado (R$)'), '12,5');
    await u.type(janela.getByLabelText('Formato de armazenamento (opcional)'), 'Geladeira');
    await u.type(janela.getByLabelText('Validade (opcional)'), '3 dias');
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Preparo salvo.');
    // a capa: só o nome, o saldo e o custo
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 0 kg');
    expect(cartao.getByText('Custo: R$ 12,50 / kg')).toBeInTheDocument();
    for (const fora of ['Unidade de controle', 'Formato de armazenamento', 'Validade', 'Sem receita · Preparo pronto independente']) expect(cartao.queryByText(fora)).toBeNull();
    // tocando no cartão, a janela mostra tudo
    const tudo = await verTudo(u, 'Creme Zeta');
    expect(tudo.getByText('Unidade de controle').nextElementSibling).toHaveTextContent('kg');
    expect(tudo.getByText('Custo registrado').nextElementSibling).toHaveTextContent('R$ 12,50 / kg');
    expect(tudo.getByText('Sem receita · Preparo pronto independente')).toBeInTheDocument();
    expect(tudo.getByText('Formato de armazenamento').nextElementSibling).toHaveTextContent('Geladeira');
    expect(tudo.getByText('Validade').nextElementSibling).toHaveTextContent('3 dias');
    expect(tudo.getByText('Saldo').nextElementSibling).toHaveTextContent('0 kg');
    expect(await repos.preparos.listar()).toMatchObject([{ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias', saldo: 0 }]);
  });

  it('as ações da capa são Editar e Excluir (03/11/2026: o preparo pronto é só para armazenar, sem Produzir) (sem "Estoque e Histórico"); o filtro "Com Saldo" saiu; o saldo muda pelas movimentações', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    await lancar(repos, { alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 4 });
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 4 kg');
    expect(cartao.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ver tudo: Creme Zeta', 'Editar: Creme Zeta', 'Excluir: Creme Zeta']);
    expect(cartao.queryByRole('button', { name: /Estoque e Histórico/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Mostrar' })).toBeNull();
    for (const acao of ['Registrar Pronto', 'Consumo', 'Entrada']) expect(cartao.queryByRole('button', { name: new RegExp(acao) })).toBeNull();
  });

  it('excluir: o preparo nunca usado sai de vez, com confirmação; o que tem histórico não sai e pode ser desativado e reativado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.preparos.salvar({ nome: 'Creme Novo', unidade: 'kg', custoUnitario: 1 });
    const usado = await repos.preparos.salvar({ nome: 'Creme Usado', unidade: 'kg', custoUnitario: 1 });
    await lancar(repos, { alvo: 'preparo', alvoId: usado.id, tipo: 'producao', quantidade: 1 });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });

    await u.click(screen.getByRole('button', { name: 'Excluir: Creme Novo' }));
    const confirmar = within(await screen.findByRole('dialog', { name: 'Excluir: Creme Novo' }));
    expect(confirmar.getByText(/será excluído de vez/)).toBeInTheDocument();
    await u.click(confirmar.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo excluído.');
    expect((await repos.preparos.listar()).map((p) => p.nome)).toEqual(['Creme Usado']);

    await u.click(screen.getByRole('button', { name: 'Excluir: Creme Usado' }));
    const recusa = within(await screen.findByRole('dialog', { name: 'Excluir: Creme Usado' }));
    expect(recusa.getByText('Este preparo não pode ser excluído.')).toBeInTheDocument();
    expect(recusa.getByText('Tem histórico de movimentações.')).toBeInTheDocument();
    expect(recusa.queryByRole('button', { name: 'Excluir' })).toBeNull();
    await u.click(recusa.getByRole('button', { name: 'Desativar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo desativado.');
    expect(within(cartaoDe('Creme Usado')).getByText('Inativo')).toBeInTheDocument();
    expect((await repos.preparos.listar())[0]).toMatchObject({ ativo: false, saldo: 1 });
    // o repositório recusa excluir o que tem histórico
    await expect(repos.preparos.excluir(usado.id)).rejects.toThrow('não pode ser excluído');

    await u.click(screen.getByRole('button', { name: 'Reativar: Creme Usado' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo reativado.');
    expect((await repos.preparos.listar())[0].ativo).toBeUndefined();
  });

  it('editar: escolher a receita de origem liga o preparo a ela e a lista mostra a receita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    const receita = (await repos.receitas.listar()).find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });
    await u.click(screen.getByRole('button', { name: 'Editar: Creme Zeta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar preparo' }));
    expect(janela.getByLabelText('Nome')).toHaveValue('Creme Zeta');
    expect(janela.getByLabelText('Custo registrado (R$)')).toHaveValue('12,5');
    expect(janela.getByText('Saldo em estoque').nextElementSibling).toHaveTextContent('0 kg');
    expect(janela.queryByLabelText('Preparo da receita')).toBeNull();
    await u.selectOptions(janela.getByLabelText('Receita de origem (opcional)'), receita.titulo);
    // receita da planilha com mais de um preparo: escolhe-se qual
    expect(receita.blocos.length).toBeGreaterThan(1);
    await u.selectOptions(janela.getByLabelText('Preparo da receita'), receita.blocos[1].nome);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));

    await waitFor(async () => expect(await repos.preparos.listar()).toMatchObject([{ receitaId: receita.id, blocoDaReceita: 1 }]));
    const [salvo] = await repos.preparos.listar();
    await screen.findByRole('status');
    const tudo = await verTudo(u, 'Creme Zeta');
    expect(tudo.getByText(`Receita: ${receita.titulo} · Preparo pronto: ${receita.blocos[1].nome}`)).toBeInTheDocument();
    expect(tudo.getByText(salvo.custoCalculado ? 'Custo calculado' : 'Custo registrado')).toBeInTheDocument();
  });
});

describe('Preparos prontos: Entrada, Perda e Ajuste (Produzir saiu em 03/11/2026)', () => {
  /** Massa: 500 g de farinha (R$ 20/kg) e 2 ovos (R$ 1), rende 1 kg; estoque de 2 kg de farinha e 10 ovos. */
  async function comMassa() {
    const repos = criarRepositoriosLocais(localStorage);
    const farinha = await criarInsumo(repos, { nome: 'Farinha Zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const ovo = await criarInsumo(repos, { nome: 'Ovo Zeta', unidade: 'und', precoPorEmbalagem: 1, quantidadeNaEmbalagem: 1 });
    await lancar(repos, { alvo: 'insumo', alvoId: farinha.id, tipo: 'compra', quantidade: 2 });
    await lancar(repos, { alvo: 'insumo', alvoId: ovo.id, tipo: 'compra', quantidade: 10 });
    const receita = await repos.receitas.criar({
      titulo: 'Massa Zeta',
      categoria: 'Bases',
      componentes: [
        { tipo: 'insumo', id: farinha.id, quantidade: 500, unidade: 'g' },
        { tipo: 'insumo', id: ovo.id, quantidade: 2, unidade: 'und' },
      ],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    const preparo = await repos.preparos.salvar({ nome: 'Massa Zeta Pronta', unidade: 'g', receitaId: receita.id, estoqueMinimo: 500 });
    return { repos, farinha, ovo, preparo };
  }

  it('nada de "Precisa produzir" (04/11/2026): nem aviso no alto, nem selo no cartão, nem estoque mínimo na ficha; e sem o botão Produzir', async () => {
    const { repos } = await comMassa();
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });
    expect(screen.queryByText(/precisa produzir/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Produzir/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Editar: Massa Zeta Pronta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar preparo' }));
    expect(janela.queryByLabelText(/estoque mínimo/i)).toBeNull();
  });

  it('na janela do preparo (tocar no cartão): Entrada, Perda e Ajuste, com motivo; o histórico mostra tudo', async () => {
    const { repos, preparo } = await comMassa();
    await repos.preparos.produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-1' });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });
    const janela = await verTudo(u, 'Massa Zeta Pronta');
    expect(within(janela.getByRole('group', { name: 'Lançar no estoque' })).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringMatching(/^Entrada/), 'PerdaTira do saldo', 'AjusteCorrige pela contagem']);
    await u.click(janela.getByRole('button', { name: /^Perda/ }));
    const painel = within(janela.getByRole('region', { name: 'Perda: Massa Zeta Pronta' }));
    await u.type(painel.getByLabelText('Quantidade perdida'), '100');
    await u.selectOptions(painel.getByLabelText('Motivo da perda'), 'Vencimento');
    await u.type(painel.getByLabelText('Responsável'), 'Bia');
    await u.click(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await janela.findByText('Movimentação lançada.')).toBeInTheDocument();
    const linhas = within(janela.getByRole('list', { name: 'Movimentações' }));
    await waitFor(() => expect(linhas.getAllByRole('listitem')).toHaveLength(2));
    expect(linhas.getAllByRole('listitem')[0]).toHaveTextContent('Motivo: Vencimento');
    expect(linhas.getAllByRole('listitem')[1]).toHaveTextContent('Origem: Produção do preparo');
    expect((await repos.preparos.listar())[0]).toMatchObject({ saldo: 900, resumo: { produzido: 1000, consumido: 0, perdido: 100 } });
  });

  it('o preparo sem receita precisa de um nome claro; nenhum preparo oferece "Produzir"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await expect(repos.preparos.salvar({ nome: 'X1', unidade: 'kg' })).rejects.toThrow('Sem receita, dê ao preparo um nome claro');
    const comReceita = await repos.preparos.salvar({ nome: 'R1', unidade: 'g', receitaId: 'torta-de-limao-e-merengue', blocoDaReceita: 1 });
    await repos.preparos.definirAtivo(comReceita.id, false);
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos prontos' });
    expect(screen.queryByRole('button', { name: 'Produzir: R1' })).toBeNull();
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

    await u.type(screen.getByRole('searchbox', { name: 'Buscar por nome ou código' }), 'glucose zeta');
    await u.click(within(screen.getByRole('list', { name: 'Insumos' })).getByRole('button', { name: /^Glucose Zeta/ }));
    const historico = within(await screen.findByRole('region', { name: 'Histórico' }));
    const linhas = within(await historico.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toHaveTextContent('Entrada (compra)');
    expect(linhas[0]).toHaveTextContent('Responsável: Ana');
  });
});
