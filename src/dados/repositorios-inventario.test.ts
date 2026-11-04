/**
 * O Inventário (pedido da dona de 03/11/2026): cada insumo contado vira um ajuste até o contado, lançado com
 * a regra de sempre do `estoque.lancar` (com uma gravação só de cada lista); uma linha com problema não para as outras; salvar de novo não lança outra vez.
 */
import { describe, expect, it } from 'vitest';
import { ORIGEM_ESTOQUE } from '@/dominio/compras';
import type { DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosLocais, ErroDeAcesso } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const acucar: DadosDoInsumo = { nome: 'Açúcar Zeta', categoria: 'Zeta', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };
const leite: DadosDoInsumo = { nome: 'Leite Zeta', categoria: 'Zeta', unidade: 'L', precoPorEmbalagem: 6, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' };

/** Os repositórios com o Açúcar (2 kg) e o Leite (1 L) já informados. */
async function comEstoque() {
  const r = criarRepositoriosLocais(memoria());
  const a = await r.insumos.salvar(acucar);
  const l = await r.insumos.salvar(leite);
  await r.estoque.lancar({ alvo: 'insumo', alvoId: a.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: 'c-acucar' });
  await r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: 'c-leite' });
  const saldo = async (id: string) => (await r.insumos.listar()).find((i) => i.id === id)!.saldo;
  const doInventario = async () => (await r.estoque.movimentacoes()).filter((m) => m.origem === 'inventario');
  return { r, a, l, saldo, doInventario };
}

