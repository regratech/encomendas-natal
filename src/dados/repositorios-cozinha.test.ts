import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { ORIGEM_ESTOQUE } from '@/dominio/compras';
import { fatorDeCorrecao } from '@/dominio/fichas';
import { produtosDaProducao } from '@/dominio/producao';
import { MENSAGEM_SEM_CONTA } from '@/dominio/tarefas';
import { abastecer, ETAPA, FATOR_DA_BASE, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao, RECEITA_DO_LIMAO, saldoEmGramas } from '../../testes/cozinha';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { criarRepositoriosLocais, ErroDeAcesso, type Repositorios } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novos = () => criarRepositoriosLocais(memoria());
const CHEIO = Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000]));
/** O que uma torta pede de cada insumo da Base doce, em gramas. */
const POR_TORTA: Record<string, number> = { 'Farinha de trigo': 200 * FATOR_DA_BASE, 'Açúcar refinado': 100 * FATOR_DA_BASE, 'Sal refinado': 1 * FATOR_DA_BASE, Ovos: 50 * FATOR_DA_BASE, 'Manteiga sem sal': 100 * FATOR_DA_BASE };
const consumos = async (r: Repositorios) => (await r.estoque.movimentacoes()).filter((m) => m.tipo === 'consumo');

async function tarefaDaBase(r: Repositorios, unidades = 1, liberar = true) {
  const pedido = await pedidoDeLimao(r, unidades);
  const [tarefa] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades }], liberar });
  return { pedido, tarefa };
}

describe('tarefas de produção: planejar por pedido', () => {
  it('três pedidos da mesma torta continuam três, cada tarefa com o seu pedido; a demanda total continua disponível', async () => {
    const r = novos();
    const pedidos = [await pedidoDeLimao(r, 1), await pedidoDeLimao(r, 1), await pedidoDeLimao(r, 1)];
    for (const p of pedidos) await r.tarefas.planejar({ pedidoId: p.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }] });
    const tarefas = await r.tarefas.listar();
    expect(tarefas.map((t) => [t.pedidoId, t.pedido.numero, t.etapa, t.unidades, t.estado])).toEqual(pedidos.map((p) => [p.id, p.numero, 'Base doce assada 25cm', 1, 'Planejada']));
    expect(new Set(tarefas.map((t) => t.id)).size).toBe(3);
    // a visão consolidada de sempre não muda com as tarefas
    expect(produtosDaProducao(await r.pedidos.listar())).toEqual([{ produtoId: LIMAO.produtoId, nome: LIMAO.nome, unidades: 3, pessoas: 0, pedidos: 3 }]);
  });

  it('seleção parcial: três massas e dois recheios de um pedido de três; não passa do que o pedido tem', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 3);
    const criadas = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 3 }, { bloco: ETAPA.creme, unidades: 2 }] });
    expect(criadas.map((t) => [t.etapa, t.unidades])).toEqual([['Base doce assada 25cm', 3], ['Creme de limão', 2]]);
    expect(criadas[0].quantidade).toBeCloseTo(3 * 400 * FATOR_DA_BASE, 6);
    await expect(r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.creme, unidades: 2 }] })).rejects.toThrow('Creme de limão: o pedido só tem 1 unidade sem tarefa.');
    await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.creme, unidades: 1 }] });
    expect(await r.tarefas.listar()).toHaveLength(3);
    // planejar não mexe no estoque
    expect(await r.estoque.movimentacoes()).toEqual([]);
  });

  it('recusa pedido sem pagamento confirmado, pedido e produto que não existem', async () => {
    const r = novos();
    const pendente = await pedidoDeLimao(r, 1, { situacaoDoPagamento: 'Em análise', situacaoDaEntrega: 'A preparar' });
    const etapas = [{ bloco: ETAPA.base, unidades: 1 }];
    const recusa = await r.tarefas.planejar({ pedidoId: pendente.id, produtoId: LIMAO.produtoId, etapas }).catch((e: unknown) => e);
    expect(recusa).toBeInstanceOf(ErroDeAcesso);
    expect((recusa as Error).message).toBe('Só entram na produção os pedidos com pagamento confirmado, fora da lixeira e ainda não entregues.');
    await expect(r.tarefas.planejar({ pedidoId: 'x', produtoId: LIMAO.produtoId, etapas })).rejects.toThrow('Pedido não encontrado.');
    await expect(r.tarefas.planejar({ pedidoId: pendente.id, produtoId: 'x', etapas })).rejects.toThrow('Produto não encontrado.');
    expect(await r.tarefas.listar()).toEqual([]);
  });
});

