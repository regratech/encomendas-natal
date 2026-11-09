/**
 * Novidades do Regra 3 (desenho `2026-11-09-central-de-avisos`, item 1) nos repositórios: com
 * `registrarNovidadesDoRegra3` (só o Regra 3), criar ou mudar um produto ou uma receita entra no registro, na mesma
 * gravação; gravar sem mudar nada não entra; sem a opção (os outros buffets), nada é registrado.
 */
import { describe, expect, it, vi } from 'vitest';
import type { DadosDoProdutoNovo } from '@/dominio/cadastro-de-produto';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3, registroGuardado } from '@/dominio/novidades-do-regra3';
import { criarRepositoriosLocais } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const DADOS: DadosDoProdutoNovo = { nome: 'Rabanada recheada', categoria: 'Sobremesas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 48.5 };
/** Uma receita nova válida (com um insumo da semente). */
const receitaNova = async (r: ReturnType<typeof criarRepositoriosLocais>) => {
  const [insumo] = await r.insumos.listar();
  return r.receitas.criar({ titulo: 'Creme de baunilha', categoria: 'Sobremesas', componentes: [{ tipo: 'insumo', id: insumo.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 1, unidade: 'kg' } });
};
const registro = (m: Storage) => registroGuardado(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3));

describe('novidades do Regra 3 nos repositórios', () => {
  it('produto novo e alterado (uma entrada no dia); gravar igual não registra', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m, { registrarNovidadesDoRegra3: true });
    const p = await r.produtos.criar(DADOS);
    expect(registro(m).entradas.map((e) => [e.tipo, e.item, e.itemId, e.nome])).toEqual([['produto-novo', 'produto', p.id, 'Rabanada recheada']]);
    const antes = m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3);
    const guardado = (await r.produtos.listar()).find((x) => x.id === p.id)!;
    await r.produtos.salvar(guardado);
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBe(antes);
    // os mesmos campos noutra ordem (como a tela pode mandar): também não
    await r.produtos.salvar(Object.fromEntries(Object.entries(guardado).reverse()) as typeof guardado);
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBe(antes);
    // um produto da semente, mudado: "Produto alterado"
    const outro = (await r.produtos.listar()).find((x) => x.id !== p.id)!;
    await r.produtos.salvar({ ...outro, descricao: 'Nova descrição' });
    expect(registro(m).entradas.map((e) => [e.tipo, e.itemId])).toEqual([
      ['produto-alterado', outro.id],
      ['produto-novo', p.id],
    ]);
  });

  it('receita nova e receita alterada', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m, { registrarNovidadesDoRegra3: true });
    const nova = await receitaNova(r);
    const antiga = (await r.receitas.listar()).find((x) => x.id !== nova.id)!;
    await r.receitas.salvar({ ...antiga, titulo: `${antiga.titulo} especial` });
    expect(registro(m).entradas.map((e) => [e.tipo, e.item, e.itemId, e.nome])).toEqual([
      ['receita-alterada', 'receita', antiga.id, `${antiga.titulo} especial`],
      ['receita-nova', 'receita', nova.id, 'Creme de baunilha'],
    ]);
    const antes = m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3);
    await r.receitas.salvar((await r.receitas.listar()).find((x) => x.id === antiga.id)!);
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBe(antes);
  });

  it('mudar só a vitrine (esgotado, fora da vitrine) não é "Produto alterado" (decisão da dona)', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m, { registrarNovidadesDoRegra3: true });
    const [p] = await r.produtos.listar();
    await r.produtos.salvar({ ...p, disponibilidade: 'esgotado' });
    await r.produtos.salvar({ ...p, disponibilidade: 'oculto', ativo: false });
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
    await r.produtos.salvar({ ...p, disponibilidade: 'a-venda', nome: `${p.nome} especial` });
    expect(registro(m).entradas.map((e) => [e.tipo, e.itemId])).toEqual([['produto-alterado', p.id]]);
  });

  it('a planilha (importação) também entra: a receita e o produto criados, uma entrada por item por dia', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m, { registrarNovidadesDoRegra3: true });
    const [insumo] = await r.insumos.listar();
    const linhas = (...celulas: Record<string, string | number>[]) => celulas.map((c, i) => ({ linha: i + 2, celulas: c }));
    await r.importacao.aplicarReceitas({ linhas: linhas({ receita: 'Pralinê de castanha', categoria: 'Sobremesas', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: insumo.nome, quantidade: 1, unidade: 'kg' }) });
    await r.importacao.aplicarProdutos({ linhas: linhas({ nome: 'Pralinê', categoria: 'Sobremesas', preco: '35,90', receita: 'Pralinê de castanha' }) });
    await r.importacao.aplicarProdutos({ linhas: linhas({ nome: 'Pralinê', preco: 39 }) });
    expect(registro(m).entradas.map((e) => [e.tipo, e.nome])).toEqual([
      ['produto-novo', 'Pralinê'],
      ['receita-nova', 'Pralinê de castanha'],
    ]);
  });

  it('o registro nunca faz a gravação falhar', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m, { registrarNovidadesDoRegra3: true });
    const gravar = m.setItem.bind(m);
    m.setItem = (k, v) => {
      if (k === CHAVE_DAS_NOVIDADES_DO_REGRA3) throw new Error('cheio');
      gravar(k, v);
    };
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const p = await r.produtos.criar(DADOS);
    expect((await r.produtos.listar()).some((x) => x.id === p.id)).toBe(true);
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });

  it('sem a opção (os outros buffets), nada é registrado', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.produtos.criar(DADOS);
    await receitaNova(r);
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
  });
});
