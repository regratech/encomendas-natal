import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import * as permissoes from '@/dominio/permissoes';
import { abastecer, ETAPA, FATOR_DA_BASE, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao, RECEITA_DO_LIMAO, saldoEmGramas } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const BASE = 'Base doce assada 25cm';
const CHEIO = Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000]));
const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]);

afterEach(() => vi.restoreAllMocks());

/** Um pedido com a tarefa da Base doce já liberada para a cozinha. */
async function comTarefaDaBase(repos: Repositorios, unidades = 1) {
  const pedido = await pedidoDeLimao(repos, unidades);
  const [tarefa] = await repos.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades }], liberar: true });
  return { pedido, tarefa, nome: `${BASE}, Pedido #${pedido.numero}` };
}
const consumos = async (repos: Repositorios) => (await repos.estoque.movimentacoes()).filter((m) => m.tipo === 'consumo');

describe('ADM: Cozinha', () => {
  it('fica no menu, abre vazia com o aviso e tem as abas Tarefas e Equipe', async () => {
    const { u } = await abrirNoAdm('/adm/cozinha');
    expect(await screen.findByRole('heading', { name: 'Cozinha', level: 1 })).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Cozinha' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByText('Nenhuma Tarefa. As Tarefas Nascem na Produção, na Visão por Pedido.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Equipe' }));
    expect(await screen.findByText('Nenhuma Pessoa na Equipe.')).toBeInTheDocument();
  });

  it('recebe as tarefas liberadas: por pedido e por preparo, sempre com o pedido e a quantidade de cada uma; sem cliente nem valores', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const a = await comTarefaDaBase(repos, 1);
    const b = await comTarefaDaBase(repos, 2);
    const pedidoC = await pedidoDeLimao(repos, 1, { observacoes: 'Sem castanhas' });
    await repos.tarefas.planejar({ pedidoId: pedidoC.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.creme, unidades: 1 }] }); // só planejada
    const { u } = await abrirNoAdm('/adm/cozinha', repos);

    // por pedido: um bloco por pedido; a planejada ainda não está "para fazer"
    const doA = within(await screen.findByRole('region', { name: `Pedido #${a.pedido.numero}` }));
    expect(doA.getByRole('heading', { level: 2 })).toHaveTextContent(`Pedido #${a.pedido.numero} · Retirada`);
    const cartaoA = within(doA.getByRole('listitem', { name: a.nome }));
    expect(cartaoA.getByText('233,3 g')).toBeInTheDocument();
    expect(cartaoA.getByText('Liberada')).toBeInTheDocument();
    expect(cartaoA.getByText(LIMAO.nome)).toBeInTheDocument();
    // o que a etapa usa, com o estoque de agora (sem saldo: falta tudo)
    const usa = within(cartaoA.getByRole('table', { name: `O que Usa: ${a.nome}` }));
    expect(usa.getByRole('row', { name: /Farinha de trigo/ })).toHaveTextContent(/Farinha de trigo\s*Em Estoque: 0 kg\s*0,117 kg\s*0,117 kg/);
    expect(screen.queryByRole('region', { name: `Pedido #${pedidoC.numero}` })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Situação das Tarefas' })).toHaveDisplayValue('Para Fazer (Liberadas e em Andamento) (2)');

    // por preparo: a mesma massa de dois pedidos num bloco, cada tarefa com o seu pedido e a sua quantidade
    await u.click(screen.getByRole('button', { name: 'Por Preparo' }));
    const daBase = within(screen.getByRole('region', { name: BASE }));
    expect(daBase.getByText(`Total: 700 g · Pedidos: #${a.pedido.numero}, #${b.pedido.numero}`)).toBeInTheDocument();
    const cartoes = daBase.getAllByRole('listitem').filter((li) => li.getAttribute('aria-label'));
    expect(cartoes.map((c) => c.getAttribute('aria-label'))).toEqual([a.nome, b.nome]);
    expect(cartoes[0]).toHaveTextContent('233,3 g · 1 Unidade');
    expect(cartoes[1]).toHaveTextContent('466,7 g · 2 Unidades');
    expect(cartoes[1]).toHaveTextContent(`Pedido #${b.pedido.numero} · Retirada`);

    // todas as situações: a planejada aparece, distinta, com as observações do pedido e sem botão de iniciar
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação das Tarefas' }), 'todas');
    const creme = screen.getByRole('listitem', { name: `Creme de limão, Pedido #${pedidoC.numero}` });
    expect(creme).toHaveTextContent('Planejada');
    expect(creme).toHaveTextContent('Observações: Sem castanhas');
    expect(creme).toHaveTextContent('Aguardando Liberação na Produção.');
    expect(within(creme).queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();

    // nada administrativo na tela da cozinha
    const pagina = document.body.textContent ?? '';
    for (const proibido of ['R$', 'Ana Souza', 'ana@ex.com', '98765', 'Custo', 'Preço', 'Valor']) expect(pagina, proibido).not.toContain(proibido);
  });

  it('equipe: cadastra nome e função, atribui a tarefa e vê as tarefas de cada pessoa com o pedido', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { pedido, nome } = await comTarefaDaBase(repos);
    const { u } = await abrirNoAdm('/adm/cozinha?aba=equipe', repos);
    await u.click(await screen.findByRole('button', { name: 'Nova Pessoa' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Nova Pessoa' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe o Nome.')).toBeInTheDocument();
    expect(janela.getByText('Informe a Função.')).toBeInTheDocument();
    await u.type(janela.getByLabelText('Nome'), 'Bia Lima');
    await u.type(janela.getByLabelText('Função'), 'Confeiteira');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Pessoa Salva.');
    const pessoa = () => within(screen.getByRole('list', { name: 'Equipe da Cozinha' })).getByRole('listitem', { name: 'Bia Lima' });
    expect(pessoa()).toHaveTextContent('Confeiteira');
    expect(pessoa()).toHaveTextContent('Nenhuma Tarefa em Curso.');

    await u.click(screen.getByRole('button', { name: 'Tarefas' }));
    const seletor = await screen.findByRole('combobox', { name: `Responsável: ${nome}` });
    await u.selectOptions(seletor, 'Bia Lima (Confeiteira)');
    await waitFor(async () => expect((await repos.tarefas.listar())[0].responsavel?.nome).toBe('Bia Lima'));
    // o filtro por responsável acha a tarefa dela
    await u.selectOptions(screen.getByRole('combobox', { name: 'Responsável pelas Tarefas' }), 'Bia Lima');
    expect(screen.getByRole('listitem', { name: nome })).toBeInTheDocument();
    await u.selectOptions(screen.getByRole('combobox', { name: 'Responsável pelas Tarefas' }), 'Sem Responsável');
    expect(screen.queryByRole('listitem', { name: nome })).not.toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Equipe' }));
    const tarefas = within(within(pessoa()).getByRole('list', { name: 'Tarefas de Bia Lima' })).getAllByRole('listitem');
    expect(tarefas).toHaveLength(1);
    expect(tarefas[0]).toHaveTextContent(`${BASE} · Pedido #${pedido.numero} · 233,3 g`);
    expect(tarefas[0]).toHaveTextContent('Liberada');
  });

  it('iniciar baixa o estoque uma vez só; reabrir a tela não baixa de novo; concluir registra o preparo pronto uma vez', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, CHEIO);
    const preparo = await repos.preparos.salvar({ nome: 'Base Doce Pronta', unidade: 'kg', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
    const { nome } = await comTarefaDaBase(repos);
    const { u, unmount } = await abrirNoAdm('/adm/cozinha', repos);

    await u.click(await screen.findByRole('button', { name: `Iniciar: ${nome}` }));
    const iniciar = within(await screen.findByRole('dialog', { name: `Iniciar: ${BASE}` }));
    expect(iniciar.getByText('Ao Iniciar, o Estoque É Baixado uma Vez Só.')).toBeInTheDocument();
    expect(iniciar.queryByRole('button', { name: 'Prosseguir Baixando o que Existe' })).not.toBeInTheDocument();
    expect(await consumos(repos)).toEqual([]); // abrir a janela não baixa nada
    await u.click(iniciar.getByRole('button', { name: 'Iniciar e Baixar o Estoque' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tarefa Iniciada. O Estoque Foi Baixado.');
    const cartao = () => screen.getByRole('listitem', { name: nome });
    await waitFor(() => expect(cartao()).toHaveTextContent('Em Andamento'));
    expect(within(cartao()).getByRole('list', { name: 'Baixa do Estoque' })).toHaveTextContent('Farinha de trigoBaixado: 0,117 kg');
    expect(await consumos(repos)).toHaveLength(5);
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(5000 - 200 * FATOR_DA_BASE, 6);

    // recarregar a página: a tarefa continua Em Andamento e nada é baixado de novo
    unmount();
    renderizarApp('/adm/cozinha', { repositorios: repos }); // a sessão do ADM continua
    await screen.findByRole('listitem', { name: nome });
    expect(cartao()).toHaveTextContent('Em Andamento');
    expect(screen.queryByRole('button', { name: `Iniciar: ${nome}` })).not.toBeInTheDocument();
    expect(await consumos(repos)).toHaveLength(5);

    await u.click(screen.getByRole('button', { name: `Concluir: ${nome}` }));
    const concluir = within(await screen.findByRole('dialog', { name: `Concluir: ${BASE}` }));
    expect(concluir.getByRole('checkbox', { name: 'Registrar em Preparos Prontos: Base Doce Pronta' })).toBeChecked();
    expect(concluir.getByLabelText('Quantidade Produzida')).toHaveValue('0,233');
    await u.click(concluir.getByRole('button', { name: 'Concluir Tarefa' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tarefa Concluída.');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação das Tarefas' }), 'Concluída');
    expect(cartao()).toHaveTextContent('Entrou em Preparos Prontos: Base Doce Pronta, 0,233 kg');
    const producoes = (await repos.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).filter((m) => m.tipo === 'producao');
    expect(producoes).toHaveLength(1);
    expect(await consumos(repos)).toHaveLength(5);
    // o histórico da tarefa
    await u.click(within(cartao()).getByRole('button', { name: `Histórico: ${nome}` }));
    expect(within(cartao()).getByRole('list', { name: 'Histórico da Tarefa' })).toHaveTextContent(/Criada.*Liberada.*Iniciada.*Estoque Baixado\..*Concluída.*Entrou em Preparos Prontos: Base Doce Pronta\./);
  });

  it('sem saldo: avisa o que falta, não baixa nada e deixa decidir; prosseguir baixa só o que existe', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, { ...CHEIO, 'Farinha de trigo': 50 });
    const { nome } = await comTarefaDaBase(repos);
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    await u.click(await screen.findByRole('button', { name: `Iniciar: ${nome}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Iniciar: ${BASE}` }));
    expect(janela.getByRole('status')).toHaveTextContent('Não Há Saldo Suficiente no Estoque.Nada Foi Baixado. Escolha como Seguir.');
    expect(within(janela.getByRole('table', { name: `Estoque para Iniciar: ${BASE}` })).getByRole('row', { name: /Farinha de trigo/ })).toHaveTextContent(/Em Estoque: 0,05 kg\s*0,117 kg\s*0,067 kg/);
    // as três saídas: seguir com o que existe, registrar a entrada antes ou cancelar a tarefa
    expect(janela.getByRole('link', { name: 'Registrar Entrada Primeiro' })).toHaveAttribute('href', '/adm/insumos');
    expect(janela.getByRole('button', { name: 'Cancelar Tarefa' })).toBeInTheDocument();
    expect(janela.queryByRole('button', { name: 'Iniciar e Baixar o Estoque' })).not.toBeInTheDocument();
    expect(await consumos(repos)).toEqual([]);

    await u.click(janela.getByRole('button', { name: 'Prosseguir Baixando o que Existe' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tarefa Iniciada.');
    const baixa = within(screen.getByRole('listitem', { name: nome })).getByRole('list', { name: 'Baixa do Estoque' });
    expect(baixa).toHaveTextContent('Farinha de trigoBaixado: 0,05 kg · Faltou: 0,067 kg');
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBe(0);
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('cancelar depois da baixa: pede o responsável e quanto volta de cada item; nada volta sozinho', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, CHEIO);
    const { tarefa, nome } = await comTarefaDaBase(repos);
    await repos.tarefas.iniciar(tarefa.id);
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    await u.click(await screen.findByRole('button', { name: `Cancelar: ${nome}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Cancelar: ${BASE}` }));
    expect(janela.getByText('O Estoque Desta Tarefa Já Foi Baixado.')).toBeInTheDocument();
    expect(within(janela.getByRole('list', { name: 'Devolução ao Estoque' })).getAllByRole('listitem')).toHaveLength(5);

    await u.click(janela.getByRole('button', { name: 'Cancelar Tarefa' }));
    expect(await janela.findByText('Informe o Nome de Quem Está Cancelando a Tarefa.')).toBeInTheDocument();
    expect(janela.getByText('Informe Quanto Volta ao Estoque: Farinha de trigo (Pode Ser Zero).')).toBeInTheDocument();
    expect((await repos.tarefas.listar())[0].estado).toBe('Em Andamento');

    for (const insumo of INSUMOS_DA_BASE) await u.type(janela.getByLabelText(`Volta ao Estoque: ${insumo} (kg)`), insumo === 'Farinha de trigo' ? '0,1' : '0');
    await u.type(janela.getByLabelText('Responsável pelo Cancelamento'), 'Bia');
    await u.type(janela.getByLabelText('Motivo (Opcional)'), 'Pedido mudou');
    // mais do que saiu é recusado
    await u.clear(janela.getByLabelText('Volta ao Estoque: Ovos (kg)'));
    await u.type(janela.getByLabelText('Volta ao Estoque: Ovos (kg)'), '9');
    await u.click(janela.getByRole('button', { name: 'Cancelar Tarefa' }));
    expect(await janela.findByText('Ovos: Não Pode Voltar Mais do que Saiu (0,029 kg).')).toBeInTheDocument();
    await u.clear(janela.getByLabelText('Volta ao Estoque: Ovos (kg)'));
    await u.type(janela.getByLabelText('Volta ao Estoque: Ovos (kg)'), '0');
    await u.click(janela.getByRole('button', { name: 'Cancelar Tarefa' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Tarefa Cancelada.');
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(5000 - 200 * FATOR_DA_BASE + 100, 6);
    expect(await saldoEmGramas(repos, 'Ovos')).toBeCloseTo(5000 - 50 * FATOR_DA_BASE, 6);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação das Tarefas' }), 'Cancelada');
    const cartao = screen.getByRole('listitem', { name: nome });
    expect(cartao).toHaveTextContent('Voltou ao Estoque: Farinha de trigo 0,1 kg');
    await u.click(within(cartao).getByRole('button', { name: `Histórico: ${nome}` }));
    expect(within(cartao).getByRole('list', { name: 'Histórico da Tarefa' })).toHaveTextContent(/Cancelada.*Por: BiaVoltou ao Estoque: 1 Item\.Motivo: Pedido mudou/);
  });

  it('cancelar antes da baixa é só confirmar: o estoque não muda', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { nome } = await comTarefaDaBase(repos);
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    await u.click(await screen.findByRole('button', { name: `Cancelar: ${nome}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Cancelar: ${BASE}` }));
    expect(janela.getByText('O Estoque Desta Tarefa Ainda Não Foi Baixado: Nada Muda no Estoque.')).toBeInTheDocument();
    expect(janela.queryByLabelText('Responsável pelo Cancelamento')).not.toBeInTheDocument();
    await u.click(janela.getByRole('button', { name: 'Cancelar Tarefa' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tarefa Cancelada.');
    expect(await repos.estoque.movimentacoes()).toEqual([]);
    expect((await repos.tarefas.listar())[0].estado).toBe('Cancelada');
  });

  it('quem só acessa a cozinha cai na Cozinha, vê só ela no menu e não recebe o atalho do estoque', async () => {
    vi.spyOn(permissoes, 'podeAcessar').mockImplementation((_perfil, area) => area === 'cozinha');
    const repos = criarRepositoriosLocais(localStorage);
    const { nome } = await comTarefaDaBase(repos);
    const { u } = await abrirNoAdm('/adm/pedidos', repos);
    expect(await screen.findByRole('heading', { name: 'Cozinha', level: 1 })).toBeInTheDocument();
    expect(menu().getAllByRole('link').map((l) => l.textContent)).toEqual(['Cozinha']);
    expect(menu().queryAllByRole('button')).toEqual([]);
    await u.click(await screen.findByRole('button', { name: `Iniciar: ${nome}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Iniciar: ${BASE}` }));
    expect(janela.queryByRole('link', { name: 'Registrar Entrada Primeiro' })).not.toBeInTheDocument();
    expect(janela.getByText('Para Registrar a Entrada, Fale com Quem Cuida do Estoque.')).toBeInTheDocument();
  });
});
