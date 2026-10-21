import { describe, expect, it } from 'vitest';
import { origemDoPax } from '@/dominio/compras';
import { calcularFicha } from '@/dominio/fichas';
import type { DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosLocais, CHAVE_DOS_PLANOS_DE_EVENTO } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const farinha: DadosDoInsumo = { nome: 'Farinha Zeta', categoria: 'Zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };
const ovo: DadosDoInsumo = { nome: 'Ovo Zeta', categoria: 'Zeta', unidade: 'und', precoPorEmbalagem: 1, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };
let n = 0;
const op = () => `op-${++n}`;

/** Massa: 500 g de farinha e 2 ovos, rende 1 kg; o preparo Massa Pronta em g; estoque de 2 kg de farinha e 10 ovos. */
async function comMassa() {
  const r = criarRepositoriosLocais(memoria());
  const f = await r.insumos.salvar(farinha);
  const o = await r.insumos.salvar(ovo);
  await r.estoque.lancar({ alvo: 'insumo', alvoId: f.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: op() });
  await r.estoque.lancar({ alvo: 'insumo', alvoId: o.id, tipo: 'compra', quantidade: 10, chaveDaOperacao: op() });
  const receita = await r.receitas.criar({
    titulo: 'Massa Zeta',
    categoria: 'Bases',
    componentes: [
      { tipo: 'insumo', id: f.id, quantidade: 500, unidade: 'g' },
      { tipo: 'insumo', id: o.id, quantidade: 2, unidade: 'und' },
    ],
    rendimento: { quantidade: 1, unidade: 'kg' },
  });
  const preparo = await r.preparos.salvar({ nome: 'Massa Zeta Pronta', unidade: 'g', receitaId: receita.id });
  const saldo = async (id: string) => [...(await r.insumos.listar()), ...(await r.preparos.listar())].find((x) => x.id === id)!.saldo;
  return { r, f, o, receita, preparo, saldo };
}

describe('Produzir um preparo (16/10/2026)', () => {
  it('baixa os insumos da receita feita, põe no saldo o que de fato saiu e guarda o custo real; repetir não faz nada', async () => {
    const { r, f, o, preparo, saldo } = await comMassa();
    const dados = { preparoId: preparo.id, vezes: 2, quantidadeProduzida: 1.8, unidade: 'kg' as const, chaveDaOperacao: 'produzir-1', responsavel: 'Ana' };
    const feito = await r.preparos.produzir(dados);
    expect(feito.repetida).toBe(false);
    // 2 vezes: 1 kg de farinha (R$ 20) e 4 ovos (R$ 4) = R$ 24 para 1800 g
    expect(await saldo(f.id)).toBeCloseTo(1, 9);
    expect(await saldo(o.id)).toBe(6);
    expect(await saldo(preparo.id)).toBeCloseTo(1800, 9);
    expect(feito.producao).toMatchObject({ tipo: 'producao', quantidade: 1800, unidade: 'g', responsavel: 'Ana', origem: `producao-do-preparo:${preparo.id}` });
    expect(feito.custoUnitario).toBeCloseTo(24 / 1800, 12);
    expect(feito.baixas.map((b) => [b.tipo, b.alvoId, b.quantidade])).toEqual([
      ['consumo', f.id, -1],
      ['consumo', o.id, -4],
    ]);
    const [lido] = await r.preparos.listar();
    expect(lido).toMatchObject({ origemDoCusto: 'producao', custoAtual: expect.closeTo(24 / 1800, 12), rendimento: { quantidade: 1000, unidade: 'g' }, resumo: { produzido: 1800, consumido: 0, perdido: 0 } });
    // a mesma operação (dois cliques, tentar de novo): nada baixa nem entra de novo
    const deNovo = await r.preparos.produzir(dados);
    expect(deNovo.repetida).toBe(true);
    expect(deNovo.producao.id).toBe(feito.producao.id);
    expect(await saldo(f.id)).toBeCloseTo(1, 9);
    expect(await saldo(preparo.id)).toBeCloseTo(1800, 9);
    expect(await r.estoque.movimentacoes()).toHaveLength(5); // 2 compras, 2 baixas, 1 produção
    expect(await r.estoque.conferir()).toEqual([]);
  });

  it('com falta, recusa sem mudar nada (nem os insumos que havia)', async () => {
    const { r, f, preparo, saldo } = await comMassa();
    await expect(r.preparos.produzir({ preparoId: preparo.id, vezes: 5, quantidadeProduzida: 5000, chaveDaOperacao: op() })).rejects.toThrow(
      'Falta no estoque para produzir: Farinha Zeta (precisa 2,5 kg, tem 2 kg)',
    );
    expect(await saldo(f.id)).toBe(2);
    expect(await saldo(preparo.id)).toBe(0);
    expect(await r.estoque.movimentacoes({ alvo: 'preparo' })).toEqual([]);
  });

  it('o custo médio pondera produções com rendimentos diferentes; quem consome paga o custo real, sem os insumos de novo', async () => {
    const { r, preparo } = await comMassa();
    await r.preparos.produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: op() }); // R$ 12 / 1000 g
    await r.preparos.produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 600, chaveDaOperacao: op() }); // R$ 12 / 600 g
    const [lido] = await r.preparos.listar();
    expect(lido.saldo).toBe(1600);
    expect(lido.custoAtual).toBeCloseTo(24 / 1600, 12);
    const consumo = await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'consumo', quantidade: 400, chaveDaOperacao: op() });
    expect(consumo.custoUnitario).toBeCloseTo(24 / 1600, 12);
    // uma receita nova que usa o preparo custa pelo preparo (400 g × custo real), sem a farinha e os ovos dele
    const bolo = await r.receitas.criar({ titulo: 'Bolo Zeta', categoria: 'Sobremesas', componentes: [{ tipo: 'preparo', id: preparo.id, quantidade: 400, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'und' } });
    const cadastro = { insumos: await r.insumos.listar(), preparos: await r.preparos.listar(), receitas: await r.receitas.listar() };
    expect(calcularFicha(bolo, cadastro).total).toBeCloseTo((400 * 24) / 1600, 9);
    expect((await r.preparos.listar())[0].usadoEm).toEqual(['Receita: Bolo Zeta']);
  });

  it('perda e ajuste do preparo pelas regras de sempre; o preparo sem receita produz sem baixar insumo', async () => {
    const { r, preparo } = await comMassa();
    await r.preparos.produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1, unidade: 'kg', chaveDaOperacao: op() });
    await expect(r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'perda', quantidade: 2, unidade: 'kg', responsavel: 'Ana', motivo: 'Vencimento', chaveDaOperacao: op() })).rejects.toThrow(
      'A perda é maior que o saldo em estoque (1000 g).',
    );
    await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'perda', quantidade: 100, responsavel: 'Ana', motivo: 'Vencimento', chaveDaOperacao: op() });
    await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'ajuste', saldoContado: 850, quantidade: 850, responsavel: 'Ana', motivo: 'Contagem', chaveDaOperacao: op() });
    const [lido] = await r.preparos.listar();
    expect(lido).toMatchObject({ saldo: 850, resumo: { produzido: 1000, consumido: 0, perdido: 100 } });
    const independente = await r.preparos.salvar({ nome: 'Calda da Casa', unidade: 'kg', custoUnitario: 8 });
    const feito = await r.preparos.produzir({ preparoId: independente.id, quantidadeProduzida: 2, chaveDaOperacao: op() });
    expect(feito.baixas).toEqual([]);
    expect(feito.producao.custoUnitario).toBe(8);
  });

  it('o estoque mínimo e a demanda mostram o que precisa produzir', async () => {
    const { r, preparo } = await comMassa();
    await r.preparos.salvar({ id: preparo.id, nome: preparo.nome, unidade: 'g', receitaId: preparo.receitaId, estoqueMinimo: 500 });
    const [lido] = await r.preparos.listar();
    expect(lido).toMatchObject({ estoqueMinimo: 500, demanda: 0, aProduzir: 500, motivosParaProduzir: ['Abaixo do mínimo (500 g).'] });
  });
});