describe('tarefas de produção: estados no servidor', () => {
  it('Planejada → Liberada → em Andamento → Concluída, e as transições inválidas são recusadas', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const { tarefa } = await tarefaDaBase(r, 1, false);
    await expect(r.tarefas.iniciar(tarefa.id)).rejects.toThrow('A tarefa está Planejada: não pode passar para Em Andamento.');
    await expect(r.tarefas.concluir(tarefa.id)).rejects.toThrow('A tarefa está Planejada: não pode passar para Concluída.');
    expect((await r.tarefas.liberar(tarefa.id)).estado).toBe('Liberada');
    expect((await r.tarefas.recolher(tarefa.id)).estado).toBe('Planejada');
    await r.tarefas.liberar(tarefa.id);
    expect((await r.tarefas.iniciar(tarefa.id)).estado).toBe('Em Andamento');
    await expect(r.tarefas.recolher(tarefa.id)).rejects.toThrow(ErroDeAcesso);
    await expect(r.tarefas.liberar(tarefa.id)).rejects.toThrow(ErroDeAcesso);
    const concluida = await r.tarefas.concluir(tarefa.id);
    expect(concluida.estado).toBe('Concluída');
    expect(concluida.historico.map((h) => h.acao)).toEqual(['Criada', 'Liberada', 'Voltou a Planejada', 'Liberada', 'Iniciada', 'Concluída']);
    await expect(r.tarefas.cancelar(tarefa.id, { responsavel: 'Bia', devolucoes: [] })).rejects.toThrow('A tarefa está Concluída: não pode passar para Cancelada.');
    await expect(r.tarefas.iniciar('nao-existe')).rejects.toThrow('Tarefa não encontrada.');
  });

  it('cancelar antes da baixa não pede devolução e libera as unidades do pedido', async () => {
    const r = novos();
    const { pedido, tarefa } = await tarefaDaBase(r, 2);
    expect((await r.tarefas.cancelar(tarefa.id)).estado).toBe('Cancelada');
    expect(await r.estoque.movimentacoes()).toEqual([]);
    expect(await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 2 }] })).toHaveLength(1);
  });
});

