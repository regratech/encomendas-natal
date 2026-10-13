import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { numeroDoPedido } from '@/dominio/pedidos';
import { ETAPA, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const BASE = 'Base doce assada 25cm';

describe('ADM: cancelar e reabrir o pedido', () => {
  it('"Cancelar Pedido" pede confirmação (com motivo opcional); cancelado, o detalhe mostra a marca e trava as situações; "Reabrir Pedido" volta ao que era', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1);
    const { u } = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);

    await u.click(await screen.findByRole('button', { name: 'Cancelar Pedido' }));
    let janela = within(await screen.findByRole('dialog', { name: `Cancelar O Pedido ${numeroDoPedido(pedido.numero)}?` }));
    // voltar não cancela
    await u.click(janela.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repos.pedidos.obter(pedido.id))!.cancelamento).toBeUndefined();

    await u.click(screen.getByRole('button', { name: 'Cancelar Pedido' }));
    janela = within(await screen.findByRole('dialog'));
    await u.type(janela.getByLabelText('Motivo (Opcional)'), 'Cliente Desistiu');
    await u.click(janela.getByRole('button', { name: 'Cancelar Pedido' }));

    const aviso = await screen.findByText(/Pedido Cancelado Em/);
    expect(aviso.closest('[role="alert"]') ?? aviso).toHaveTextContent('Por Administrador. Motivo: Cliente Desistiu.');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cancelado');
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({
      numero: pedido.numero,
      situacaoDoPagamento: 'Confirmado',
      situacaoDaEntrega: 'Em preparação',
      cancelamento: { motivo: 'Cliente Desistiu', por: 'Administrador', em: expect.any(String) },
    });
    expect(screen.getByLabelText('Situação Do Pagamento')).toBeDisabled();
    expect(screen.getByLabelText('Situação Da Entrega')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Atribuir Entrega' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Cancelar Pedido' })).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Reabrir Pedido' }));
    await waitFor(() => expect(screen.queryByText(/Pedido Cancelado Em/)).toBeNull());
    expect(screen.getByLabelText('Situação Do Pagamento')).toBeEnabled();
    expect(screen.getByLabelText('Situação Da Entrega')).toHaveValue('Em preparação');
    expect((await repos.pedidos.obter(pedido.id))!.cancelamento).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Cancelar Pedido' })).toBeInTheDocument();
  });

  it('o pedido já entregue não tem "Cancelar Pedido"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const entregue = await pedidoDeLimao(repos, 1, { situacaoDaEntrega: 'Entregue' });
    await abrirNoAdm(`/adm/pedidos/${entregue.id}`, repos);
    expect(await screen.findByLabelText('Situação Da Entrega')).toHaveValue('Entregue');
    expect(screen.queryByRole('button', { name: 'Cancelar Pedido' })).toBeNull();
  });

  it('Todos Os Pedidos: a pílula "Cancelados" conta e filtra; em "Todos" o cancelado aparece com a marca; nos grupos, não; o lote pula com o motivo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const ativo = await pedidoDeLimao(repos, 1);
    const cancelado = await pedidoDeLimao(repos, 1);
    await repos.pedidos.cancelar(cancelado.id);
    const { u } = await abrirNoAdm('/adm/pedidos', repos);

    const grupo = within(await screen.findByRole('group', { name: 'Grupos De Pedidos' }));
    const pilula = (nome: string) => grupo.getByRole('button', { name: new RegExp(`^${nome}`) });
    const cartao = (n: number) => screen.queryByRole('checkbox', { name: `Selecionar Pedido ${numeroDoPedido(n)}` })?.closest('li') ?? null;
    expect(pilula('Cancelados')).toHaveTextContent('Cancelados1');
    expect(pilula('Todos')).toHaveTextContent('Todos2');
    expect(pilula('Pagamento Feito')).toHaveTextContent('Pagamento Feito1');
    expect(within(cartao(cancelado.numero)!).getByText('Cancelado')).toBeInTheDocument();
    expect(within(cartao(ativo.numero)!).queryByText('Cancelado')).toBeNull();

    await u.click(pilula('Pagamento Feito'));
    await waitFor(() => expect(cartao(cancelado.numero)).toBeNull());
    expect(cartao(ativo.numero)).not.toBeNull();
    await u.click(pilula('Cancelados'));
    await waitFor(() => expect(cartao(ativo.numero)).toBeNull());
    expect(cartao(cancelado.numero)).not.toBeNull();

    // em lote, o cancelado fica como está, com o motivo
    await u.click(screen.getByRole('checkbox', { name: `Selecionar Pedido ${numeroDoPedido(cancelado.numero)}` }));
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));
    const lote = within(await screen.findByRole('dialog'));
    await u.selectOptions(lote.getByRole('combobox'), 'Pronto');
    await u.click(lote.getByRole('button', { name: /Aplicar|Confirmar|Mudar/ }));
    expect(await lote.findByText(/O Pedido Está Cancelado\./)).toBeInTheDocument();
    expect((await repos.pedidos.obter(cancelado.id))!.situacaoDaEntrega).toBe('Em preparação');
  });

  it('o pedido cancelado some do quadro de Entregas', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const fica = await pedidoDeLimao(repos, 1, { dados: { nomeCompleto: 'Bruno Fica', email: 'b@ex.com', whatsapp: '(11) 98765-4321' } });
    const sai = await pedidoDeLimao(repos, 1, { dados: { nomeCompleto: 'Carla Sai', email: 'c@ex.com', whatsapp: '(11) 98765-4321' } });
    await repos.pedidos.cancelar(sai.id);
    await abrirNoAdm('/adm/entregas', repos);
    expect(await screen.findByText('Bruno Fica')).toBeInTheDocument();
    expect(screen.queryByText('Carla Sai')).toBeNull();
    expect(fica.numero).not.toBe(sai.numero);
  });

  it('concluir a última tarefa leva o pedido a "Pronto", e o detalhe diz que foi a produção', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1);
    const [tarefa] = await repos.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }], liberar: true });
    await repos.tarefas.iniciar(tarefa.id, { seFaltar: 'baixar-o-que-existe' });
    await repos.tarefas.concluir(tarefa.id);
    await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    expect(await screen.findByLabelText('Situação Da Entrega')).toHaveValue('Pronto');
    expect(screen.getByText(/Pela Produção \(Todas As Tarefas Concluídas\)\./)).toHaveTextContent(/^Pronto Em /);
  });
});

