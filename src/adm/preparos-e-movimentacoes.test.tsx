import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, cartaoDe, criarInsumo, lancar } from '../../testes/estoque';

/** O cartão do preparo na lista (o nome também aparece em "Precisa Produzir"). */
const cartaoDoPreparo = (nome: string) => within(screen.getByRole('list', { name: 'Preparos Prontos' })).getByRole('listitem', { name: nome });
/** Toca no cartão e devolve a janela com tudo do preparo (a capa só tem nome, saldo e custo; pedido de 16/10/2026). */
async function verTudo(u: { click(el: Element): Promise<void> }, nome: string) {
  await u.click(screen.getByRole('button', { name: `Ver Tudo: ${nome}` }));
  return within(await screen.findByRole('dialog', { name: nome }));
}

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
    // a capa: só o nome, o saldo e o custo
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 0 kg');
    expect(cartao.getByText('Custo: R$ 12,50 / kg')).toBeInTheDocument();
    for (const fora of ['Unidade de Controle', 'Formato de Armazenamento', 'Validade', 'Sem Receita · Preparo Pronto Independente']) expect(cartao.queryByText(fora)).toBeNull();
    // tocando no cartão, a janela mostra tudo
    const tudo = await verTudo(u, 'Creme Zeta');
    expect(tudo.getByText('Unidade de Controle').nextElementSibling).toHaveTextContent('kg');
    expect(tudo.getByText('Custo Registrado').nextElementSibling).toHaveTextContent('R$ 12,50 / kg');
    expect(tudo.getByText('Sem Receita · Preparo Pronto Independente')).toBeInTheDocument();
    expect(tudo.getByText('Formato de Armazenamento').nextElementSibling).toHaveTextContent('Geladeira');
    expect(tudo.getByText('Validade').nextElementSibling).toHaveTextContent('3 dias');
    expect(tudo.getByText('Saldo').nextElementSibling).toHaveTextContent('0 kg');
    expect(await repos.preparos.listar()).toMatchObject([{ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias', saldo: 0 }]);
  });

  it('as ações da capa são Produzir, Editar e Excluir (sem "Estoque e Histórico"); o filtro "Com Saldo" saiu; o saldo muda pelas movimentações', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const preparo = await repos.preparos.salvar({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5 });
    await lancar(repos, { alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 4 });
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 4 kg');
    expect(cartao.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ver Tudo: Creme Zeta', 'Produzir: Creme Zeta', 'Editar: Creme Zeta', 'Excluir: Creme Zeta']);
    expect(cartao.queryByRole('button', { name: /Estoque e Histórico/ })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Mostrar' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todos', 'Precisa Produzir']);
    for (const acao of ['Registrar Pronto', 'Consumo', 'Entrada']) expect(cartao.queryByRole('button', { name: new RegExp(acao) })).toBeNull();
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

    await waitFor(async () => expect(await repos.preparos.listar()).toMatchObject([{ receitaId: receita.id, blocoDaReceita: 1 }]));
    const [salvo] = await repos.preparos.listar();
    await screen.findByRole('status');
    const tudo = await verTudo(u, 'Creme Zeta');
    expect(tudo.getByText(`Receita: ${receita.titulo} · Preparo Pronto: ${receita.blocos[1].nome}`)).toBeInTheDocument();
    expect(tudo.getByText(salvo.custoCalculado ? 'Custo Calculado' : 'Custo Registrado')).toBeInTheDocument();
  });
});