describe('tarefas de produção: baixa do estoque', () => {
  it('só a tarefa iniciada baixa, na quantidade escolhida e uma vez só: repetir, recarregar e mudar de estado não baixam de novo', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const pedido = await pedidoDeLimao(r, 3);
    const [duas, uma] = [
      (await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 2 }], liberar: true }))[0],
      (await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }] }))[0],
    ];
    // planejar e liberar não baixam nada
    await r.tarefas.liberar(uma.id);
    expect(await consumos(r)).toEqual([]);

    const iniciada = await r.tarefas.iniciar(duas.id);
    expect(iniciada.baixa?.decisao).toBe('completa');
    for (const nome of INSUMOS_DA_BASE) expect(await saldoEmGramas(r, nome), nome).toBeCloseTo(5000 - 2 * POR_TORTA[nome], 6);
    const feitos = await consumos(r);
    expect(feitos).toHaveLength(5);
    expect(feitos.every((m) => m.origem === `tarefa:${duas.id}` && m.chaveDaOperacao.startsWith(`tarefa:${duas.id}:consumo:insumo:`) && m.observacao === `Pedido #${pedido.numero}: Base doce assada 25cm`)).toBe(true);
    expect(new Set(feitos.map((m) => m.chaveDaOperacao)).size).toBe(5);

    // repetir o início, ler de novo, concluir e repetir a conclusão: nenhum consumo novo
    expect(await r.tarefas.iniciar(duas.id)).toEqual(iniciada);
    await r.tarefas.listar();
    await r.tarefas.concluir(duas.id);
    await r.tarefas.concluir(duas.id);
    await expect(r.tarefas.iniciar(duas.id)).rejects.toThrow(ErroDeAcesso);
    expect(await consumos(r)).toHaveLength(5);
    for (const nome of INSUMOS_DA_BASE) expect(await saldoEmGramas(r, nome), nome).toBeCloseTo(5000 - 2 * POR_TORTA[nome], 6);
    expect(await r.estoque.conferir()).toEqual([]);
  });

  it('se a gravação da tarefa se perdeu depois da baixa, iniciar de novo não baixa outra vez', async () => {
    const armazenamento = memoria();
    const r = criarRepositoriosLocais(armazenamento);
    await abastecer(r, CHEIO);
    const { tarefa } = await tarefaDaBase(r);
    const antes = armazenamento.getItem('encomendas:tarefas-de-producao')!;
    await r.tarefas.iniciar(tarefa.id);
    armazenamento.setItem('encomendas:tarefas-de-producao', antes); // a tarefa voltou a Liberada; as movimentações ficaram
    const repetida = await r.tarefas.iniciar(tarefa.id);
    expect(repetida.baixa?.linhas.every((l) => l.faltou === 0)).toBe(true);
    expect(await consumos(r)).toHaveLength(5);
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBeCloseTo(5000 - POR_TORTA['Farinha de trigo'], 6);
  });

  it('sem saldo suficiente: avisa o que falta e não baixa nada; só segue por decisão de quem responde, sem saldo negativo', async () => {
    const r = novos();
    await abastecer(r, { ...CHEIO, 'Farinha de trigo': 50 });
    const { tarefa } = await tarefaDaBase(r);
    const [noQuadro] = await r.tarefas.listar();
    expect(noQuadro.conferencia?.linhas.find((l) => l.nome === 'Farinha de trigo')).toMatchObject({ unidade: 'kg', saldo: 0.05 });
    expect(noQuadro.conferencia?.linhas.find((l) => l.nome === 'Farinha de trigo')?.falta).toBeCloseTo((POR_TORTA['Farinha de trigo'] - 50) / 1000, 9);

    const recusa = await r.tarefas.iniciar(tarefa.id).catch((e: unknown) => e);
    expect(recusa).toBeInstanceOf(ErroDeAcesso);
    expect((recusa as Error).message).toBe('Saldo insuficiente para iniciar a tarefa: Farinha de trigo (faltam 0,067 kg).');
    expect(await consumos(r)).toEqual([]);
    expect((await r.tarefas.listar())[0].estado).toBe('Liberada');

    // 1) registrar a entrada primeiro e iniciar de novo resolve; aqui, a decisão é seguir com o que existe
    const iniciada = await r.tarefas.iniciar(tarefa.id, { seFaltar: 'baixar-o-que-existe' });
    expect(iniciada.baixa?.decisao).toBe('baixar-o-que-existe');
    const farinha = iniciada.baixa!.linhas.find((l) => l.nome === 'Farinha de trigo')!;
    expect(farinha.baixado).toBeCloseTo(0.05, 9);
    expect(farinha.faltou).toBeCloseTo((POR_TORTA['Farinha de trigo'] - 50) / 1000, 9);
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBe(0);
    expect(await saldoEmGramas(r, 'Ovos')).toBeCloseTo(5000 - POR_TORTA.Ovos, 6);
    expect(iniciada.historico.at(-1)).toMatchObject({ acao: 'Iniciada', detalhe: 'Estoque baixado com falta em 1 item, por decisão do responsável.' });
    expect(await r.estoque.conferir()).toEqual([]);
  });

  it('registrar a entrada antes resolve a falta: a tarefa inicia com a baixa completa', async () => {
    const r = novos();
    await abastecer(r, { ...CHEIO, 'Farinha de trigo': 50 });
    const { tarefa } = await tarefaDaBase(r);
    await expect(r.tarefas.iniciar(tarefa.id)).rejects.toThrow(/Saldo insuficiente/);
    await abastecer(r, { 'Farinha de trigo': 1000 });
    expect((await r.tarefas.iniciar(tarefa.id)).baixa?.decisao).toBe('completa');
  });

  it('preparo pronto em estoque é consumido no lugar dos ingredientes dele; insuficiente, aparece a falta', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const base = await r.preparos.salvar({ nome: 'Base Doce Pronta', unidade: 'g', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
    await r.estoque.lancar({ alvo: 'preparo', alvoId: base.id, tipo: 'producao', quantidade: 300, chaveDaOperacao: 'base-1' });
    const pedido = await pedidoDeLimao(r, 2);
    const [montagem] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.montagem, unidades: 1 }], liberar: true });
    const [outra] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.montagem, unidades: 1 }], liberar: true });

    const iniciada = await r.tarefas.iniciar(montagem.id);
    // saiu a base pronta (233,33 g); nenhum insumo da base foi baixado de novo
    expect((await r.preparos.listar())[0].saldo).toBeCloseTo(300 - 400 * FATOR_DA_BASE, 6);
    expect((await consumos(r)).map((m) => [m.alvo, m.alvoId])).toEqual([['preparo', base.id]]);
    for (const nome of INSUMOS_DA_BASE) expect(await saldoEmGramas(r, nome)).toBe(5000);
    expect(iniciada.baixa?.linhas.filter((l) => l.semEstoque).map((l) => l.nome)).toEqual(['Creme de limão', 'Merengue']);

    // a segunda montagem não tem base pronta que chegue: a falta aparece, para planejar a produção da base
    const doQuadro = (await r.tarefas.listar()).find((t) => t.id === outra.id)!;
    const falta = doQuadro.conferencia!.linhas.find((l) => l.alvo === 'preparo' && l.alvoId === base.id)!;
    expect(falta.falta).toBeCloseTo(400 * FATOR_DA_BASE - (300 - 400 * FATOR_DA_BASE), 6);
    await expect(r.tarefas.iniciar(outra.id)).rejects.toThrow(/Saldo insuficiente para iniciar a tarefa: Base Doce Pronta \(faltam 166,667 g\)/);
  });

  it('concluir a etapa registra o preparo pronto uma vez só; sem preparo cadastrado, recusa', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const { tarefa } = await tarefaDaBase(r);
    await r.tarefas.iniciar(tarefa.id);
    await expect(r.tarefas.concluir(tarefa.id, { preparo: { quantidade: 230 } })).rejects.toThrow('Esta etapa não tem um preparo pronto cadastrado.');
    const base = await r.preparos.salvar({ nome: 'Base Doce Pronta', unidade: 'kg', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
    expect((await r.tarefas.listar())[0].preparoDaEtapa).toEqual({ id: base.id, nome: 'Base Doce Pronta', unidade: 'kg' });
    const concluida = await r.tarefas.concluir(tarefa.id, { preparo: { quantidade: 230, unidade: 'g' } });
    expect(concluida.producaoRegistrada).toMatchObject({ preparoId: base.id, quantidade: 230, unidade: 'g' });
    await r.tarefas.concluir(tarefa.id, { preparo: { quantidade: 230, unidade: 'g' } });
    const producoes = (await r.estoque.movimentacoes({ alvo: 'preparo', alvoId: base.id })).filter((m) => m.tipo === 'producao');
    expect(producoes).toHaveLength(1);
    expect(producoes[0]).toMatchObject({ origem: `tarefa:${tarefa.id}`, chaveDaOperacao: `tarefa:${tarefa.id}:producao` });
    expect((await r.preparos.listar())[0].saldo).toBeCloseTo(0.23, 9);
  });

  it('cancelar depois da baixa: nada volta sozinho; quem cancela diz quanto volta, e fica no histórico', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const { tarefa } = await tarefaDaBase(r);
    await r.tarefas.iniciar(tarefa.id);
    const insumos = await r.insumos.listar();
    const id = (nome: string) => insumos.find((i) => i.nome === nome)!.id;
    await expect(r.tarefas.cancelar(tarefa.id)).rejects.toThrow('Informe o nome de quem está cancelando a tarefa.');
    await expect(r.tarefas.cancelar(tarefa.id, { responsavel: 'Bia' })).rejects.toThrow('Informe quanto volta ao estoque de cada item baixado (pode ser zero).');
    expect((await r.tarefas.listar())[0].estado).toBe('Em Andamento');

    // a farinha volta inteira, metade da manteiga volta, o resto foi usado (zero)
    const devolucoes = INSUMOS_DA_BASE.map((nome) => ({
      alvo: 'insumo' as const,
      alvoId: id(nome),
      quantidade: nome === 'Farinha de trigo' ? POR_TORTA[nome] : nome === 'Manteiga sem sal' ? POR_TORTA[nome] / 2 : 0,
      unidade: 'g',
    }));
    const cancelada = await r.tarefas.cancelar(tarefa.id, { responsavel: 'Bia', motivo: 'Pedido mudou', devolucoes });
    expect(cancelada.estado).toBe('Cancelada');
    expect(cancelada.devolucao).toMatchObject({ responsavel: 'Bia', motivo: 'Pedido mudou' });
    expect(cancelada.historico.at(-1)).toMatchObject({ acao: 'Cancelada', responsavel: 'Bia', detalhe: 'Voltou ao estoque: 2 itens.', motivo: 'Pedido mudou' });
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBeCloseTo(5000, 6);
    expect(await saldoEmGramas(r, 'Manteiga sem sal')).toBeCloseTo(5000 - POR_TORTA['Manteiga sem sal'] / 2, 6);
    expect(await saldoEmGramas(r, 'Ovos')).toBeCloseTo(5000 - POR_TORTA.Ovos, 6);
    const ajustes = (await r.estoque.movimentacoes()).filter((m) => m.tipo === 'ajuste');
    expect(ajustes).toHaveLength(2);
    expect(ajustes.every((m) => m.quantidade > 0 && m.responsavel === 'Bia' && m.origem === `tarefa:${tarefa.id}` && m.observacao?.startsWith('Devolução do cancelamento.'))).toBe(true);
    // repetir o cancelamento não devolve de novo
    await r.tarefas.cancelar(tarefa.id, { responsavel: 'Bia', devolucoes });
    expect((await r.estoque.movimentacoes()).filter((m) => m.tipo === 'ajuste')).toHaveLength(2);
    expect(await r.estoque.conferir()).toEqual([]);
  });

  it('a baixa que leva um insumo ao mínimo põe o alerta na lista de compras, uma vez só', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const farinha = (await r.insumos.listar()).find((i) => i.nome === 'Farinha de trigo')!;
    await r.insumos.salvar({ ...farinha, categoria: 'Secos', estoqueMinimo: 4.95 });
    expect(await r.compras.listar()).toEqual([]);
    const { tarefa } = await tarefaDaBase(r);
    await r.tarefas.iniciar(tarefa.id);
    await r.tarefas.iniciar(tarefa.id);
    const lista = await r.compras.listar();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ nome: 'Farinha de trigo' });
    expect(lista[0].partes.map((p) => p.origem)).toEqual([ORIGEM_ESTOQUE]);
  });
});

