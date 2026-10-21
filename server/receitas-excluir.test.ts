/**
 * Excluir receita (pedido da dona de 21/10/2026), pela API em memória: só o administrador; a receita em uso é recusada
 * no servidor com a mensagem de onde ela está ligada.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';

describe('receitas.excluir no servidor', () => {
  it('só o administrador exclui; o cliente e quem não entrou são recusados sem gravar; a receita em uso fica', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const farinha = await repos.insumos.salvar({ nome: 'Farinha do teste', categoria: 'Teste', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' });
    const receita = await repos.receitas.criar({ titulo: 'Massa do teste', categoria: 'Acompanhamentos', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 1, unidade: 'kg' } });

    const anonimo = navegador(app);
    const cliente = navegador(app);
    await cliente.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const versao = armazenamento.versao();
    const semEntrar = await anonimo.chamar('receitas', 'excluir', receita.id);
    expect([semEntrar.status, await semEntrar.json()]).toEqual([401, { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }]);
    const doCliente = await cliente.chamar('receitas', 'excluir', receita.id);
    expect([doCliente.status, await doCliente.json()]).toEqual([403, { erro: MENSAGEM_SEM_PERMISSAO, acesso: true }]);
    expect(armazenamento.versao()).toBe(versao);
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(true);

    // ligada a um produto: recusada com a mensagem
    const torta = (await repos.produtos.listar()).find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
    await repos.produtos.salvar({ ...torta, receitaId: receita.id });
    await expect(repos.receitas.excluir(receita.id)).rejects.toThrow(`Esta receita não pode ser excluída: está ligada a ${torta.nome} (produto).`);
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(true);

    // solta do produto: o administrador exclui de vez
    await repos.produtos.salvar({ ...torta });
    await repos.receitas.excluir(receita.id);
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(false);
  });
});
