import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { abastecer, ETAPA, FATOR_DA_BASE, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao, RECEITA_DO_LIMAO, saldoEmGramas } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const BASE = 'Base doce assada 25cm';
const MONTAGEM = 'Torta de limão com merengue tostado';
const TUDO = Object.fromEntries([...INSUMOS_DA_BASE, 'Leite condensado', 'Limão tahiti sumo', 'Claras', 'Água'].map((n) => [n, 50000]));
const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]);
const consumos = async (repos: Repositorios) => (await repos.estoque.movimentacoes()).filter((m) => m.tipo === 'consumo');
const etapa = (nome: string) => within(screen.getByRole('list', { name: `Etapas: ${LIMAO.nome}` })).getByRole('listitem', { name: nome });
const SENHA = 'cozinha1';

describe('ADM: Produção › Cozinha (as comandas)', () => {
  it('Cozinha é um item do grupo Produção no menu (sem abas na página); sem pedidos, avisa; a Equipe fica só aqui', async () => {
    const { u } = await abrirNoAdm('/adm/cozinha');
    expect(await screen.findByRole('heading', { name: 'Cozinha', level: 1 })).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Cozinha' })).toHaveAttribute('aria-current', 'page');
    expect(menu().getByRole('button', { name: 'Produção' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('navigation', { name: 'Produção' })).toBeNull();
    expect(await screen.findByText('Nenhuma Comanda para Fazer. Os Pedidos com Pagamento Confirmado Chegam Aqui Sozinhos.')).toBeInTheDocument();
    // sem os seletores antigos (situação e responsável)
    expect(screen.queryByRole('combobox')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Equipe' }));
    expect(await screen.findByText('Nenhuma Pessoa na Equipe.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Nova Pessoa' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Nova Pessoa' }));
    await u.type(janela.getByLabelText('Nome'), 'Bia Lima');
    await u.type(janela.getByLabelText('Função'), 'Confeiteira');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Pessoa Salva.');
  });

  it('o pedido confirmado chega inteiro como comanda, sem ninguém liberar; abrir mostra o passo a passo; começar baixa o estoque uma vez só', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, TUDO);
    const pedido = await pedidoDeLimao(repos, 1, { entrega: { tipo: 'retirada', data: '2026-12-24', horario: '10:00' }, observacoes: 'Sem raspas' });
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    const cartao = await screen.findByRole('button', { name: `Abrir a Comanda do Pedido #${String(pedido.numero).padStart(4, '0')}` });
    expect(cartao).toHaveTextContent('Ana');
    expect(cartao).not.toHaveTextContent('Sigilosa');
    expect(cartao).not.toHaveTextContent('R$');
    expect(cartao).toHaveTextContent('Retirada · Qui, 24/12 · 10:00');
    expect(cartao).toHaveTextContent(`1 × ${LIMAO.nome}`);
    expect(cartao).toHaveTextContent('0 de 4 Etapas Prontas');
    await u.click(cartao);

    expect(await screen.findByText('Sem raspas')).toBeInTheDocument();
    const lista = within(screen.getByRole('list', { name: `Etapas: ${LIMAO.nome}` }));
    expect(lista.getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual([BASE, 'Creme de limão', 'Merengue', MONTAGEM]);
    expect(within(etapa(MONTAGEM)).getByText('Antes, Termine: Base doce assada 25cm, Creme de limão, Merengue.')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByRole('table', { name: `O que Usa: ${BASE}` })).toBeInTheDocument();
    expect(screen.getByText(/Feito em 4 Etapas, uma Depois da Outra/)).toBeInTheDocument();

    const farinha = await saldoEmGramas(repos, 'Farinha de trigo');
    await u.click(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` }));
    expect(janela.getByText('Ao Começar, o Estoque É Baixado uma Vez Só.')).toBeInTheDocument();
    await u.click(janela.getByRole('button', { name: 'Começar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa Começada. Estoque Baixado.');
    await waitFor(async () => expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(farinha - 200 * FATOR_DA_BASE, 6));
    expect(within(etapa(BASE)).getByText('Em Andamento')).toBeInTheDocument();
    expect(within(etapa(BASE)).queryByRole('button', { name: `Começar: ${BASE}` })).toBeNull();
    const baixadas = (await consumos(repos)).length;

    await u.click(within(etapa(BASE)).getByRole('button', { name: `Concluir: ${BASE}` }));
    const concluir = within(await screen.findByRole('dialog', { name: `Concluir: ${BASE}` }));
    await u.click(concluir.getByRole('button', { name: 'Concluir Etapa' }));
    await waitFor(() => expect(within(etapa(BASE)).getByText('Pronta')).toBeInTheDocument());
    expect(await consumos(repos)).toHaveLength(baixadas);
    // voltar ao quadro: o progresso aparece no cartão
    await u.click(screen.getByRole('button', { name: 'Voltar às Comandas' }));
    expect(await screen.findByRole('button', { name: /Abrir a Comanda/ })).toHaveTextContent('1 de 4 Etapas Prontas');
  });

  it('"Concluir Comanda" faz o pedido inteiro de uma vez, com a mesma baixa; etapa por etapa continua; sem histórico na comanda', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, TUDO);
    const pedido = await pedidoDeLimao(repos, 1);
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    await u.click(await screen.findByRole('button', { name: `Abrir a Comanda do Pedido #${String(pedido.numero).padStart(4, '0')}` }));
    // os dois jeitos convivem: o botão da comanda e os de cada etapa
    expect(await within(etapa(BASE)).findByRole('button', { name: `Começar: ${BASE}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Histórico/ })).toBeNull();
    const farinha = await saldoEmGramas(repos, 'Farinha de trigo');

    await u.click(screen.getByRole('button', { name: 'Concluir Comanda' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Concluir Comanda' }));
    expect(janela.getByText(MONTAGEM)).toBeInTheDocument();
    await u.click(janela.getByRole('button', { name: 'Voltar' }));
    expect(await consumos(repos)).toHaveLength(0);

    await u.click(screen.getByRole('button', { name: 'Concluir Comanda' }));
    await u.click(within(await screen.findByRole('dialog', { name: 'Concluir Comanda' })).getByRole('button', { name: 'Concluir Comanda' }));
    expect(await screen.findByText('Comanda Concluída.')).toBeInTheDocument();
    expect(await screen.findByText('Pedido Pronto na Cozinha.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Concluir Comanda' })).toBeNull();
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(farinha - 200 * FATOR_DA_BASE, 6);
    expect(screen.queryByRole('button', { name: /Histórico/ })).toBeNull();
  });

  it('preparo pronto no estoque: a etapa aparece "Pronto no Estoque" e, quando a montagem começa, avisa que foi descontado dos Preparos Prontos', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, TUDO);
    const preparo = await repos.preparos.salvar({ nome: 'Base doce pronta', unidade: 'g', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
    await repos.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 1000, chaveDaOperacao: 'base-pronta' });
    const pedido = await pedidoDeLimao(repos, 1);
    for (const bloco of [ETAPA.creme, ETAPA.merengue]) {
      await repos.tarefas.comecarEtapa({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, bloco });
      await repos.tarefas.concluirEtapa({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, bloco });
    }
    const { u } = await abrirNoAdm(`/adm/cozinha?pedido=${pedido.id}`, repos);
    await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
    expect(within(etapa(BASE)).getByText('Pronto no Estoque: Base doce pronta')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByText('Será Descontado dos Preparos Prontos quando a Etapa Seguinte Começar.')).toBeInTheDocument();
    expect(within(etapa(BASE)).queryByRole('button', { name: `Começar: ${BASE}` })).toBeNull();

    await u.click(within(etapa(MONTAGEM)).getByRole('button', { name: `Começar: ${MONTAGEM}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${MONTAGEM}` }));
    expect(janela.getByText('Os Preparos Prontos da Lista Serão Descontados dos Preparos Prontos.')).toBeInTheDocument();
    await u.click(janela.getByRole('button', { name: 'Começar' }));
    expect(await screen.findByText('Etapa Começada. Estoque Baixado. Este Preparo Foi Descontado dos Preparos Prontos.')).toBeInTheDocument();
    expect(within(etapa(MONTAGEM)).getByText('Este Preparo Foi Descontado dos Preparos Prontos.')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByText('Este Preparo Foi Descontado dos Preparos Prontos.')).toBeInTheDocument();

    await u.click(within(etapa(MONTAGEM)).getByRole('button', { name: `Concluir: ${MONTAGEM}` }));
    await u.click(within(await screen.findByRole('dialog', { name: `Concluir: ${MONTAGEM}` })).getByRole('button', { name: 'Concluir Etapa' }));
    expect(await screen.findByText('Pedido Pronto na Cozinha.')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))!.situacaoDaEntrega).toBe('Pronto');
  });

  it('sem saldo: avisa, nada é baixado e deixa decidir; no ADM há o atalho para registrar a entrada; cancelar depois da baixa pede quanto volta', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1);
    const { u } = await abrirNoAdm(`/adm/cozinha?pedido=${pedido.id}`, repos);
    await u.click(await screen.findByRole('button', { name: `Começar: ${BASE}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` }));
    expect(janela.getByText('Não Há Saldo Suficiente no Estoque.')).toBeInTheDocument();
    expect(janela.getByRole('link', { name: 'Registrar Entrada Primeiro' })).toBeInTheDocument();
    expect(await repos.tarefas.listar()).toEqual([]);
    await abastecer(repos, { 'Farinha de trigo': 50 });
    await u.click(janela.getByRole('button', { name: 'Prosseguir Baixando o que Existe' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa Começada.');
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(0, 9);

    await u.click(within(etapa(BASE)).getByRole('button', { name: `Cancelar: ${BASE}` }));
    const cancelar = within(await screen.findByRole('dialog', { name: `Cancelar: ${BASE}` }));
    await u.click(cancelar.getByRole('button', { name: 'Cancelar Etapa' }));
    expect(await cancelar.findByText('Informe o Nome de Quem Está Cancelando.')).toBeInTheDocument();
    await u.type(cancelar.getByLabelText(/Volta ao Estoque: Farinha de trigo/), '0,05');
    await u.type(cancelar.getByLabelText('Responsável pelo Cancelamento'), 'Bia');
    await u.click(cancelar.getByRole('button', { name: 'Cancelar Etapa' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa Cancelada. Ela Volta para Fazer.');
    expect(await saldoEmGramas(repos, 'Farinha de trigo')).toBeCloseTo(50, 9);
    expect(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` })).toBeInTheDocument();
  });
});

describe('tela própria da cozinha (/cozinha)', () => {
  async function preparar() {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: SENHA });
    await abastecer(repos, TUDO);
    const pedido = await pedidoDeLimao(repos, 2);
    return { repos, pedido };
  }
  async function entrar(u: ReturnType<typeof userEvent.setup>) {
    await u.type(await screen.findByLabelText('E-mail'), 'cozinha@equipe.com');
    await u.type(screen.getByLabelText('Senha'), SENHA);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
  }

  it('entra pela página única e volta para cá, sem nada do ADM: só as comandas, com botões grandes; o que é feito fica com o nome da conta', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/cozinha', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Áreas da Administração' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    await u.click(await screen.findByRole('button', { name: /Abrir a Comanda do Pedido/ }));
    expect(await screen.findByRole('heading', { name: `Comanda #${String(pedido.numero).padStart(4, '0')}`, level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/R\$/)).toBeNull();
    // sem o histórico do ADM; com o "começar tudo" das etapas que dá para fazer agora
    expect(screen.queryByRole('button', { name: /Histórico/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Começar Tudo o que Dá Agora (3)' }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar Tudo: ${LIMAO.nome}` }));
    expect(janela.queryByRole('link', { name: 'Registrar Entrada Primeiro' })).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Começar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapas Começadas. Estoque Baixado.');
    const tarefas = await repos.tarefas.listar();
    expect(tarefas.map((t) => [t.etapa, t.unidades, t.estado])).toEqual([
      [BASE, 2, 'Em Andamento'],
      ['Creme de limão', 2, 'Em Andamento'],
      ['Merengue', 2, 'Em Andamento'],
    ]);
    expect(tarefas[0].historico.at(-1)?.responsavel).toBe('Cozinha Central');
  });

  it('a conta da cozinha que entra pelo ADM vai para a tela própria; o administrador continua no ADM', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const tela = renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Áreas da Administração' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    tela.unmount();

    renderizarApp('/adm/pedidos', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Todos os Pedidos', level: 1 })).toBeInTheDocument();
  });
});

describe('Responsável de cada etapa e "Concluir Comanda" (15/10/2026)', () => {
  const combo = (nome: string) => within(etapa(nome)).getByRole('combobox', { name: `Responsável: ${nome}` });

  it('escolhe o responsável da etapa entre as pessoas ativas da equipe; fica guardado, passa para a tarefa e não começa nem conclui nada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, TUDO);
    const bia = await repos.equipeDaCozinha.salvar({ nome: 'Bia Lima', funcao: 'Confeiteira' });
    const caio = await repos.equipeDaCozinha.salvar({ nome: 'Caio Reis', funcao: 'Auxiliar' });
    await repos.equipeDaCozinha.salvar({ nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false });
    const pedido = await pedidoDeLimao(repos, 1);
    const { u, unmount } = await abrirNoAdm(`/adm/cozinha?pedido=${pedido.id}`, repos);
    await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });

    // só quem está ativo na equipe; a etapa começa sem responsável
    await waitFor(() => expect([...(combo(BASE) as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Sem Responsável', 'Bia Lima · Confeiteira', 'Caio Reis · Auxiliar']));
    expect(combo(BASE)).toHaveValue('');
    await u.selectOptions(combo(BASE), bia.id);
    await waitFor(() => expect(combo(BASE)).toHaveValue(bia.id));
    // nada começou nem mudou nas outras etapas
    expect(await repos.tarefas.listar()).toEqual([]);
    expect(combo('Creme de limão')).toHaveValue('');
    expect(within(etapa(BASE)).getByText('A Fazer')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` })).toBeInTheDocument();

    // guardado: abrindo de novo (outro aparelho lê o mesmo banco), o nome continua lá
    unmount();
    const tela = { u: userEvent.setup(), ...renderizarApp(`/adm/cozinha?pedido=${pedido.id}`, { repositorios: repos }) };
    await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
    await waitFor(() => expect(combo(BASE)).toHaveValue(bia.id));

    // começar a etapa: a tarefa nasce com o responsável escolhido
    await tela.u.click(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` }));
    await tela.u.click(within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` })).getByRole('button', { name: 'Começar' }));
    await waitFor(async () => expect((await repos.tarefas.listar()).map((t) => [t.etapa, t.estado, t.responsavelId])).toEqual([[BASE, 'Em Andamento', bia.id]]));

    // trocar e tirar o responsável só muda o responsável (a etapa continua em andamento)
    await tela.u.selectOptions(combo(BASE), caio.id);
    await waitFor(async () => expect((await repos.tarefas.listar()).map((t) => [t.estado, t.responsavelId])).toEqual([['Em Andamento', caio.id]]));
    await tela.u.selectOptions(combo(BASE), '');
    await waitFor(async () => expect((await repos.tarefas.listar()).map((t) => [t.estado, t.responsavelId])).toEqual([['Em Andamento', undefined]]));
    expect(combo(BASE)).toHaveValue('');
  });

  it('a Ordem de Produção mostra, no bloco de cada produto, as etapas com o responsável de cada uma', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const bia = await repos.equipeDaCozinha.salvar({ nome: 'Bia Lima', funcao: 'Confeiteira' });
    const pedido = await pedidoDeLimao(repos, 1);
    await repos.tarefas.atribuirEtapa({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base, membroId: bia.id });
    const { u } = await abrirNoAdm('/adm/producao', repos);
    await u.click(await screen.findByRole('button', { name: `Abrir o Pedido #${String(pedido.numero).padStart(4, '0')}` }));
    const bloco = within(await screen.findByRole('region', { name: `Produto: ${LIMAO.nome} 1 Unidade` }));
    const etapas = within(bloco.getByRole('list', { name: `Etapas de Produção: ${LIMAO.nome}` }));
    expect(etapas.getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual([BASE, 'Creme de limão', 'Merengue', MONTAGEM]);
    expect(etapas.getByRole('listitem', { name: BASE })).toHaveTextContent('Responsável: Bia Lima');
    expect(etapas.getByRole('listitem', { name: 'Merengue' })).toHaveTextContent('Sem Responsável');
  });

  it('"Concluir Comanda" sem saldo: avisa antes o que falta e só segue com a decisão; nada é baixado ao voltar', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1);
    const { u } = await abrirNoAdm(`/adm/cozinha?pedido=${pedido.id}`, repos);
    await u.click(await screen.findByRole('button', { name: 'Concluir Comanda' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Concluir Comanda' }));
    expect(janela.getByText('Não Há Saldo Suficiente no Estoque para Concluir a Comanda.')).toBeInTheDocument();
    expect(janela.getByText(/^Falta: .*Farinha de trigo \(faltam/)).toBeInTheDocument();
    expect(janela.getByRole('link', { name: 'Registrar Entrada Primeiro' })).toBeInTheDocument();
    // não há como concluir "sem querer": o botão é a decisão de seguir baixando o que existe
    expect(janela.queryByRole('button', { name: 'Concluir Comanda' })).toBeNull();
    expect(janela.getByRole('button', { name: 'Prosseguir Baixando o que Existe' })).toBeInTheDocument();
    await u.click(janela.getByRole('button', { name: 'Voltar' }));
    expect(await repos.tarefas.listar()).toEqual([]);
    expect(await consumos(repos)).toHaveLength(0);
  });
});