describe('o PAX da lista de Produtos: a lista de compras do evento', () => {
  it('gera com a origem "PAX: N Pessoas" sem duplicar; outro PAX troca o pendente do anterior (o comprado fica); não mexe no estoque', async () => {
    const r = criarRepositoriosLocais(memoria());
    const linhas = [{ nome: 'Leite Condensado', unidade: 'kg', quantidade: 1.167 }];
    await r.compras.gerarDoPax(30, linhas);
    await r.compras.gerarDoPax(30, linhas);
    expect(await r.compras.listar()).toEqual([{ chave: 'leite condensado', nome: 'Leite Condensado', partes: [expect.objectContaining({ origem: origemDoPax(30), unidade: 'kg', quantidade: 1.167 })] }]);
    await r.compras.gerarDoPax(40, [{ nome: 'Leite Condensado', unidade: 'kg', quantidade: 1.556 }, { nome: 'Açúcar', unidade: 'kg', quantidade: 1 }]);
    const lista = await r.compras.listar();
    expect(lista.flatMap((i) => i.partes.map((p) => [i.nome, p.origem, p.quantidade]))).toEqual([
      ['Leite Condensado', origemDoPax(40), 1.556],
      ['Açúcar', origemDoPax(40), 1],
    ]);
    expect(await r.estoque.movimentacoes()).toEqual([]);
    await expect(r.compras.gerarDoPax(0, linhas)).rejects.toThrow('Informe o PAX (pessoas), inteiro e maior que zero.');
  });

  it('os planos guardados pela antiga tela Planejar Evento só são lidos (para o nome das compras antigas)', async () => {
    const guardado = memoria();
    guardado.setItem(CHAVE_DOS_PLANOS_DE_EVENTO, JSON.stringify([{ id: 'p1', nome: 'Ceia Zeta', convidados: 30, itens: [], criadoEm: 'x', atualizadoEm: 'x' }, null, { estragado: true }]));
    const r = criarRepositoriosLocais(guardado);
    expect((await r.planosDeEvento.listar()).map((p) => p.nome)).toEqual(['Ceia Zeta']);
    expect(CHAVE_DOS_PLANOS_DE_EVENTO).toBe('encomendas:planos-de-evento');
  });
});
