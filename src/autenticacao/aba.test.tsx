/**
 * A vaga da aba (16/10/2026): fica no sessionStorage; a aba duplicada (que copia o sessionStorage da original) percebe
 * que a vaga já está em uso e ganha uma nova, e o acesso do servidor passa a usar nela as sessões da original.
 */
import { describe, expect, it, vi } from 'vitest';

/** Uma "aba": o módulo carregado de novo (o estado dele é da aba). */
async function novaAba() {
  vi.resetModules();
  return import('./aba');
}

describe('a vaga da aba', () => {
  it('fica guardada no sessionStorage e é a mesma enquanto a aba vive', async () => {
    const aba = await novaAba();
    const vaga = aba.abaAtual();
    expect(vaga).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(sessionStorage.getItem('encomendas:aba')).toBe(vaga);
    expect(aba.abaAtual()).toBe(vaga);
    // sem nada guardado (uma aba nova): outra vaga
    sessionStorage.clear();
    expect(aba.abaAtual()).not.toBe(vaga);
  });

  it('sem outra aba com a mesma vaga, nada muda', async () => {
    const aba = await novaAba();
    const vaga = aba.abaAtual();
    expect(await aba.prepararAba(30)).toBeUndefined();
    expect(aba.abaAtual()).toBe(vaga);
  });

  it.runIf(typeof BroadcastChannel === 'function')('a aba duplicada ganha uma vaga nova e sabe de qual veio', async () => {
    const original = await novaAba();
    const vaga = original.abaAtual()!;
    await original.prepararAba(30); // a original já está aberta e ouvindo
    const duplicada = await novaAba(); // copiou o sessionStorage: começa com a mesma vaga
    expect(duplicada.abaAtual()).toBe(vaga);
    expect(await duplicada.prepararAba(500)).toBe(vaga);
    expect(duplicada.abaAtual()).not.toBe(vaga);
  });

  it('o acesso do servidor manda a vaga em todo pedido e, na aba duplicada, passa a usar as sessões da original', async () => {
    vi.resetModules();
    vi.doMock('./aba', () => ({ abaAtual: () => 'vaga-nova-123', prepararAba: async () => 'vaga-antiga-1', entradaDaAbaDeOrigem: () => undefined }));
    const { criarAcessoRemoto } = await import('@/dados/remotos');
    const pedidos: { endereco: string; opcoes?: RequestInit }[] = [];
    const acesso = criarAcessoRemoto('/api', async (endereco, opcoes) => {
      pedidos.push({ endereco, opcoes });
      return new Response(JSON.stringify(endereco === '/api/sessao' ? { adm: false, equipe: null, cliente: null, contas: [{ aba: 'a', nome: 'A', email: 'a@ex.com' }, { aba: 'b', nome: 'B', email: 'b@ex.com' }] } : {}), { status: 200 });
    });
    const estado = await acesso.estado('/entregador');
    expect(estado.contas?.map((c) => c.aba)).toEqual(['a', 'b']);
    await acesso.estado('/entregador');
    expect(pedidos.map((p) => p.endereco)).toEqual(['/api/sessao/usar', '/api/sessao', '/api/sessao']); // a herança, uma vez só
    expect(JSON.parse(String(pedidos[0].opcoes?.body))).toEqual({ de: 'vaga-antiga-1', todas: true });
    expect(new Headers(pedidos[1].opcoes?.headers).get('X-Sessao-Da-Aba')).toBe('vaga-nova-123');
    expect(new Headers(pedidos[1].opcoes?.headers).get('X-Area-Da-Tela')).toBe('entregador');
    await acesso.usarConta('b', '/entregador');
    expect(JSON.parse(String(pedidos[3].opcoes?.body))).toEqual({ de: 'b' });
    vi.doUnmock('./aba');
  });
});
