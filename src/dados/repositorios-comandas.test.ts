import { describe, expect, it } from 'vitest';
import { abastecer, ETAPA, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao, RECEITA_DO_LIMAO, saldoEmGramas } from '../../testes/cozinha';
import { MENSAGEM_ETAPA_DO_ESTOQUE } from './repositorios-cozinha';
import { criarRepositoriosLocais, type Repositorios } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novos = () => criarRepositoriosLocais(memoria());
/** Saldo de sobra em todos os insumos da torta de limão (em gramas). */
const TUDO = Object.fromEntries([...INSUMOS_DA_BASE, 'Leite condensado', 'Limão tahiti sumo', 'Claras', 'Água'].map((n) => [n, 50000]));
const etapa = { pedidoId: '', produtoId: LIMAO.produtoId };
const comandaDe = async (r: Repositorios, pedidoId: string) => (await r.tarefas.comandas()).find((c) => c.pedidoId === pedidoId)!;
const etapasDe = async (r: Repositorios, pedidoId: string) => (await comandaDe(r, pedidoId)).itens[0].etapas;
const situacoes = async (r: Repositorios, pedidoId: string) => Object.fromEntries((await etapasDe(r, pedidoId)).map((e) => [e.nome, e.situacao]));
const fazer = async (r: Repositorios, pedidoId: string, bloco: number) => {
  await r.tarefas.comecarEtapa({ ...etapa, pedidoId, bloco });
  return r.tarefas.concluirEtapa({ ...etapa, pedidoId, bloco });
};

/** Um Preparo Pronto da Base doce da torta de limão, com saldo em gramas. */
async function baseNoEstoque(r: Repositorios, gramas: number) {
  const preparo = await r.preparos.salvar({ nome: 'Base doce pronta', unidade: 'g', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
  if (gramas > 0) await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: gramas, chaveDaOperacao: `base-${gramas}` });
  return preparo;
}

