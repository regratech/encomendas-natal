import { describe, expect, it } from 'vitest';
import { pendenciasDaComanda } from '@/dominio/comandas';
import { normalizarNome } from '@/dominio/custos';
import { ingredientesDoPedido, produtosDoPedido } from '@/dominio/producao';
import { abastecer, ETAPA, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao, RECEITA_DO_LIMAO } from '../../testes/cozinha';
import { CHAVES_DA_COZINHA, MENSAGEM_ETAPA_PRONTA_SEM_RESPONSAVEL, MENSAGEM_ETAPA_SEM_FAZER } from './repositorios-cozinha';
import { criarRepositoriosLocais, type Repositorios } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const TUDO = Object.fromEntries([...INSUMOS_DA_BASE, 'Leite condensado', 'Limão tahiti sumo', 'Claras', 'Água'].map((n) => [n, 50000]));
const etapasDe = async (r: Repositorios, pedidoId: string) => (await r.tarefas.comandas()).find((c) => c.pedidoId === pedidoId)!.itens[0].etapas;
const daEtapa = (pedidoId: string, bloco: number) => ({ pedidoId, produtoId: LIMAO.produtoId, bloco });

describe('responsável de cada etapa da comanda (15/10/2026)', () => {
  it('guarda o responsável da etapa sem criar, começar ou concluir nada; aparece na comanda; outra leitura (outro aparelho) vê o mesmo', async () => {
    const armazenamento = memoria();
    const r = criarRepositoriosLocais(armazenamento);
    const bia = await r.equipeDaCozinha.salvar({ nome: 'Bia Lima', funcao: 'Confeiteira' });
    const pedido = await pedidoDeLimao(r, 1);
    const antes = (await etapasDe(r, pedido.id)).map((e) => [e.nome, e.situacao]);

    expect(await r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: bia.id })).toEqual({ id: bia.id, nome: 'Bia Lima', funcao: 'Confeiteira' });
    expect(await r.tarefas.listar()).toEqual([]);
    const etapas = await etapasDe(r, pedido.id);
    expect(etapas.map((e) => [e.nome, e.situacao])).toEqual(antes);
    expect(etapas.map((e) => e.responsavel?.nome ?? null)).toEqual(['Bia Lima', null, null, null]);
    // gravado no banco (a chave da cozinha), não na tela
    expect(JSON.parse(armazenamento.getItem(CHAVES_DA_COZINHA.responsaveis)!)).toMatchObject([{ pedidoId: pedido.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base, membroId: bia.id }]);
    const outroAparelho = criarRepositoriosLocais(armazenamento);
    expect((await etapasDe(outroAparelho, pedido.id))[0].responsavel?.nome).toBe('Bia Lima');

    // tirar
    expect(await r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: null })).toBeNull();
    expect((await etapasDe(r, pedido.id))[0].responsavel).toBeUndefined();
  });

  it('a tarefa nasce com o responsável da etapa; trocar depois muda só o responsável da tarefa em curso (nunca o estado)', async () => {
    const r = criarRepositoriosLocais(memoria());
    await abastecer(r, TUDO);
    const bia = await r.equipeDaCozinha.salvar({ nome: 'Bia Lima', funcao: 'Confeiteira' });
    const caio = await r.equipeDaCozinha.salvar({ nome: 'Caio Reis', funcao: 'Auxiliar' });
    const pedido = await pedidoDeLimao(r, 1);
    await r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: bia.id });
    await r.tarefas.comecarEtapa(daEtapa(pedido.id, ETAPA.base));
    expect((await r.tarefas.listar()).map((t) => [t.estado, t.responsavelId])).toEqual([['Em Andamento', bia.id]]);
    await r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: caio.id });
    const [tarefa] = await r.tarefas.listar();
    expect([tarefa.estado, tarefa.responsavelId, tarefa.responsavel?.nome]).toEqual(['Em Andamento', caio.id, 'Caio Reis']);
    // as outras etapas continuam como estavam
    expect((await etapasDe(r, pedido.id)).map((e) => e.situacao)).toEqual(['Em Andamento', 'A Fazer', 'A Fazer', 'Aguardando']);
  });

  it('recusa: pessoa fora da equipe, pessoa que não existe, etapa pronta e etapa que vem pronta do estoque', async () => {
    const r = criarRepositoriosLocais(memoria());
    await abastecer(r, TUDO);
    const fora = await r.equipeDaCozinha.salvar({ nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false });
    const pedido = await pedidoDeLimao(r, 1);
    await expect(r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: fora.id })).rejects.toThrow('Davi Fora não está mais na equipe.');
    await expect(r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: 'ninguem' })).rejects.toThrow('Pessoa da equipe não encontrada.');
    await r.tarefas.comecarEtapa(daEtapa(pedido.id, ETAPA.base));
    await r.tarefas.concluirEtapa(daEtapa(pedido.id, ETAPA.base));
    await expect(r.tarefas.atribuirEtapa({ ...daEtapa(pedido.id, ETAPA.base), membroId: null })).rejects.toThrow(MENSAGEM_ETAPA_PRONTA_SEM_RESPONSAVEL);

    const outro = await pedidoDeLimao(r, 1);
    const preparo = await r.preparos.salvar({ nome: 'Base doce pronta', unidade: 'g', receitaId: RECEITA_DO_LIMAO, blocoDaReceita: ETAPA.base });
    await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 5000, chaveDaOperacao: 'base-pronta' });
    await expect(r.tarefas.atribuirEtapa({ ...daEtapa(outro.id, ETAPA.base), membroId: null })).rejects.toThrow(MENSAGEM_ETAPA_SEM_FAZER);
  });
});