describe('Preparos Prontos: Produzir, Perda e Ajuste (pedido de 16/10/2026)', () => {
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

  it('o que precisa produzir aparece no alto; "Produzir" mostra o que vai ser baixado e o custo real; produz uma vez só', async () => {
    const { repos, farinha, ovo, preparo } = await comMassa();
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    const alto = within(await screen.findByRole('region', { name: 'Precisa Produzir' }));
    expect(alto.getByText(/Massa Zeta Pronta/).closest('li')).toHaveTextContent('Massa Zeta Pronta: 500 gAbaixo do Mínimo (500 g).');
    const tudo = await verTudo(u, 'Massa Zeta Pronta');
    expect(tudo.getByText('Rendimento da Receita').nextElementSibling).toHaveTextContent('1.000 g');
    expect(tudo.getByText('Custo Calculado').nextElementSibling).toHaveTextContent('R$ 0,01 / g');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await u.click(screen.getByRole('button', { name: 'Produzir: Massa Zeta Pronta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Produzir: Massa Zeta Pronta' }));
    await u.clear(janela.getByLabelText('Vezes da Receita'));
    await u.type(janela.getByLabelText('Vezes da Receita'), '2');
    expect(janela.getByText(/Planejado: 2.000 g/)).toBeInTheDocument();
    const baixa = within(janela.getByRole('region', { name: 'O que Vai Ser Baixado' }));
    expect(baixa.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Farinha Zeta−1 kg (Saldo 2 kg)', 'Ovo Zeta−4 und (Saldo 10 und)']);
    // rendeu menos que o planejado: cada grama custa mais (R$ 24 ÷ 1.600 g)
    await u.type(janela.getByLabelText('Quantidade Produzida (Real)'), '1600');
    expect(janela.getByText(/Custo Real:/)).toHaveTextContent('Custo Real: R$ 0,02 / g (R$ 24,00 ÷ 1.600 g)');
    await u.dblClick(janela.getByRole('button', { name: 'Produzir e Baixar Insumos' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Produção Registrada: 1.600 g de Massa Zeta Pronta.');
    await waitFor(() => expect(within(cartaoDoPreparo('Massa Zeta Pronta')).getByText(/^Saldo:/)).toHaveTextContent('Saldo: 1.600 g'));
    expect(within(cartaoDoPreparo('Massa Zeta Pronta')).getByText('Custo: R$ 0,02 / g')).toBeInTheDocument();
    expect((await verTudo(u, 'Massa Zeta Pronta')).getByText('Custo Real (Produções)').nextElementSibling).toHaveTextContent('R$ 0,02 / g');
    const insumos = await repos.insumos.listar();
    expect(insumos.find((i) => i.id === farinha.id)?.saldo).toBe(1);
    expect(insumos.find((i) => i.id === ovo.id)?.saldo).toBe(6);
    expect((await repos.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).map((m) => [m.tipo, m.quantidade])).toEqual([['producao', 1600]]);
    expect(screen.queryByRole('region', { name: 'Precisa Produzir' })).toBeNull();
  });

  it('com falta no estoque, a janela já avisa e a produção é recusada sem mudar nada', async () => {
    const { repos, preparo } = await comMassa();
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    await u.click(screen.getByRole('button', { name: 'Produzir: Massa Zeta Pronta' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Produzir: Massa Zeta Pronta' }));
    await u.clear(janela.getByLabelText('Vezes da Receita'));
    await u.type(janela.getByLabelText('Vezes da Receita'), '5');
    expect(janela.getByText('Falta Estoque: Registre a Entrada ou Corrija o Saldo Antes de Produzir.')).toBeInTheDocument();
    await u.type(janela.getByLabelText('Quantidade Produzida (Real)'), '5000');
    await u.click(janela.getByRole('button', { name: 'Produzir e Baixar Insumos' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Falta no Estoque para Produzir: Farinha Zeta (Precisa 2,5 kg, Tem 2 kg)');
    expect(await repos.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).toEqual([]);
  });

  it('na janela do preparo (tocar no cartão): só Perda e Ajuste (a entrada é por Produzir), com motivo; o histórico mostra tudo', async () => {
    const { repos, preparo } = await comMassa();
    await repos.preparos.produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-1' });
    const { u } = await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
    const janela = await verTudo(u, 'Massa Zeta Pronta');
    expect(within(janela.getByRole('group', { name: 'Lançar no Estoque' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['PerdaTira do Saldo', 'AjusteCorrige pela Contagem']);
    await u.click(janela.getByRole('button', { name: /^Perda/ }));
    const painel = within(janela.getByRole('region', { name: 'Perda: Massa Zeta Pronta' }));
    await u.type(painel.getByLabelText('Quantidade Perdida'), '100');
    await u.selectOptions(painel.getByLabelText('Motivo da Perda'), 'Vencimento');
    await u.type(painel.getByLabelText('Responsável'), 'Bia');
    await u.click(painel.getByRole('button', { name: 'Confirmar Perda' }));
    expect(await janela.findByText('Movimentação Lançada.')).toBeInTheDocument();
    const linhas = within(janela.getByRole('list', { name: 'Movimentações' }));
    await waitFor(() => expect(linhas.getAllByRole('listitem')).toHaveLength(2));
    expect(linhas.getAllByRole('listitem')[0]).toHaveTextContent('Motivo: Vencimento');
    expect(linhas.getAllByRole('listitem')[1]).toHaveTextContent('Origem: Produção do Preparo');
    expect((await repos.preparos.listar())[0]).toMatchObject({ saldo: 900, resumo: { produzido: 1000, consumido: 0, perdido: 100 } });
  });

  it('o preparo sem receita precisa de um nome claro; o desativado não oferece "Produzir"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await expect(repos.preparos.salvar({ nome: 'X1', unidade: 'kg' })).rejects.toThrow('Sem receita, dê ao preparo um nome claro');
    const comReceita = await repos.preparos.salvar({ nome: 'R1', unidade: 'g', receitaId: 'torta-de-limao-e-merengue', blocoDaReceita: 1 });
    await repos.preparos.definirAtivo(comReceita.id, false);
    await abrirNoAdm('/adm/preparos', repos);
    await screen.findByRole('list', { name: 'Preparos Prontos' });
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

    await u.type(screen.getByRole('searchbox', { name: 'Buscar por Nome ou Código' }), 'glucose zeta');
    await u.click(within(screen.getByRole('list', { name: 'Insumos' })).getByRole('button', { name: /^Glucose Zeta/ }));
    const historico = within(await screen.findByRole('region', { name: 'Histórico' }));
    const linhas = within(await historico.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toHaveTextContent('Entrada (Compra)');
    expect(linhas[0]).toHaveTextContent('Responsável: Ana');
  });
});
