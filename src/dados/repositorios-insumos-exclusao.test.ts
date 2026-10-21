import { describe, expect, it } from 'vitest';
import { MENSAGEM_INSUMO_EM_USO, type DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosLocais, ErroDeAcesso } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novo = (nome: string, extra: Partial<DadosDoInsumo> = {}): DadosDoInsumo => ({ nome, categoria: 'Zeta', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir', ...extra });

describe('excluir ou desativar um insumo (5.9), também no servidor', () => {
  it('sem ligação nenhuma: `usos` vem vazio e `excluir` tira de vez', async () => {
    const r = criarRepositoriosLocais(memoria());
    const zeta = await r.insumos.salvar(novo('Zeta Solto'));
    expect(await r.insumos.usos(zeta.id)).toEqual([]);
    await r.insumos.excluir(zeta.id);
    expect((await r.insumos.listar()).some((i) => i.id === zeta.id)).toBe(false);
    await expect(r.insumos.excluir(zeta.id)).rejects.toThrow('Insumo não encontrado.');
  });

  it('com histórico: `excluir` recusa (mesmo chamado direto) e sugere desativar; desativar e reativar guardam e não mexem no saldo', async () => {
    const r = criarRepositoriosLocais(memoria());
    const zeta = await r.insumos.salvar(novo('Zeta Usado'));
    await r.estoque.lancar({ alvo: 'insumo', alvoId: zeta.id, tipo: 'compra', quantidade: 100, chaveDaOperacao: 'op-1' });
    expect(await r.insumos.usos(zeta.id)).toEqual(['Tem histórico de movimentações.']);
    await expect(r.insumos.excluir(zeta.id)).rejects.toThrow(new ErroDeAcesso(MENSAGEM_INSUMO_EM_USO));
    expect((await r.insumos.listar()).find((i) => i.id === zeta.id)).toMatchObject({ saldo: 100 });

    const desativado = await r.insumos.definirAtivo(zeta.id, false);
    expect(desativado).toMatchObject({ ativo: false, saldo: 100 });
    // salvar o cadastro de novo não reativa
    await r.insumos.salvar({ ...desativado, precoPorEmbalagem: 30 });
    expect((await r.insumos.listar()).find((i) => i.id === zeta.id)).toMatchObject({ ativo: false });
    const reativado = await r.insumos.definirAtivo(zeta.id, true);
    expect(reativado).not.toHaveProperty('ativo');
    expect(reativado.saldo).toBe(100);
  });

  it('ingrediente de receita da planilha ou de receita nova, e item da lista de compras, também prendem', async () => {
    const r = criarRepositoriosLocais(memoria());
    const manteiga = (await r.insumos.listar()).find((i) => i.nome === 'Manteiga sem sal')!;
    expect((await r.insumos.usos(manteiga.id)).some((u) => u.startsWith('Usado na receita '))).toBe(true);
    await expect(r.insumos.excluir(manteiga.id)).rejects.toThrow(MENSAGEM_INSUMO_EM_USO);

    const zeta = await r.insumos.salvar(novo('Zeta da receita'));
    await r.receitas.criar({ titulo: 'Bolo Zeta', categoria: 'Sobremesas', rendimento: { quantidade: 1, unidade: 'kg' }, componentes: [{ tipo: 'insumo', id: zeta.id, quantidade: 100, unidade: 'g' }] });
    expect(await r.insumos.usos(zeta.id)).toEqual(['Usado na receita Bolo Zeta.']);

    const lista = await r.insumos.salvar(novo('Zeta da Lista'));
    await r.compras.adicionarManual({ nome: 'Zeta da Lista', unidade: 'g', quantidade: 200 });
    expect(await r.insumos.usos(lista.id)).toEqual(['Está na lista de compras.']);
  });

  it('o insumo excluído não volta quando o registro da planilha roda de novo (ao religar o servidor)', async () => {
    const r = criarRepositoriosLocais(memoria());
    const item = { linha: 1, codigo: 'MPZT001', nome: 'Zeta da planilha', categoria: 'SECOS', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1 };
    await r.insumos.registrarDaPlanilha([item]);
    const zeta = (await r.insumos.listar()).find((i) => i.nome === 'Zeta da planilha')!;
    await r.insumos.excluir(zeta.id);
    const relatorio = await r.insumos.registrarDaPlanilha([item]);
    expect(relatorio.criados).toBe(0);
    expect((await r.insumos.listar()).some((i) => i.nome === 'Zeta da planilha')).toBe(false);
    // criar de novo pela tela, com o mesmo nome, vale (a dona quis)
    await r.insumos.salvar(novo('Zeta da planilha'));
    expect((await r.insumos.listar()).filter((i) => i.nome === 'Zeta da planilha')).toHaveLength(1);
  });

  it('desativado não entra na verificação automática do estoque (não pede compra)', async () => {
    const r = criarRepositoriosLocais(memoria());
    const zeta = await r.insumos.salvar(novo('Zeta Parado', { estoqueMinimo: 500 }));
    await r.insumos.definirAtivo(zeta.id, false);
    await r.compras.verificarEstoque();
    expect((await r.compras.listar()).some((i) => i.nome === 'Zeta Parado')).toBe(false);
  });
});