describe('equipe da cozinha e atribuição', () => {
  it('cadastra com nome e função, edita, desativa; a tarefa é atribuída a quem está na equipe', async () => {
    const r = novos();
    await expect(r.equipeDaCozinha.salvar({ nome: ' ', funcao: '' })).rejects.toThrow('Informe o nome. Informe a função.');
    const bia = await r.equipeDaCozinha.salvar({ nome: '  Bia  Lima ', funcao: 'Confeiteira' });
    expect(bia).toMatchObject({ nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true });
    const leo = await r.equipeDaCozinha.salvar({ nome: 'Léo', funcao: 'Auxiliar' });
    expect((await r.equipeDaCozinha.salvar({ id: bia.id, nome: 'Bia Lima', funcao: 'Chefe de Confeitaria' })).funcao).toBe('Chefe de Confeitaria');
    expect(await r.equipeDaCozinha.listar()).toHaveLength(2);

    await abastecer(r, CHEIO);
    const { pedido, tarefa } = await tarefaDaBase(r);
    const atribuida = await r.tarefas.atribuir(tarefa.id, bia.id);
    expect(atribuida.responsavelId).toBe(bia.id);
    expect(atribuida.historico.at(-1)).toMatchObject({ acao: 'Atribuída', responsavel: 'Bia Lima' });
    const [noQuadro] = await r.tarefas.listar();
    expect(noQuadro.responsavel).toEqual({ id: bia.id, nome: 'Bia Lima', funcao: 'Chefe de Confeitaria' });
    expect(noQuadro.pedido).toEqual({ numero: pedido.numero, situacao: 'em-producao', tipo: 'retirada' });
    // o consumo da tarefa leva o nome de quem está encarregado
    await r.tarefas.iniciar(tarefa.id);
    expect((await consumos(r)).every((m) => m.responsavel === 'Bia Lima')).toBe(true);

    await r.equipeDaCozinha.salvar({ ...leo, ativo: false });
    await expect(r.tarefas.atribuir(tarefa.id, leo.id)).rejects.toThrow('Léo não está mais na equipe.');
    await expect(r.tarefas.atribuir(tarefa.id, 'ninguem')).rejects.toThrow('Pessoa da equipe não encontrada.');
    expect((await r.tarefas.atribuir(tarefa.id, null)).responsavelId).toBeUndefined();
    await r.tarefas.concluir(tarefa.id);
    await expect(r.tarefas.atribuir(tarefa.id, bia.id)).rejects.toThrow('A tarefa está Concluída: o responsável não muda mais.');
  });

  it('o que a cozinha lê não traz cliente, preço nem custo; traz as observações do pedido', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 1, { observacoes: 'Sem castanhas' });
    await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }], liberar: true });
    const texto = JSON.stringify(await r.tarefas.listar());
    expect(texto).toContain('Sem castanhas');
    for (const proibido of ['Ana Souza Sigilosa', 'ana@ex.com', '98765', 'custo', 'preco', 'valor', 'total', 'endereco']) expect(texto.toLowerCase(), proibido).not.toContain(proibido.toLowerCase());
  });

  it('a tarefa avisa quando o pedido saiu da produção (lixeira, entregue ou apagado)', async () => {
    const r = novos();
    const { pedido } = await tarefaDaBase(r);
    await r.pedidos.excluir(pedido.id);
    expect((await r.tarefas.listar())[0].pedido.situacao).toBe('lixeira');
    await r.pedidos.apagar(pedido.id);
    expect((await r.tarefas.listar())[0].pedido).toEqual({ numero: pedido.numero, situacao: 'apagado' });
  });
});

