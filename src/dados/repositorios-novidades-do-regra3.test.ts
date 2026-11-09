/**
 * Novidades do Regra 3 (desenho `2026-11-09-central-de-avisos`, item 1) nos repositórios: com
 * `registrarNovidadesDoRegra3` (só o Regra 3), criar ou mudar um produto ou uma receita entra no registro, na mesma
 * gravação; gravar sem mudar nada não entra; sem a opção (os outros buffets), nada é registrado.
 */
import { describe, expect, it } from 'vitest';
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

  it('sem a opção (os outros buffets), nada é registrado', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.produtos.criar(DADOS);
    await receitaNova(r);
    expect(m.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
  });
});
