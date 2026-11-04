/**
 * "Não uso" na Lista de compras (pedido da dona de 03/11/2026): o insumo marcado não entra sozinho (pedido, Ordem de
 * Produção, receita, evento, PAX); à mão entra; marcar tira o automático e desmarcar refaz o alerta do estoque.
 */
import { describe, expect, it } from 'vitest';
import { ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDoPedido } from '@/dominio/compras';
import type { DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosLocais } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const acucar: DadosDoInsumo = { nome: 'Açúcar Nu', categoria: 'Nu', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };
const leite: DadosDoInsumo = { nome: 'Leite Nu', categoria: 'Nu', unidade: 'L', precoPorEmbalagem: 6, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };
const nomes = async (r: ReturnType<typeof criarRepositoriosLocais>) => (await r.compras.listar()).map((i) => i.nome);

describe('"Não uso" na Lista de compras', () => {
  it('a falta de um pedido (Ordem de Produção) põe só o Açúcar, não o Leite marcado', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.insumos.salvar(acucar);
    await r.insumos.salvar({ ...leite, naoUso: true });
    const origem = origemDoPedido('p1');
    await r.compras.adicionar({ nome: 'Leite Nu', unidade: 'L', quantidade: 1 }, origem);
    await r.compras.adicionar({ nome: 'Açúcar Nu', unidade: 'kg', quantidade: 2 }, origem);
    expect(await nomes(r)).toEqual(['Açúcar Nu']);
  });

  it('as faltas da receita também deixam o Leite marcado de fora', async () => {
    const r = criarRepositoriosLocais(memoria());
    const a = await r.insumos.salvar(acucar);
    const l = await r.insumos.salvar({ ...leite, naoUso: true });
    const receita = await r.receitas.criar({
      titulo: 'Doce Nu',
      categoria: 'Bases',
      componentes: [
        { tipo: 'insumo', id: a.id, quantidade: 1, unidade: 'kg' },
        { tipo: 'insumo', id: l.id, quantidade: 1, unidade: 'L' },
      ],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    await r.compras.adicionarFaltasDaReceita(receita.id);
    expect(await nomes(r)).toEqual(['Açúcar Nu']);
  });

  it('evento e PAX com os mesmos ingredientes: só o Açúcar', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.insumos.salvar(acucar);
    await r.insumos.salvar({ ...leite, naoUso: true });
    await r.compras.gerarDoPax(30, [{ nome: 'Leite Nu', unidade: 'L', quantidade: 3 }, { nome: 'Açúcar Nu', unidade: 'kg', quantidade: 1 }]);
    expect(await nomes(r)).toEqual(['Açúcar Nu']);
  });

  it('adicionar o Leite à mão entra (a dona pediu)', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.insumos.salvar({ ...leite, naoUso: true });
    await r.compras.adicionarManual({ nome: 'Leite Nu', unidade: 'L', quantidade: 2 });
    expect(await r.compras.listar()).toEqual([expect.objectContaining({ nome: 'Leite Nu', partes: [expect.objectContaining({ origem: ORIGEM_MANUAL })] })]);
  });

  it('marcar "Não uso" num Leite pendente por pedido e estoque, com 1 L comprado e uma parte manual: ficam só o comprado e o manual', async () => {
    const r = criarRepositoriosLocais(memoria());
    const l = await r.insumos.salvar(leite);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: 'c1' });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'consumo', quantidade: 1, chaveDaOperacao: 's1' }); // zerou: entra pelo estoque
    await r.compras.adicionar({ nome: 'Leite Nu', unidade: 'L', quantidade: 2 }, origemDoPedido('p1'));
    await r.compras.adicionarManual({ nome: 'Leite Nu', unidade: 'L', quantidade: 3 });
    const antes = (await r.compras.listar())[0];
    expect(antes.partes.map((p) => p.origem).sort()).toEqual([ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDoPedido('p1')].sort());
    await r.insumos.salvar({ ...leite, id: l.id, naoUso: true });
    const [depois] = await r.compras.listar();
    expect(depois.partes.map((p) => p.origem)).toEqual([ORIGEM_MANUAL]);
  });

  it('desmarcar "Não uso" num Leite zerado e já movimentado: volta para a lista pelo estoque', async () => {
    const r = criarRepositoriosLocais(memoria());
    const l = await r.insumos.salvar(leite);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: 'c1' });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'consumo', quantidade: 1, chaveDaOperacao: 's1' });
    await r.insumos.salvar({ ...leite, id: l.id, naoUso: true });
    expect(await r.compras.listar()).toEqual([]);
    const { naoUso: _tira, ...semMarca } = { ...leite, id: l.id, naoUso: true };
    await r.insumos.salvar(semMarca);
    expect(await r.compras.listar()).toEqual([expect.objectContaining({ nome: 'Leite Nu', partes: [expect.objectContaining({ origem: ORIGEM_ESTOQUE, motivo: 'zerado' })] })]);
  });
});
