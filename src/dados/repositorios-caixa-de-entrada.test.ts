/**
 * A caixa de entrada, "Meu buffet" (09/11/2026): a encomenda nova e o produto que esgotou entram na caixa do buffet na
 * mesma gravação do que aconteceu.
 */
import { describe, expect, it } from 'vitest';
import { caixaGuardada, CHAVE_DA_CAIXA_DO_BUFFET } from '@/dominio/caixa-de-entrada';
import type { NovoPedido } from '@/dominio/pedidos';
import { comDisponibilidade } from '@/dominio/produtos';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { criarRepositoriosLocais } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novo: NovoPedido = {
  contaId: 'c1',
  itens: [],
  subtotal: 10,
  total: 10,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'B', cidade: 'C', uf: 'SP' },
};
const caixa = (m: Storage) => caixaGuardada(m.getItem(CHAVE_DA_CAIXA_DO_BUFFET));

describe('caixa de entrada: Meu buffet', () => {
  it('a encomenda nova entra na caixa, com o número e o id', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const a = await r.pedidos.criar({ ...novo });
    const b = await r.pedidos.criar({ ...novo });
    const itens = caixa(m).itens;
    expect(itens.map((i) => [i.tipo, i.numero, i.pedidoId])).toEqual([
      ['pedido-novo', b.numero, b.id],
      ['pedido-novo', a.numero, a.id],
    ]);
    expect(new Set(itens.map((i) => i.id)).size).toBe(2);
    expect(Number.isNaN(Date.parse(itens[0].em))).toBe(false);
  });

  it('a encomenda cancelada pelo buffet entra na caixa (decisão da dona, 09/11/2026); cancelar de novo a já cancelada não repete', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const a = await r.pedidos.criar({ ...novo });
    await r.pedidos.cancelar(a.id);
    await r.pedidos.cancelar(a.id).catch(() => undefined);
    const cancelados = caixa(m).itens.filter((i) => i.tipo === 'pedido-cancelado');
    expect(cancelados.map((i) => [i.numero, i.pedidoId])).toEqual([[a.numero, a.id]]);
  });

  it('um pedido recusado não entra', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await expect(r.pedidos.criar({ ...novo, comprovante: undefined })).rejects.toThrow();
    expect(m.getItem(CHAVE_DA_CAIXA_DO_BUFFET)).toBeNull();
  });

  it('o produto que passa a "Esgotado visível" entra uma vez; continuar esgotado ou voltar à venda não entra', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const beef = (await r.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await r.produtos.salvar({ ...beef, nome: 'Beef Wellington' });
    expect(m.getItem(CHAVE_DA_CAIXA_DO_BUFFET)).toBeNull();
    await r.produtos.salvar(comDisponibilidade(beef, 'esgotado'));
    await r.produtos.salvar({ ...comDisponibilidade(beef, 'esgotado'), descricao: 'outra' });
    await r.produtos.salvar(comDisponibilidade(beef, 'a-venda'));
    await r.produtos.salvar(comDisponibilidade(beef, 'oculto'));
    expect(caixa(m).itens.map((i) => [i.tipo, i.produtoId, i.produto])).toEqual([['produto-esgotado', 'beef-wellington', beef.nome]]);
  });

  it('o produto novo já cadastrado como esgotado não entra (não esgotou)', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const beef = (await r.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await r.produtos.salvar({ ...comDisponibilidade(beef, 'esgotado'), id: 'outro-beef' });
    expect(m.getItem(CHAVE_DA_CAIXA_DO_BUFFET)).toBeNull();
  });
});