describe('comandas da cozinha: o pedido chega inteiro', () => {
  it('o pedido com pagamento confirmado já é uma comanda: as etapas na ordem de fazer, sem cliente além do primeiro nome, sem preço nem pagamento', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 2, { observacoes: 'Sem raspas', entrega: { tipo: 'retirada', data: '2026-12-24', horario: '10:00' } });
    const comanda = await comandaDe(r, pedido.id);
    expect(comanda).toMatchObject({ numero: pedido.numero, cliente: 'Ana', tipo: 'retirada', data: '2026-12-24', observacoes: 'Sem raspas', pronta: false });
    const [item] = comanda.itens;
    expect(item).toMatchObject({ nome: LIMAO.nome, unidades: 2, situacao: 'A Fazer' });
    expect(item.etapas.map((e) => [e.nome, e.situacao])).toEqual([
      ['Base doce assada 25cm', 'A Fazer'],
      ['Creme de limão', 'A Fazer'],
      ['Merengue', 'A Fazer'],
      ['Torta de limão com merengue tostado', 'Aguardando'],
    ]);
    expect(item.etapas[3].aguardando).toEqual(['Base doce assada 25cm', 'Creme de limão', 'Merengue']);
    expect(item.etapas[0].quantidade).toBeCloseTo(2 * 1050 * (400 / 1800), 6);
    // o que a etapa vai usar vem pronto para a tela; nada do cliente nem de valores
    expect(item.etapas[0].conferencia?.linhas.map((l) => l.nome)).toEqual(expect.arrayContaining(['Farinha de trigo', 'Ovos']));
    const texto = JSON.stringify(comanda);
    for (const proibido of ['Sigilosa', 'ana@ex.com', '98765', 'precoAplicado', 'subtotal', 'formaDePagamento', 'custo']) expect(texto).not.toContain(proibido);
    // sem pagamento confirmado, não chega à cozinha
    const emAnalise = await pedidoDeLimao(r, 1, { situacaoDoPagamento: 'Em análise' });
    expect((await r.tarefas.comandas()).map((c) => c.pedidoId)).not.toContain(emAnalise.id);
  });

  it('começar uma etapa cria a tarefa com todas as unidades e baixa o estoque uma vez só; repetir não baixa de novo', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 2);
    const antes = await saldoEmGramas(r, 'Farinha de trigo');
    const [t] = await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base, responsavel: 'Cozinha' });
    expect(t).toMatchObject({ estado: 'Em Andamento', unidades: 2, bloco: ETAPA.base });
    expect(t.historico.map((h) => h.acao)).toEqual(['Criada', 'Liberada', 'Iniciada']);
    expect(t.historico[2].responsavel).toBe('Cozinha');
    const depois = await saldoEmGramas(r, 'Farinha de trigo');
    expect(antes - depois).toBeCloseTo(2 * 200 * (1050 / 1800), 6);
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBeCloseTo(depois, 9);
    expect((await r.tarefas.listar()).filter((x) => x.pedidoId === pedido.id)).toHaveLength(1);
    expect((await situacoes(r, pedido.id))['Base doce assada 25cm']).toBe('Em Andamento');
  });

  it('a montagem espera as etapas dela; o pedido só fica Pronto quando a montagem termina (concluir a primeira etapa não basta)', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 1);
    await expect(r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.montagem })).rejects.toThrow('Antes desta etapa, termine: Base doce assada 25cm, Creme de limão, Merengue.');
    await fazer(r, pedido.id, ETAPA.base);
    expect((await r.pedidos.obter(pedido.id))!.situacaoDaEntrega).toBe('Em preparação');
    await fazer(r, pedido.id, ETAPA.creme);
    await fazer(r, pedido.id, ETAPA.merengue);
    expect((await situacoes(r, pedido.id))['Torta de limão com merengue tostado']).toBe('A Fazer');
    expect((await r.pedidos.obter(pedido.id))!.situacaoDaEntrega).toBe('Em preparação');
    await fazer(r, pedido.id, ETAPA.montagem);
    const pronto = (await r.pedidos.obter(pedido.id))!;
    expect(pronto.situacaoDaEntrega).toBe('Pronto');
    expect(pronto.prontoPelaProducao?.em).toEqual(expect.any(String));
    const comanda = await comandaDe(r, pedido.id);
    expect(comanda.pronta).toBe(true);
    expect(comanda.itens[0].situacao).toBe('Pronto');
    // concluir de novo não muda nada
    await r.tarefas.concluirEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.montagem });
    expect(await r.pedidos.obter(pedido.id)).toEqual(pronto);
  });

  it('venda por peso: o pedido antigo (2 unidades de 1050 g) de um produto que passou a ser por peso começa em 5 unidades inteiras de 500 g e fica Pronto', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 2);
    const limao = (await r.produtos.listar()).find((p) => p.id === LIMAO.produtoId)!;
    await r.produtos.salvar({ ...limao, modoDePreco: 'informado', precoInformado: 200, vendaPorPeso: { pesos: [500, 1000] } });
    const [t] = await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    expect(t).toMatchObject({ estado: 'Em Andamento', unidades: 5 });
    await r.tarefas.concluirEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    await fazer(r, pedido.id, ETAPA.creme);
    await fazer(r, pedido.id, ETAPA.merengue);
    await fazer(r, pedido.id, ETAPA.montagem);
    expect((await r.pedidos.obter(pedido.id))!.situacaoDaEntrega).toBe('Pronto');
    expect((await comandaDe(r, pedido.id)).pronta).toBe(true);
  });

  it('Preparo pronto que cobre a etapa: ela aparece "Pronto no estoque", não é feita e é descontada dos Preparos prontos quando a montagem começa', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const preparo = await baseNoEstoque(r, 1000);
    const pedido = await pedidoDeLimao(r, 1);
    const [base] = await etapasDe(r, pedido.id);
    expect(base.situacao).toBe('Pronto no Estoque');
    expect(base.prontoNoEstoque).toMatchObject({ nome: 'Base doce pronta', saldo: 1000, unidade: 'g', consumido: false });
    expect(base.prontoNoEstoque!.necessario).toBeCloseTo(1050 * (400 / 1800), 6);
    expect(base.podeComecar).toBe(false);
    await expect(r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base })).rejects.toThrow(MENSAGEM_ETAPA_DO_ESTOQUE);
    const farinha = await saldoEmGramas(r, 'Farinha de trigo');

    await fazer(r, pedido.id, ETAPA.creme);
    await fazer(r, pedido.id, ETAPA.merengue);
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.montagem });
    // a base não foi feita: a farinha não saiu; saiu o preparo pronto
    expect(await saldoEmGramas(r, 'Farinha de trigo')).toBeCloseTo(farinha, 9);
    expect((await r.preparos.listar()).find((p) => p.id === preparo.id)!.saldo).toBeCloseTo(1000 - 1050 * (400 / 1800), 6);
    const etapas = await etapasDe(r, pedido.id);
    expect(etapas[0]).toMatchObject({ situacao: 'Pronto no Estoque', prontoNoEstoque: { consumido: true }, tarefas: [] });
    expect(etapas[3].preparosDescontados.map((l) => l.nome)).toEqual(['Base doce pronta']);
    await r.tarefas.concluirEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.montagem });
    expect((await r.pedidos.obter(pedido.id))!.situacaoDaEntrega).toBe('Pronto');
  });

  it('sem saldo suficiente no Preparo pronto, a etapa é feita aqui; concluída, entra nos Preparos prontos e a montagem a desconta', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const preparo = await baseNoEstoque(r, 100);
    const pedido = await pedidoDeLimao(r, 1);
    expect((await etapasDe(r, pedido.id))[0]).toMatchObject({ situacao: 'A Fazer', preparoDaEtapa: { id: preparo.id } });
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    await r.tarefas.concluirEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base, preparo: { quantidade: 233.33, unidade: 'g' } });
    expect((await r.preparos.listar())[0].saldo).toBeCloseTo(333.33, 6);
    await fazer(r, pedido.id, ETAPA.creme);
    await fazer(r, pedido.id, ETAPA.merengue);
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.montagem });
    expect((await r.preparos.listar())[0].saldo).toBeCloseTo(333.33 - 1050 * (400 / 1800), 2);
  });

  it('o preparo desativado não conta como pronto no estoque', async () => {
    const r = novos();
    const preparo = await baseNoEstoque(r, 1000);
    await r.preparos.definirAtivo(preparo.id, false);
    const pedido = await pedidoDeLimao(r, 1);
    const [base] = await etapasDe(r, pedido.id);
    expect(base.situacao).toBe('A Fazer');
    expect(base.preparoDaEtapa).toBeUndefined();
  });

  it('com falta: recusa antes de mudar qualquer coisa (nenhuma tarefa criada); seguir com o que existe baixa só o que há', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 1);
    await expect(r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base })).rejects.toThrow('Saldo insuficiente para começar a tarefa');
    expect(await r.tarefas.listar()).toEqual([]);
    expect((await r.estoque.movimentacoes()).filter((m) => m.tipo === 'consumo')).toEqual([]);
    const [t] = await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base, seFaltar: 'baixar-o-que-existe' });
    expect(t.estado).toBe('Em Andamento');
    expect(t.baixa?.decisao).toBe('baixar-o-que-existe');
  });

  it('cancelar a etapa em andamento devolve o que a pessoa disser e a etapa volta a "A fazer"; começar de novo cria outra tarefa', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 1);
    const [t] = await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.creme });
    const devolucoes = t.baixa!.linhas.map((l) => ({ alvo: l.alvo, alvoId: l.alvoId!, quantidade: 0 }));
    await r.tarefas.cancelar(t.id, { responsavel: 'Bia', devolucoes });
    expect((await situacoes(r, pedido.id))['Creme de limão']).toBe('A Fazer');
    const [outra] = await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.creme });
    expect(outra.id).not.toBe(t.id);
    expect(outra.unidades).toBe(1);
  });

  it('pedido cancelado não começa etapa nova; a comanda some quando não há nada em curso', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 1);
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    await r.pedidos.cancelar(pedido.id, { motivo: 'Desistiu' });
    const comanda = await comandaDe(r, pedido.id);
    expect(comanda.situacao).toBe('cancelado');
    expect(comanda.itens[0].etapas.every((e) => !e.podeComecar)).toBe(true);
    await expect(r.tarefas.comecarEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.creme })).rejects.toThrow('O pedido desta tarefa está cancelado.');
    await r.tarefas.concluirEtapa({ ...etapa, pedidoId: pedido.id, bloco: ETAPA.base });
    expect(await comandaDe(r, pedido.id)).toBeUndefined();
  });
});

