import { describe, expect, it } from 'vitest';
import { MENSAGEM_PEDIDO_CANCELADO, MENSAGEM_PEDIDO_JA_ENTREGUE, MENSAGEM_PEDIDO_NA_LIXEIRA, MENSAGEM_PEDIDO_NAO_ENCONTRADO } from '@/dominio/pedidos';
import { produtosDaProducao } from '@/dominio/producao';
import { relatorio } from '@/dominio/relatorio';
import { abastecer, ETAPA, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { criarRepositoriosLocais, ErroDeAcesso, type Repositorios } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novos = () => criarRepositoriosLocais(memoria());
const CHEIO = Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000]));
const planejar = (r: Repositorios, pedidoId: string, blocos: number[], unidades = 1) =>
  r.tarefas.planejar({ pedidoId, produtoId: LIMAO.produtoId, etapas: blocos.map((bloco) => ({ bloco, unidades })), liberar: true });
const entrega = async (r: Repositorios, id: string) => (await r.pedidos.obter(id))!.situacaoDaEntrega;
/** Inicia (aceitando a falta, que aqui não importa) e conclui. */
async function fazer(r: Repositorios, tarefaId: string) {
  await r.tarefas.iniciar(tarefaId, { seFaltar: 'baixar-o-que-existe' });
  return r.tarefas.concluir(tarefaId);
}

// Regra de 14/10/2026 (a cozinha decide o que fazer, o pedido chega inteiro): o pedido fica pronto quando a montagem de
// cada produto está concluída em todas as unidades e nada do pedido está em curso. Concluir só a base não basta mais.
describe('pedido pronto pela cozinha (a montagem concluída e nada em curso)', () => {
  it('só passa a "Pronto" quando a montagem é concluída; fica registrado quando; repetir não muda nada', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const pedido = await pedidoDeLimao(r, 1);
    const [base, creme, montagem] = await planejar(r, pedido.id, [ETAPA.base, ETAPA.creme, ETAPA.montagem]);
    await fazer(r, base.id);
    await fazer(r, creme.id);
    expect(await entrega(r, pedido.id)).toBe('Em preparação');
    expect((await r.pedidos.obter(pedido.id))!.prontoPelaProducao).toBeUndefined();
    await fazer(r, montagem.id);
    const pronto = (await r.pedidos.obter(pedido.id))!;
    expect(pronto.situacaoDaEntrega).toBe('Pronto');
    expect(pronto.prontoPelaProducao?.em).toEqual(expect.any(String));
    expect(pronto.situacaoDoPagamento).toBe('Confirmado');
    // concluir de novo (recarregar, clicar duas vezes) devolve a tarefa e não regrava o pedido
    await r.tarefas.concluir(montagem.id);
    expect(await r.pedidos.obter(pedido.id)).toEqual(pronto);
  });

  it('tarefa cancelada não conta: com a montagem concluída o pedido fica pronto; só com canceladas, não', async () => {
    const r = novos();
    const a = await pedidoDeLimao(r, 1);
    const [montagem, creme] = await planejar(r, a.id, [ETAPA.montagem, ETAPA.creme]);
    await r.tarefas.cancelar(creme.id);
    await fazer(r, montagem.id);
    expect(await entrega(r, a.id)).toBe('Pronto');

    const b = await pedidoDeLimao(r, 1);
    const [unica] = await planejar(r, b.id, [ETAPA.base]);
    await r.tarefas.cancelar(unica.id);
    expect(await entrega(r, b.id)).toBe('Em preparação');
  });

  it('nunca volta um pedido que já passou de Pronto, nem mexe em outro pedido', async () => {
    const r = novos();
    const adiantado = await pedidoDeLimao(r, 1);
    const outro = await pedidoDeLimao(r, 1);
    const [t] = await planejar(r, adiantado.id, [ETAPA.base]);
    await r.pedidos.mudarEmLote({ ids: [adiantado.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    await r.tarefas.iniciar(t.id, { seFaltar: 'baixar-o-que-existe' });
    await r.tarefas.concluir(t.id);
    expect(await entrega(r, adiantado.id)).toBe('Em transporte');
    expect((await r.pedidos.obter(adiantado.id))!.prontoPelaProducao).toBeUndefined();
    expect(await entrega(r, outro.id)).toBe('Em preparação');
  });

  it('sem o pagamento confirmado o pedido não anda (a regra de sempre da entrega)', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 1);
    const [t] = await planejar(r, pedido.id, [ETAPA.base]);
    await r.tarefas.iniciar(t.id, { seFaltar: 'baixar-o-que-existe' });
    await r.pedidos.mudarEmLote({ ids: [pedido.id], campo: 'situacaoDoPagamento', valor: 'Em análise' });
    await r.tarefas.concluir(t.id);
    expect(await entrega(r, pedido.id)).toBe('Em preparação');
  });
});