describe('pelo servidor (chamada genérica)', () => {
  it('planejar, iniciar com falta (mesma mensagem e tipo de erro), decidir e concluir', async () => {
    const app = criarApp(criarArmazenamento());
    const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
    const r = criarRepositoriosRemotos('/api', buscar);
    const pedido = await pedidoDeLimao(r, 1);
    const [tarefa] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.base, unidades: 1 }], liberar: true });
    const recusa = await r.tarefas.iniciar(tarefa.id).catch((e: unknown) => e);
    expect(recusa).toBeInstanceOf(ErroDeAcesso);
    expect((recusa as Error).message).toMatch(/^Saldo insuficiente para iniciar a tarefa: /);
    const iniciada = await r.tarefas.iniciar(tarefa.id, { seFaltar: 'baixar-o-que-existe' });
    expect(iniciada.estado).toBe('Em Andamento');
    expect(await r.estoque.movimentacoes()).toEqual([]); // não havia nada para baixar, e nada ficou negativo
    const bia = await r.equipeDaCozinha.salvar({ nome: 'Bia', funcao: 'Confeiteira' });
    expect((await r.tarefas.atribuir(tarefa.id, bia.id)).responsavelId).toBe(bia.id);
    expect((await r.tarefas.concluir(tarefa.id)).estado).toBe('Concluída');
    expect((await r.tarefas.listar())[0]).toMatchObject({ estado: 'Concluída', responsavel: { nome: 'Bia' } });
  });
});

