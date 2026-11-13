/**
 * A semeadura da biblioteca dos modelos (só na memória: o script de verdade roda depois, com a dona): o ensaio não grava
 * nada; a cópia leva o catálogo do Regra 3 com os mesmos ids e sem o estoque, e nunca pedidos nem clientes; a loja Regra 3
 * fica igual; rodar de novo recusa; e a lista de Modelos festa salva de uma loja fica igual antes e depois.
 */
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Insumo } from '@/dominio/insumos';
import type { Produto } from '@/dominio/produtos';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { CHAVE_RECEITAS_OFERECIDAS } from './plataforma';
import { conferirModelosDaLoja, MENSAGEM_BIBLIOTECA_JA_SEMEADA, semearBiblioteca } from './semear-biblioteca';

const LOJA = '11111111-1111-4111-8111-111111111111';
const [P1, P2, P3] = PRODUTOS_DA_PLANILHA;
const FOTO = JSON.stringify(`data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`);

function montar() {
  const bancos = criarBancosNaMemoria();
  const r3 = bancos.armazenamentoDe(REGRA_3);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'foto-1', tipo: 'image/png', miniatura: 'foto-1p' }] } : p.id === P3.id ? { ...p, disponibilidade: 'oculto' } : p))));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:foto-1', FOTO);
  r3.setItem('encomendas:produto-midia:foto-1p', FOTO);
  r3.setItem(CHAVE_RECEITAS_OFERECIDAS, JSON.stringify([P2.receitaId]));
  r3.setItem('encomendas:pedidos', JSON.stringify([{ id: 'pedido-do-r3' }]));
  r3.setItem('encomendas:contas', JSON.stringify([{ id: 'cliente-do-r3' }]));
  // uma loja com uma cópia marcada e uma cópia antiga (o mesmo id, sem marca)
  bancos.armazenamentoDe(LOJA).setItem('encomendas:produtos', JSON.stringify([{ ...P1, id: 'copia-p1', origemNoRegra3: P1.id }, P2]));
  bancos.armazenamentoDe(LOJA).setItem('encomendas:receitas', '[]');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined });
  return { bancos, r3, bib: bancos.armazenamentoDe(BIBLIOTECA), fonte };
}
const tudo = (arm: Storage) => Object.fromEntries(Array.from({ length: arm.length }, (_, i) => arm.key(i)!).sort().map((k) => [k, arm.getItem(k)]));

describe('semear a biblioteca', () => {
  it('o ensaio só conta (nada é gravado)', async () => {
    const { fonte, bib } = montar();
    const r = await semearBiblioteca(fonte);
    expect(r.executado).toBe(false);
    expect(r.contagens).toMatchObject({ produtos: PRODUTOS_DA_PLANILHA.length, arquivos: 2 });
    expect(r.contagens.insumos).toBeGreaterThan(0);
    expect(r.copiadasComoEstao).toEqual(expect.arrayContaining([CHAVE_RECEITAS_OFERECIDAS, 'encomendas:descricoes-semeadas']));
    expect(bib.length).toBe(0);
  });

  it('copia com os mesmos ids, sem estoque, sem pedidos nem clientes; o Regra 3 fica igual; de novo recusa', async () => {
    const { fonte, bib, r3 } = montar();
    const antes = tudo(r3);
    const r = await semearBiblioteca(fonte, { executar: true });
    expect(r.executado).toBe(true);
    expect((JSON.parse(bib.getItem('encomendas:produtos')!) as Produto[]).map((p) => p.id)).toEqual(PRODUTOS_DA_PLANILHA.map((p) => p.id));
    expect(JSON.parse(bib.getItem('encomendas:receitas')!).length).toBeGreaterThan(0);
    const insumos = JSON.parse(bib.getItem('encomendas:insumos')!) as Insumo[];
    expect(insumos.every((i) => i.saldo === 0 && i.ultimaMovimentacaoEm === undefined && !i.naoUso)).toBe(true);
    expect(bib.getItem('encomendas:produto-midia:foto-1')).toBe(FOTO);
    expect(bib.getItem('encomendas:produto-midia:foto-1p')).toBe(FOTO);
    expect(bib.getItem(CHAVE_RECEITAS_OFERECIDAS)).toBe(JSON.stringify([P2.receitaId]));
    expect(bib.getItem('encomendas:pedidos')).toBeNull();
    expect(bib.getItem('encomendas:contas')).toBeNull();
    expect(tudo(r3)).toEqual(antes);
    await expect(semearBiblioteca(fonte, { executar: true })).rejects.toThrow(MENSAGEM_BIBLIOTECA_JA_SEMEADA);
    await expect(semearBiblioteca(fonte)).rejects.toThrow(MENSAGEM_BIBLIOTECA_JA_SEMEADA);
  });

  it('a conferência: a lista de Modelos festa salva da loja é a mesma antes (do Regra 3) e depois (da biblioteca)', async () => {
    const { fonte } = montar();
    await semearBiblioteca(fonte, { executar: true });
    const { antes, depois, iguais } = await conferirModelosDaLoja(fonte, LOJA);
    expect(iguais).toBe(true);
    expect(depois.produtos.filter((p) => p.noBuffet).map((p) => p.id).sort()).toEqual([P1.id, P2.id].sort());
    // o fora da vitrine (P3) continua de fora; a receita oferecida continua oferecida
    expect(depois.produtos.map((p) => p.id)).not.toContain(P3.id);
    expect(depois.receitas.map((x) => x.id)).toEqual([P2.receitaId]);
    expect(antes).toEqual(depois);
  });
});
