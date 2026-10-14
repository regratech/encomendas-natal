import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abastecer, ETAPA, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';

const BASE = 'Base doce assada 25cm';
const CREME = 'Creme de limão';

describe('ADM: Produção, visão Por Pedido', () => {
  it('cada pedido fica separado, com a composição dele; o total por produto continua na outra visão', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const a = await pedidoDeLimao(repos, 1);
    const b = await pedidoDeLimao(repos, 3);
    await pedidoDeLimao(repos, 5, { situacaoDoPagamento: 'Em análise', situacaoDaEntrega: 'A preparar' }); // fora da produção
    const { u } = await abrirNoAdm('/adm/producao', repos);

    // a visão de sempre: a demanda somada
    const produtos = await screen.findByRole('list', { name: 'Produtos' });
    expect(within(produtos).getByText('4 Unidades · 2 Pedidos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Total por Produto' })).toHaveAttribute('aria-pressed', 'true');

    await u.click(screen.getByRole('button', { name: 'Por Pedido' }));
    const lista = await screen.findByRole('list', { name: 'Pedidos em Produção' });
    const cartoes = within(lista).getAllByRole('listitem');
    expect(cartoes.map((c) => c.getAttribute('aria-label'))).toEqual([`Pedido #${a.numero}`, `Pedido #${b.numero}`]);
    expect(cartoes[0]).toHaveTextContent('1 Unidade · Torta de Limão com Merengue Tostado - 20cm');
    expect(cartoes[1]).toHaveTextContent('3 Unidades · Torta de Limão com Merengue Tostado - 20cm');
    expect(cartoes[1]).toHaveTextContent('Sem Tarefas');

    // abrir o pedido mostra as etapas da receita daquele pedido
    await u.click(screen.getByRole('button', { name: `Abrir Pedido #${b.numero}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Pedido #${b.numero}` }));
    const etapas = within(janela.getByRole('list', { name: `Etapas: ${LIMAO.nome}` })).getAllByRole('listitem');
    expect(etapas.map((e) => e.querySelector('p')?.textContent)).toEqual(['Torta de limão com merengue tostadoMontagem', BASE, CREME, 'Merengue']);
    expect(etapas[1]).toHaveTextContent('Por Unidade: 233,3 g · Em Tarefas: 0 de 3');
    expect(janela.getByRole('button', { name: 'Criar Tarefas' })).toBeDisabled();
  });

  it('escolhe três massas e dois recheios, cria as tarefas do pedido e libera para a cozinha', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 3);
    const { u } = await abrirNoAdm('/adm/producao?visao=pedidos', repos);
    await u.click(await screen.findByRole('button', { name: `Abrir Pedido #${pedido.numero}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Pedido #${pedido.numero}` }));

    for (let i = 0; i < 3; i++) await u.click(janela.getByRole('button', { name: `Aumentar ${BASE}` }));
    expect(janela.getByRole('button', { name: `Aumentar ${BASE}` })).toBeDisabled(); // não passa do que o pedido tem
    for (let i = 0; i < 2; i++) await u.click(janela.getByRole('button', { name: `Aumentar ${CREME}` }));
    await u.click(janela.getByRole('button', { name: 'Criar Tarefas' }));

    expect(await janela.findByText('2 Tarefas Criadas.')).toBeInTheDocument();
    const tarefas = () => within(janela.getByRole('list', { name: `Tarefas: ${LIMAO.nome}` })).getAllByRole('listitem');
    expect(tarefas().map((t) => t.textContent)).toEqual([expect.stringContaining(`${BASE}Planejada3 Unidades · 700 g`), expect.stringContaining(`${CREME}Planejada2 Unidades · 1.166,7 g`)]);
    const etapas = within(janela.getByRole('list', { name: `Etapas: ${LIMAO.nome}` })).getAllByRole('listitem');
    expect(etapas[1]).toHaveTextContent('Em Tarefas: 3 de 3');
    expect(etapas[1]).toHaveTextContent('Todas em Tarefas');
    expect(etapas[2]).toHaveTextContent('Em Tarefas: 2 de 3');
    // sem estoque, a tarefa já avisa o que falta (nada foi baixado)
    expect(tarefas()[0]).toHaveTextContent('Falta no Estoque: Farinha de trigo (Faltam 0,35 kg)');
    expect(await repos.estoque.movimentacoes()).toEqual([]);

    await u.click(janela.getByRole('button', { name: `Liberar: ${BASE}` }));
    await waitFor(() => expect(tarefas()[0]).toHaveTextContent(`${BASE}Liberada`));
    await u.click(janela.getByRole('button', { name: `Cancelar Tarefa: ${CREME}` }));
    await waitFor(() => expect(tarefas()[1]).toHaveTextContent(`${CREME}Cancelada`));
    // a tarefa cancelada devolve as unidades para escolher de novo
    await waitFor(() => expect(etapas[2]).toHaveTextContent('Em Tarefas: 0 de 3'));
    expect((await repos.tarefas.listar()).map((t) => [t.pedidoId, t.bloco, t.unidades, t.estado])).toEqual([
      [pedido.id, ETAPA.base, 3, 'Liberada'],
      [pedido.id, ETAPA.creme, 2, 'Cancelada'],
    ]);
    expect(await repos.estoque.movimentacoes()).toEqual([]);

    // fechar mostra o resumo no cartão do pedido
    await u.click(janela.getByRole('button', { name: 'Fechar Pedido' }));
    expect(within(screen.getByRole('list', { name: 'Pedidos em Produção' })).getByRole('listitem')).toHaveTextContent('2 Tarefas: 1 Liberada · 1 Cancelada');
  });

  it('"Criar e Liberar para a Cozinha" já nasce liberada; com estoque, não há aviso de falta; a tela não mostra custos', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000])));
    const pedido = await pedidoDeLimao(repos, 1);
    const { u } = await abrirNoAdm('/adm/producao?visao=pedidos', repos);
    await u.click(await screen.findByRole('button', { name: `Abrir Pedido #${pedido.numero}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Pedido #${pedido.numero}` }));
    await u.click(janela.getByRole('button', { name: 'Escolher Tudo o que Resta' }));
    await u.click(janela.getByRole('button', { name: 'Criar e Liberar para a Cozinha' }));
    expect(await janela.findByText('4 Tarefas Criadas e Liberadas para a Cozinha.')).toBeInTheDocument();
    const tarefas = within(janela.getByRole('list', { name: `Tarefas: ${LIMAO.nome}` })).getAllByRole('listitem');
    expect(tarefas).toHaveLength(4);
    expect(tarefas[1]).toHaveTextContent(`${BASE}Liberada`);
    expect(tarefas[1]).not.toHaveTextContent('Falta no Estoque');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('R$');
    expect(janela.queryByRole('button', { name: 'Criar Tarefas' })).not.toBeInTheDocument(); // nada mais por escolher
  });

  it('sem pedido com pagamento confirmado, avisa', async () => {
    await abrirNoAdm('/adm/producao?visao=pedidos');
    expect(await screen.findByText('Nenhum Pedido para Produzir.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Por Pedido' })).toHaveAttribute('aria-pressed', 'true');
  });
});