describe('cancelar e reabrir o pedido', () => {
  it('cancela com motivo e quem, mantém o número e as situações; repetir não troca o registro; reabrir volta ao que era', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 2);
    const guardado = (await r.pedidos.obter(pedido.id))!;
    const cancelado = await r.pedidos.cancelar(pedido.id, { motivo: '  Cliente   Desistiu ', por: ' Ana ' });
    expect(cancelado.cancelamento).toEqual({ em: expect.any(String), motivo: 'Cliente Desistiu', por: 'Ana' });
    expect(cancelado).toMatchObject({ numero: pedido.numero, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(await r.pedidos.cancelar(pedido.id, { motivo: 'Outro' })).toEqual(cancelado);
    expect((await r.pedidos.listar()).map((p) => p.id)).toContain(pedido.id);

    const reaberto = await r.pedidos.reabrir(pedido.id);
    expect(reaberto.cancelamento).toBeUndefined();
    expect(await r.pedidos.obter(pedido.id)).toEqual(guardado);
    await r.pedidos.reabrir(pedido.id);
    expect(await r.pedidos.obter(pedido.id)).toEqual(guardado);
    // sem motivo nem nome, guarda só quando
    expect((await r.pedidos.cancelar(pedido.id)).cancelamento).toEqual({ em: expect.any(String) });
  });

  it('recusa o que não existe, o que está na lixeira e o que já foi entregue', async () => {
    const r = novos();
    await expect(r.pedidos.cancelar('nao-existe')).rejects.toThrow(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
    await expect(r.pedidos.reabrir('nao-existe')).rejects.toBeInstanceOf(ErroDeAcesso);
    const naLixeira = await pedidoDeLimao(r, 1);
    await r.pedidos.excluir(naLixeira.id);
    await expect(r.pedidos.cancelar(naLixeira.id)).rejects.toThrow(MENSAGEM_PEDIDO_NA_LIXEIRA);
    const entregue = await pedidoDeLimao(r, 1, { situacaoDaEntrega: 'Entregue' });
    await expect(r.pedidos.cancelar(entregue.id)).rejects.toThrow(MENSAGEM_PEDIDO_JA_ENTREGUE);
  });

  it('cancelado não muda de situação: o lote pula com o motivo, salvar recusa e não apaga o cancelamento', async () => {
    const r = novos();
    const cancelado = await pedidoDeLimao(r, 1);
    const ativo = await pedidoDeLimao(r, 1);
    await r.pedidos.cancelar(cancelado.id);
    const lote = await r.pedidos.mudarEmLote({ ids: [cancelado.id, ativo.id], campo: 'situacaoDaEntrega', valor: 'Pronto' });
    expect(lote.map((x) => [x.alterado, x.motivo])).toEqual([[false, MENSAGEM_PEDIDO_CANCELADO], [true, undefined]]);
    expect((await r.pedidos.mudarEmLote({ ids: [cancelado.id], campo: 'situacaoDoPagamento', valor: 'Em análise' }))[0]).toMatchObject({ alterado: false, motivo: MENSAGEM_PEDIDO_CANCELADO });
    await expect(r.pedidos.salvar({ ...cancelado, situacaoDaEntrega: 'Pronto' })).rejects.toThrow(MENSAGEM_PEDIDO_CANCELADO);
    await expect(r.pedidos.salvar({ ...cancelado, situacaoDoPagamento: 'Em análise' })).rejects.toThrow(MENSAGEM_PEDIDO_CANCELADO);
    // uma tela que ainda tinha o pedido de antes do cancelamento salva outra coisa: o cancelamento fica
    await r.pedidos.salvar({ ...cancelado, observacoes: 'Sem Castanhas' });
    expect(await r.pedidos.obter(cancelado.id)).toMatchObject({ observacoes: 'Sem Castanhas', situacaoDaEntrega: 'Em preparação', cancelamento: { em: expect.any(String) } });
    await expect(r.pedidos.atribuirEntrega(cancelado.id, { modalidade: 'aplicativo', aplicativo: 'Uber' })).rejects.toThrow(MENSAGEM_PEDIDO_CANCELADO);
  });

  it('sai da produção (e volta ao reabrir), do relatório de vendas e do painel do entregador', async () => {
    const r = novos();
    const fica = await pedidoDeLimao(r, 1);
    const sai = await pedidoDeLimao(r, 2, { situacaoDaEntrega: 'Em transporte', entrega: { tipo: 'entrega' } });
    const joao = await r.usuarios.salvar({ nome: 'João', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' });
    await r.pedidos.atribuirEntrega(sai.id, { modalidade: 'entregador', entregadorId: joao.id });
    const painel = async () => JSON.stringify(await r.entregador.painel(joao.id));
    expect(await painel()).toContain(`"numero":${sai.numero}`);
    expect(produtosDaProducao(await r.pedidos.listar())[0]).toMatchObject({ unidades: 3, pedidos: 2 });

    await r.pedidos.cancelar(sai.id);
    expect(produtosDaProducao(await r.pedidos.listar())[0]).toMatchObject({ unidades: 1, pedidos: 1 });
    expect(await painel()).not.toContain(`"numero":${sai.numero}`);
    await expect(r.entregador.marcarComoEntregue(joao.id, sai.id)).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(await entrega(r, sai.id)).toBe('Em transporte');
    const hoje = new Date();
    const dia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    expect(relatorio(await r.pedidos.listar(), dia, dia).totalVendido).toBe(fica.total);

    await r.pedidos.reabrir(sai.id);
    expect(produtosDaProducao(await r.pedidos.listar())[0]).toMatchObject({ unidades: 3, pedidos: 2 });
    expect(await painel()).toContain(`"numero":${sai.numero}`);
  });

  it('tarefas do pedido cancelado: ganham a marca, não são liberadas nem iniciadas, nada volta ao estoque sozinho; reabrir tira a marca', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const pedido = await pedidoDeLimao(r, 1);
    const [planejada] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.creme, unidades: 1 }] });
    const [liberada, emAndamento] = await planejar(r, pedido.id, [ETAPA.merengue, ETAPA.base]);
    await r.tarefas.iniciar(emAndamento.id);
    const movimentacoes = (await r.estoque.movimentacoes()).length;
    expect(movimentacoes).toBeGreaterThan(0);

    await r.pedidos.cancelar(pedido.id);
    const quadro = await r.tarefas.listar();
    expect(quadro.map((t) => [t.estado, t.pedido.situacao])).toEqual([['Planejada', 'cancelado'], ['Liberada', 'cancelado'], ['Em Andamento', 'cancelado']]);
    expect((await r.estoque.movimentacoes()).length).toBe(movimentacoes);
    await expect(r.tarefas.liberar(planejada.id)).rejects.toThrow('O pedido desta tarefa está cancelado.');
    await expect(r.tarefas.iniciar(liberada.id)).rejects.toThrow('O pedido desta tarefa está cancelado.');
    await expect(r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.montagem, unidades: 1 }] })).rejects.toBeInstanceOf(ErroDeAcesso);
    // a tarefa já iniciada continua pedindo o cancelamento com devolução de sempre
    await expect(r.tarefas.cancelar(emAndamento.id, {})).rejects.toBeInstanceOf(ErroDeAcesso);
    // concluir o que estava em andamento não leva um pedido cancelado a Pronto
    await r.tarefas.cancelar(planejada.id);
    await r.tarefas.cancelar(liberada.id);
    await r.tarefas.concluir(emAndamento.id);
    expect(await entrega(r, pedido.id)).toBe('Em preparação');

    await r.pedidos.reabrir(pedido.id);
    expect((await r.tarefas.listar()).every((t) => t.pedido.situacao === 'em-producao')).toBe(true);
  });
});