describe('estoque.inventario', () => {
  it('lança um ajuste até o contado em cada insumo (500 g num insumo em kg vira 0,5 kg), com o motivo e o responsável', async () => {
    const { r, a, l, saldo, doInventario } = await comEstoque();
    const resumo = await r.estoque.inventario({
      inventarioId: 'inv-1',
      linhas: [
        { insumoId: l.id, contado: 0, unidade: 'L' },
        { insumoId: a.id, contado: 500, unidade: 'g' },
      ],
      responsavel: 'Dona',
    });
    expect(resumo).toEqual({ ajustados: 2, iguais: 0, recusados: [] });
    expect(await saldo(l.id)).toBe(0);
    expect(await saldo(a.id)).toBeCloseTo(0.5, 9);
    const lancadas = await doInventario();
    expect(lancadas).toHaveLength(2);
    for (const m of lancadas) expect(m).toMatchObject({ tipo: 'ajuste', motivo: 'Inventário', responsavel: 'Dona' });
    // o Leite contado 0 entra na Lista de compras como zerado (a lista é verificada depois de lançar)
    expect(await r.compras.listar()).toEqual([expect.objectContaining({ nome: 'Leite Zeta', partes: [expect.objectContaining({ origem: ORIGEM_ESTOQUE, motivo: 'zerado' })] })]);
  });

  it('Leite NUNCA informado contado 0 L: lança o ajuste de 0, passa a ter a última movimentação e entra na lista como zerado', async () => {
    const r = criarRepositoriosLocais(memoria());
    const l = await r.insumos.salvar(leite);
    const a = await r.insumos.salvar(acucar);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: a.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: 'c-acucar' });
    const resumo = await r.estoque.inventario({
      inventarioId: 'inv-1',
      linhas: [
        { insumoId: l.id, contado: 0, unidade: 'L' },
        { insumoId: a.id, contado: 500, unidade: 'g' },
      ],
      responsavel: 'Dona',
    });
    expect(resumo).toEqual({ ajustados: 2, iguais: 0, recusados: [] });
    const depois = (await r.insumos.listar()).find((i) => i.id === l.id)!;
    expect(depois.saldo).toBe(0);
    expect(depois.ultimaMovimentacaoEm).toBeDefined();
    expect(await r.estoque.movimentacoes({ alvo: 'insumo', alvoId: l.id })).toEqual([expect.objectContaining({ tipo: 'ajuste', quantidade: 0, saldoDepois: 0, motivo: 'Inventário', responsavel: 'Dona' })]);
    expect((await r.insumos.listar()).find((i) => i.id === a.id)!.saldo).toBeCloseTo(0.5, 9);
    expect(await r.compras.listar()).toEqual([expect.objectContaining({ nome: 'Leite Zeta', partes: [expect.objectContaining({ origem: ORIGEM_ESTOQUE, motivo: 'zerado' })] })]);
    expect(await r.estoque.conferir()).toEqual([]);
    // já informado: o ajuste à mão igual ao saldo segue recusado
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: l.id, tipo: 'ajuste', quantidade: 0, saldoContado: 0, motivo: 'Contagem', responsavel: 'Dona', chaveDaOperacao: 'm-1' })).rejects.toThrow('O saldo contado é igual ao saldo atual.');
  });

  it('salvar de novo com o mesmo inventário e as mesmas linhas não lança nada novo', async () => {
    const { r, a, saldo, doInventario } = await comEstoque();
    const dados = { inventarioId: 'inv-1', linhas: [{ insumoId: a.id, contado: 500, unidade: 'g' as const }], responsavel: 'Dona' };
    await r.estoque.inventario(dados);
    // a repetida conta como ajustada (a tela mostra o mesmo número da primeira vez), sem lançar outra vez
    expect(await r.estoque.inventario(dados)).toEqual({ ajustados: 1, iguais: 0, recusados: [] });
    expect(await doInventario()).toHaveLength(1);
    expect(await saldo(a.id)).toBeCloseTo(0.5, 9);
  });

  it('o mesmo insumo duas vezes na mesma chamada: vale a última contagem, um lançamento só', async () => {
    const { r, a, saldo, doInventario } = await comEstoque();
    const resumo = await r.estoque.inventario({
      inventarioId: 'inv-1',
      linhas: [
        { insumoId: a.id, contado: 1, unidade: 'kg' },
        { insumoId: a.id, contado: 300, unidade: 'g' },
      ],
      responsavel: 'Dona',
    });
    expect(resumo).toEqual({ ajustados: 1, iguais: 0, recusados: [] });
    expect(await doInventario()).toHaveLength(1);
    expect(await saldo(a.id)).toBeCloseTo(0.3, 9);
  });

  it('uma falha que não é recusa da regra (gravar no armazenamento, erro qualquer) sobe, não vira linha recusada', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const a = await r.insumos.salvar(acucar);
    const l = await r.insumos.salvar(leite);
    const linhas = [
      { insumoId: a.id, contado: 1, unidade: 'kg' as const },
      { insumoId: l.id, contado: 1, unidade: 'L' as const },
    ];
    const gravarDeVerdade = m.setItem;
    m.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    await expect(r.estoque.inventario({ inventarioId: 'inv-1', linhas, responsavel: 'Dona' })).rejects.toThrow('Sem espaço no navegador');
    m.setItem = gravarDeVerdade;
    const lerDeVerdade = m.getItem;
    m.getItem = (k) => {
      if (k === 'encomendas:movimentacoes') throw new TypeError('falha qualquer');
      return lerDeVerdade(k);
    };
    await expect(r.estoque.inventario({ inventarioId: 'inv-2', linhas, responsavel: 'Dona' })).rejects.toThrow(TypeError);
    m.getItem = lerDeVerdade;
    expect(await r.estoque.movimentacoes()).toEqual([]);
  });

  it('o saldo mudou entre abrir e salvar (2 kg para 1,5 kg): fica o contado', async () => {
    const { r, a, saldo } = await comEstoque();
    await r.estoque.lancar({ alvo: 'insumo', alvoId: a.id, tipo: 'perda', quantidade: 0.5, motivo: 'Descarte', responsavel: 'Dona', chaveDaOperacao: 'p-1' });
    expect(await saldo(a.id)).toBeCloseTo(1.5, 9);
    expect(await r.estoque.inventario({ inventarioId: 'inv-1', linhas: [{ insumoId: a.id, contado: 0.5, unidade: 'kg' }], responsavel: 'Dona' })).toEqual({ ajustados: 1, iguais: 0, recusados: [] });
    expect(await saldo(a.id)).toBeCloseTo(0.5, 9);
  });

  it('contado em outra medida (und num insumo em kg) é recusado nessa linha; as outras são lançadas', async () => {
    const { r, a, l, saldo } = await comEstoque();
    let mensagem = '';
    await r.estoque.lancar({ alvo: 'insumo', alvoId: a.id, tipo: 'ajuste', quantidade: 3, unidade: 'und', saldoContado: 3, motivo: 'X', responsavel: 'Dona', chaveDaOperacao: 'x' }).catch((e: Error) => (mensagem = e.message));
    expect(mensagem).not.toBe('');
    const resumo = await r.estoque.inventario({
      inventarioId: 'inv-1',
      linhas: [
        { insumoId: a.id, contado: 3, unidade: 'und' },
        { insumoId: l.id, contado: 0.25, unidade: 'L' },
      ],
      responsavel: 'Dona',
    });
    expect(resumo).toEqual({ ajustados: 1, iguais: 0, recusados: [{ insumoId: a.id, erro: mensagem }] });
    expect(await saldo(a.id)).toBe(2);
    expect(await saldo(l.id)).toBeCloseTo(0.25, 9);
  });

  it('contado igual ao saldo: conta como igual e nada é lançado', async () => {
    const { r, a, doInventario } = await comEstoque();
    expect(await r.estoque.inventario({ inventarioId: 'inv-1', linhas: [{ insumoId: a.id, contado: 2000, unidade: 'g' }], responsavel: 'Dona' })).toEqual({ ajustados: 0, iguais: 1, recusados: [] });
    expect(await doInventario()).toEqual([]);
  });

  it('insumo desativado, marcado "Não uso" ou que não existe: recusado na linha, sem lançar', async () => {
    const { r, a, l, doInventario } = await comEstoque();
    await r.insumos.salvar({ ...(await r.insumos.listar()).find((i) => i.id === l.id)!, naoUso: true });
    const resumo = await r.estoque.inventario({
      inventarioId: 'inv-1',
      linhas: [
        { insumoId: l.id, contado: 0, unidade: 'L' },
        { insumoId: 'nao-existe', contado: 1, unidade: 'kg' },
      ],
      responsavel: 'Dona',
    });
    expect(resumo).toEqual({ ajustados: 0, iguais: 0, recusados: [{ insumoId: l.id, erro: 'Insumo não encontrado.' }, { insumoId: 'nao-existe', erro: 'Insumo não encontrado.' }] });
    await r.insumos.definirAtivo(a.id, false);
    expect((await r.estoque.inventario({ inventarioId: 'inv-2', linhas: [{ insumoId: a.id, contado: 0, unidade: 'kg' }], responsavel: 'Dona' })).recusados).toEqual([{ insumoId: a.id, erro: 'Insumo não encontrado.' }]);
    expect(await doInventario()).toEqual([]);
  });

  it('sem o nome de quem conta, nada é lançado', async () => {
    const { r, a, doInventario } = await comEstoque();
    await expect(r.estoque.inventario({ inventarioId: 'inv-1', linhas: [{ insumoId: a.id, contado: 1, unidade: 'kg' }] })).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(await doInventario()).toEqual([]);
  });

  it('2.000 insumos e 300 contados: tudo lançado com uma gravação só de cada lista (não uma por linha)', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const modelo = await r.insumos.salvar(acucar);
    const todos = Array.from({ length: 2000 }, (_, n) => ({ ...modelo, id: `zeta-${n}`, nome: `Insumo Zeta ${n}` }));
    m.setItem('encomendas:insumos', JSON.stringify(todos));
    const linhas = todos.slice(0, 300).map((i, n) => ({ insumoId: i.id, contado: n % 3, unidade: 'kg' as const }));
    const gravacoes = new Map<string, number>();
    const gravarDeVerdade = m.setItem;
    m.setItem = (k, v) => {
      gravacoes.set(k, (gravacoes.get(k) ?? 0) + 1);
      gravarDeVerdade(k, v);
    };
    expect(await r.estoque.inventario({ inventarioId: 'inv-1', linhas, responsavel: 'Dona' })).toEqual({ ajustados: 300, iguais: 0, recusados: [] });
    m.setItem = gravarDeVerdade;
    expect(gravacoes.get('encomendas:movimentacoes')).toBe(1);
    expect(gravacoes.get('encomendas:insumos')).toBe(1);
    expect(gravacoes.get('encomendas:lista-de-compras')).toBe(1);
    const lancadas = (await r.estoque.movimentacoes()).filter((x) => x.origem === 'inventario');
    expect(lancadas).toHaveLength(300);
    const depois = new Map((await r.insumos.listar()).map((i) => [i.id, i]));
    expect(depois.get('zeta-0')).toMatchObject({ saldo: 0, ultimaMovimentacaoEm: expect.any(String) });
    expect(depois.get('zeta-2')!.saldo).toBe(2);
    expect(depois.get('zeta-299')!.saldo).toBe(2);
    expect(depois.get('zeta-300')!.ultimaMovimentacaoEm).toBeUndefined();
    // os contados 0 (nunca informados até agora) entram na lista de compras como zerados; os outros, não
    const naLista = (await r.compras.listar()).map((i) => i.nome);
    expect(naLista).toHaveLength(100);
    expect(naLista).toContain('Insumo Zeta 0');
    expect(naLista).not.toContain('Insumo Zeta 1');
    // salvar de novo: nada é lançado nem gravado
    gravacoes.clear();
    m.setItem = (k, v) => {
      gravacoes.set(k, (gravacoes.get(k) ?? 0) + 1);
      gravarDeVerdade(k, v);
    };
    expect(await r.estoque.inventario({ inventarioId: 'inv-1', linhas, responsavel: 'Dona' })).toEqual({ ajustados: 300, iguais: 0, recusados: [] });
    m.setItem = gravarDeVerdade;
    expect(gravacoes.size).toBe(0);
    expect((await r.estoque.movimentacoes()).filter((x) => x.origem === 'inventario')).toHaveLength(300);
  });
});