/**
 * Regra da dona (14/10/2026): o produto feito com uma receita nova baixa pelo peso. A torta de 500 g de uma receita que
 * rende 2 kg usa 1/4 de cada componente (a quantidade líquida × FC), com a mesma chave por operação das receitas da
 * planilha: iniciar de novo não baixa outra vez.
 */
describe('tarefas de produção: produto com receita nova', () => {
  it('500 g de uma receita que rende 2 kg baixam 1/4 de cada insumo (com o FC), uma vez só', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const insumos = await r.insumos.listar();
    const farinha = insumos.find((i) => i.nome === 'Farinha de trigo')!;
    const acucar = insumos.find((i) => i.nome === 'Açúcar refinado')!;
    const receita = await r.receitas.criar({
      titulo: 'Massa Nova da Torta',
      categoria: 'Sobremesas',
      componentes: [
        { tipo: 'insumo', id: farinha.id, quantidade: 1000, unidade: 'g' },
        { tipo: 'insumo', id: acucar.id, quantidade: 400, unidade: 'g' },
      ],
      rendimento: { quantidade: 2, unidade: 'kg' },
    });
    const produto = (await r.produtos.listar()).find((p) => p.id === LIMAO.produtoId)!;
    await r.produtos.salvar({ ...produto, receitaId: receita.id, pesoUnitario: 500 });
    const pedido = await pedidoDeLimao(r, 1);
    const [tarefa] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: 0, unidades: 1 }], liberar: true });
    expect(tarefa).toMatchObject({ receitaId: receita.id, quantidade: 500, unidade: 'g' });
    expect(tarefa.semConta).toBeUndefined();

    const iniciada = await r.tarefas.iniciar(tarefa.id);
    expect(iniciada.baixa?.decisao).toBe('completa');
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBeCloseTo(5000 - (1000 / 4) * fatorDeCorrecao(farinha), 6);
    expect(await saldoEmGramas(r, 'Açúcar refinado')).toBeCloseTo(5000 - (400 / 4) * fatorDeCorrecao(acucar), 6);
    expect(await consumos(r)).toHaveLength(2);

    // repetir o início e concluir: nenhum consumo novo
    expect(await r.tarefas.iniciar(tarefa.id)).toEqual(iniciada);
    await r.tarefas.concluir(tarefa.id);
    expect(await consumos(r)).toHaveLength(2);
    expect(await r.estoque.conferir()).toEqual([]);
  });

  it('sem o peso do produto, a tarefa avisa o que falta e não baixa nada', async () => {
    const r = novos();
    await abastecer(r, CHEIO);
    const farinha = (await r.insumos.listar()).find((i) => i.nome === 'Farinha de trigo')!;
    const receita = await r.receitas.criar({ titulo: 'Massa sem Peso', categoria: 'Sobremesas', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1000, unidade: 'g' }], rendimento: { quantidade: 2, unidade: 'kg' } });
    const produto = (await r.produtos.listar()).find((p) => p.id === LIMAO.produtoId)!;
    await r.produtos.salvar({ ...produto, receitaId: receita.id, pesoUnitario: 0 });
    const pedido = await pedidoDeLimao(r, 1);
    const [tarefa] = await r.tarefas.planejar({ pedidoId: pedido.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: 0, unidades: 1 }], liberar: true });
    expect(tarefa.semConta).toBe('receita-nova-sem-peso');
    expect((await r.tarefas.listar())[0].conferencia).toEqual({ linhas: [], aviso: MENSAGEM_SEM_CONTA['receita-nova-sem-peso'] });
    await r.tarefas.iniciar(tarefa.id);
    expect(await consumos(r)).toEqual([]);
  });
});