describe('tarefas de um pedido cancelado', () => {
  it('Cozinha: a tarefa em curso ganha a marca "Pedido Cancelado" e não tem "Iniciar"; reabrir o pedido devolve o botão', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1);
    await repos.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }], liberar: true });
    await repos.pedidos.cancelar(pedido.id);
    const nome = `${BASE}, Pedido #${pedido.numero}`;
    const tela = await abrirNoAdm('/adm/cozinha', repos);
    const cartao = within(await screen.findByRole('listitem', { name: nome }));
    expect(cartao.getAllByText('Pedido Cancelado').length).toBeGreaterThan(0);
    expect(cartao.queryByRole('button', { name: `Iniciar: ${nome}` })).toBeNull();
    expect(cartao.getByRole('button', { name: `Cancelar: ${nome}` })).toBeInTheDocument();
    tela.unmount();

    await repos.pedidos.reabrir(pedido.id);
    renderizarApp('/adm/cozinha', { repositorios: repos });
    const reaberto = within(await screen.findByRole('listitem', { name: nome }));
    expect(reaberto.queryByText('Pedido Cancelado')).toBeNull();
    expect(reaberto.getByRole('button', { name: `Iniciar: ${nome}` })).toBeInTheDocument();
  });

  it('Produção, Por Pedido: o cancelado com tarefa em curso continua na lista com a marca, sem "Liberar" nem tarefa nova; sem tarefa em curso, some', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const comTarefa = await pedidoDeLimao(repos, 1);
    const semTarefa = await pedidoDeLimao(repos, 1);
    await repos.tarefas.planejar({ pedidoId: comTarefa.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }] });
    await repos.pedidos.cancelar(comTarefa.id);
    await repos.pedidos.cancelar(semTarefa.id);
    const { u } = await abrirNoAdm('/adm/producao?visao=pedidos', repos);

    const lista = await screen.findByRole('list', { name: 'Pedidos Em Produção' });
    const cartoes = within(lista).getAllByRole('listitem');
    expect(cartoes.map((c) => c.getAttribute('aria-label'))).toEqual([`Pedido #${comTarefa.numero}`]);
    expect(cartoes[0]).toHaveTextContent('Pedido Cancelado');

    await u.click(screen.getByRole('button', { name: `Abrir Pedido #${comTarefa.numero}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Pedido #${comTarefa.numero}` }));
    const tarefas = within(janela.getByRole('list', { name: `Tarefas: ${LIMAO.nome}` })).getAllByRole('listitem');
    expect(tarefas[0]).toHaveTextContent('Pedido Cancelado');
    expect(janela.queryByRole('button', { name: `Liberar: ${BASE}` })).toBeNull();
    expect(janela.getByRole('button', { name: `Cancelar Tarefa: ${BASE}` })).toBeInTheDocument();
    expect(janela.queryByRole('button', { name: 'Criar Tarefas' })).toBeNull();

    // a soma da produção não conta o pedido cancelado
    await u.click(janela.getByRole('button', { name: 'Fechar Pedido' }));
    await u.click(screen.getByRole('button', { name: 'Total Por Produto' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Pedidos Em Produção' })).toBeNull());
    expect(screen.queryByText(/Unidade.* · \d+ Pedido/)).toBeNull();
  });
});

describe('cliente: pedido cancelado', () => {
  it('"Meus Pedidos", a página do pedido e "Acompanhar" mostram "Pedido Cancelado", sem pagamento nem andamento', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const pedido = await pedidoDeLimao(repos, 1, { contaId: conta.id });
    await repos.pedidos.cancelar(pedido.id, { motivo: 'Interno' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);

    const lista = renderizarApp('/meus-pedidos', { repositorios: repos });
    expect(await screen.findByText('Pedido Cancelado')).toBeInTheDocument();
    expect(screen.getByText(numeroDoPedido(pedido.numero))).toBeInTheDocument();
    expect(screen.queryByText(/Em Andamento/)).toBeNull();
    expect(screen.queryByText(/Pagamento Confirmado/)).toBeNull();
    lista.unmount();

    const pagina = renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido Cancelado')).toBeInTheDocument();
    expect(screen.getByText('Este Pedido Foi Cancelado.')).toBeInTheDocument();
    expect(screen.queryByText(/Em Andamento/)).toBeNull();
    // o motivo é do buffet: o cliente não lê
    expect(screen.queryByText(/Interno/)).toBeNull();
    pagina.unmount();

    renderizarApp(`/acompanhar/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pedido Cancelado')).toBeInTheDocument();
    expect(screen.getByText('Este Pedido Foi Cancelado.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entrega' })).toBeNull();
  });
});