describe('"Concluir tudo" da comanda inteira (rodada de 14/10)', () => {
  it('começa e conclui todas as etapas na ordem; a baixa é a mesma de etapa por etapa, uma vez só; o pedido fica pronto; repetir não muda nada', async () => {
    const porEtapa = novos();
    await abastecer(porEtapa, TUDO);
    const a = await pedidoDeLimao(porEtapa, 2);
    for (const bloco of [ETAPA.base, ETAPA.creme, ETAPA.merengue, ETAPA.montagem]) await fazer(porEtapa, a.id, bloco);

    const r = novos();
    await abastecer(r, TUDO);
    const b = await pedidoDeLimao(r, 2);
    // uma etapa já em andamento continua dela, sem baixar de novo
    await r.tarefas.comecarEtapa({ ...etapa, pedidoId: b.id, bloco: ETAPA.base });
    const feitas = await r.tarefas.concluirComanda({ pedidoId: b.id, responsavel: 'Cozinha' });
    expect(feitas.map((t) => t.estado)).toEqual(['Concluída', 'Concluída', 'Concluída', 'Concluída']);
    expect(Object.values(await situacoes(r, b.id))).toEqual(['Pronta', 'Pronta', 'Pronta', 'Pronta']);
    expect((await comandaDe(r, b.id)).pronta).toBe(true);
    for (const nome of [...INSUMOS_DA_BASE, 'Leite condensado', 'Claras']) expect(await saldoEmGramas(r, nome)).toBeCloseTo(await saldoEmGramas(porEtapa, nome), 6);

    const movimentacoes = (await r.estoque.movimentacoes()).length;
    expect(await r.tarefas.concluirComanda({ pedidoId: b.id })).toEqual([]);
    expect(await r.estoque.movimentacoes()).toHaveLength(movimentacoes);
  });

  it('com falta no estoque, para antes de baixar a etapa que falta (o que já foi feito fica feito); com a decisão, segue baixando o que existe', async () => {
    const r = novos();
    const { Claras: _semClaras, ...semClaras } = TUDO;
    await abastecer(r, semClaras);
    const pedido = await pedidoDeLimao(r, 1);
    await expect(r.tarefas.concluirComanda({ pedidoId: pedido.id })).rejects.toThrow('Saldo insuficiente para começar a tarefa');
    const parcial = await situacoes(r, pedido.id);
    expect(parcial['Base doce assada 25cm']).toBe('Pronta');
    expect(parcial['Merengue']).toBe('A Fazer');
    await r.tarefas.concluirComanda({ pedidoId: pedido.id, seFaltar: 'baixar-o-que-existe' });
    expect((await comandaDe(r, pedido.id)).pronta).toBe(true);
  });

  it('a etapa com Preparo pronto registra nele o que foi feito, uma vez só', async () => {
    const r = novos();
    await abastecer(r, TUDO);
    const preparo = await baseNoEstoque(r, 0);
    const pedido = await pedidoDeLimao(r, 1);
    await r.tarefas.concluirComanda({ pedidoId: pedido.id });
    const producoes = (await r.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).filter((m) => m.tipo === 'producao');
    expect(producoes).toHaveLength(1);
    expect(producoes[0].quantidade).toBeCloseTo(1050 * (400 / 1800), 2);
  });
});
