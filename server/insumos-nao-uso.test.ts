/**
 * A marca "Não uso" pela API em memória (pedido da dona de 03/11/2026): salvar com a marca grava `naoUso`; salvar de
 * novo sem ela tira o campo (desmarcar a caixa da ficha volta o insumo às compras automáticas).
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

describe('"Não uso" no servidor', () => {
  it('marcar grava naoUso: true; salvar sem a marca tira o campo', async () => {
    const adm = navegador(criarAppDeTeste(criarArmazenamento()));
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const salvo = await repos.insumos.salvar({ nome: 'Leite Teta', categoria: 'Zeta', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir', naoUso: true });
    const lido = async () => (await repos.insumos.listar()).find((i) => i.id === salvo.id)!;
    expect((await lido()).naoUso).toBe(true);
    const { naoUso: _marca, ...semMarca } = await lido();
    await repos.insumos.salvar(semMarca);
    expect('naoUso' in (await lido())).toBe(false);
  });
});