describe('"Concluir comanda" nunca termina pela metade', () => {
  it('as pendências da comanda: as etapas por fazer, aguardando ou em andamento, por produto; vazio quando está pronta', async () => {
    const r = criarRepositoriosLocais(memoria());
    await abastecer(r, TUDO);
    const pedido = await pedidoDeLimao(r, 1);
    const itens = (await r.tarefas.comandas()).find((c) => c.pedidoId === pedido.id)!.itens;
    expect(pendenciasDaComanda(itens).map((p) => [p.produto, p.etapa, p.situacao])).toEqual([
      [LIMAO.nome, 'Base doce assada 25cm', 'A Fazer'],
      [LIMAO.nome, 'Creme de limão', 'A Fazer'],
      [LIMAO.nome, 'Merengue', 'A Fazer'],
      [LIMAO.nome, 'Torta de limão com merengue tostado', 'Aguardando'],
    ]);
    await r.tarefas.concluirComanda({ pedidoId: pedido.id });
    const depois = (await r.tarefas.comandas()).find((c) => c.pedidoId === pedido.id)!;
    expect(depois.pronta).toBe(true);
    expect(pendenciasDaComanda(depois.itens)).toEqual([]);
  });

  it('sem saldo, recusa antes de começar (nada é feito) e diz o que falta', async () => {
    const r = criarRepositoriosLocais(memoria());
    const pedido = await pedidoDeLimao(r, 1);
    await expect(r.tarefas.concluirComanda({ pedidoId: pedido.id })).rejects.toThrow(/^Saldo insuficiente para começar a tarefa: .*Farinha de trigo/);
    expect(await r.tarefas.listar()).toEqual([]);
  });
});

describe('Ordem de produção: um bloco por produto', () => {
  it('os ingredientes de cada produto, só dele; somados, dão exatamente os do pedido (nada contado duas vezes)', async () => {
    const r = criarRepositoriosLocais(memoria());
    const [produtos, receitas, precos] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter()]);
    const alho = produtos.find((p) => p.id === 'torta-mousse-de-alho-poro')!;
    const pedido = {
      itens: [
        { ...LIMAO, modo: 'unidades' as const, quantidade: 2, precoAplicado: 100, valor: 200 },
        { produtoId: alho.id, nome: alho.nome, modo: 'unidades' as const, quantidade: 1, precoAplicado: 100, valor: 100 },
        { ...LIMAO, modo: 'unidades' as const, quantidade: 1, precoAplicado: 100, valor: 100 },
      ],
    };
    const blocos = produtosDoPedido(pedido, produtos, receitas, precos);
    // o mesmo produto em duas linhas do pedido fica num bloco só
    expect(blocos.map((b) => [b.nome, b.unidades])).toEqual([
      [LIMAO.nome, 3],
      [alho.nome, 1],
    ]);
    const soma = new Map<string, number>();
    for (const b of blocos) for (const l of b.ingredientes.linhas) soma.set(`${normalizarNome(l.nome)}|${normalizarNome(l.unidade)}`, (soma.get(`${normalizarNome(l.nome)}|${normalizarNome(l.unidade)}`) ?? 0) + l.quantidade);
    const doPedido = ingredientesDoPedido(pedido, produtos, receitas, precos);
    expect(doPedido.linhas).toHaveLength(soma.size);
    for (const l of doPedido.linhas) expect(soma.get(`${normalizarNome(l.nome)}|${normalizarNome(l.unidade)}`)).toBeCloseTo(l.quantidade, 6);
  });
});
