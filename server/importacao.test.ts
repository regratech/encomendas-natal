/**
 * A importação da planilha padrão pela API em memória (26/10/2026): só o administrador; o servidor refaz a prévia sobre
 * os dados de agora; a mesma planilha de novo não grava nada; o responsável do estoque é quem entrou.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { LinhaBruta, ValorDaCelula } from '@/dominio/importacao';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';

const linhas = (...celulas: Record<string, ValorDaCelula>[]): LinhaBruta[] => celulas.map((c, i) => ({ linha: i + 2, celulas: c }));

describe('importação da planilha no servidor', () => {
  it('só o administrador: o cliente recebe 403 e quem não entrou 401, sem gravar nada', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const cliente = navegador(app);
    await cliente.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const anonimo = navegador(app);
    const versao = armazenamento.versao();
    const dados = { arquivo: 'a', linhas: linhas({ descricao: 'Sal grosso', categoria: 'SECOS', unidade: 'kg', preco: 3 }) };
    for (const metodo of ['aplicarInsumos', 'aplicarEstoque', 'aplicarReceitas', 'aplicarProdutos']) {
      const doCliente = await cliente.chamar('importacao', metodo, dados);
      expect([metodo, doCliente.status, await doCliente.json()]).toEqual([metodo, 403, { erro: MENSAGEM_SEM_PERMISSAO, acesso: true }]);
      const semEntrar = await anonimo.chamar('importacao', metodo, dados);
      expect([metodo, semEntrar.status, await semEntrar.json()]).toEqual([metodo, 401, { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }]);
    }
    expect(armazenamento.versao()).toBe(versao);
  });

  it('as quatro abas: cria, atualiza e, com a mesma planilha de novo, não grava nada nem duplica', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);

    const insumos = linhas(
      { codigo: 'ZZ001', descricao: 'Castanha de baru', categoria: 'OLEAGINOSAS', unidade: 'kg', preco: 'R$ 80,00' },
      { descricao: 'castanha de BARU.', categoria: 'OLEAGINOSAS', unidade: 'kg', preco: 80 },
      { descricao: 'Mel silvestre', categoria: 'SECOS', unidade: 'pote', preco: 10 },
    );
    const r1 = await repos.importacao.aplicarInsumos({ linhas: insumos });
    expect(r1).toMatchObject({ criados: 1, atualizados: 0, semMudanca: 0 });
    expect(r1.recusados.map((r) => r.erros[0])).toEqual(['Repetido na planilha (linha 2).', 'Unidade inválida: pote (use g, kg, ml, L ou und).']);
    const castanha = (await repos.insumos.listar()).filter((i) => i.nome === 'Castanha de baru');
    expect(castanha).toHaveLength(1);
    expect(castanha[0]).toMatchObject({ codigo: 'ZZ001', precoDefinido: true, saldo: 0 });

    // a mesma planilha de novo: nada gravado
    let versao = armazenamento.versao();
    expect(await repos.importacao.aplicarInsumos({ linhas: insumos })).toMatchObject({ criados: 0, atualizados: 0, semMudanca: 1 });
    expect(armazenamento.versao()).toBe(versao);

    // estoque: a contagem vira um ajuste com o nome de quem entrou (não o enviado); de novo, nada
    const contagem = { arquivo: 'arq-1', linhas: linhas({ item: 'ZZ001', quantidade: '1500', unidade: 'g' }), responsavel: 'Nome digitado' };
    expect(await repos.importacao.aplicarEstoque(contagem)).toMatchObject({ atualizados: 1 });
    const movimentacoes = await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: castanha[0].id });
    expect(movimentacoes).toHaveLength(1);
    expect(movimentacoes[0]).toMatchObject({ tipo: 'ajuste', quantidade: 1500, unidade: 'g', motivo: 'Importação de planilha', origem: 'importacao', responsavel: ACESSO_ADM.email, chaveDaOperacao: 'importacao:arq-1:estoque:2' });
    expect((await repos.insumos.listar()).find((i) => i.id === castanha[0].id)!.saldo).toBe(1.5);
    versao = armazenamento.versao();
    expect(await repos.importacao.aplicarEstoque(contagem)).toMatchObject({ atualizados: 0, semMudanca: 1 });
    // outro arquivo com a mesma contagem: o saldo já é o contado, nenhum lançamento
    expect(await repos.importacao.aplicarEstoque({ ...contagem, arquivo: 'arq-2' })).toMatchObject({ atualizados: 0, semMudanca: 1 });
    expect(armazenamento.versao()).toBe(versao);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: castanha[0].id })).toHaveLength(1);

    // receitas: a nova é criada; de novo, nada; o ingrediente que não existe recusa a receita
    const receitas = linhas(
      { receita: 'Pralinê de castanha', categoria: 'Sobremesas', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: 'castanha de baru', quantidade: '0,6', unidade: 'kg' },
      { receita: 'Pão de mel', categoria: 'Sobremesas', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: 'Mel silvestre', quantidade: 1, unidade: 'kg' },
    );
    const passos = linhas({ receita: 'Pralinê de castanha', ordem: 1, texto: 'Torre a castanha.' });
    const r3 = await repos.importacao.aplicarReceitas({ linhas: receitas, passos });
    expect(r3).toMatchObject({ criados: 1, recusados: [{ nome: 'Pão de mel', erros: ['Ingrediente não encontrado: Mel silvestre.'] }] });
    versao = armazenamento.versao();
    expect(await repos.importacao.aplicarReceitas({ linhas: receitas, passos })).toMatchObject({ criados: 0, semMudanca: 1 });
    expect(armazenamento.versao()).toBe(versao);
    const pralines = (await repos.receitas.listar()).filter((r) => r.titulo === 'Pralinê de castanha');
    expect(pralines).toHaveLength(1);
    expect(pralines[0]).toMatchObject({ categoria: 'Sobremesas', passos: ['Torre a castanha.'], componentes: [{ tipo: 'insumo', id: castanha[0].id, quantidade: 0.6, unidade: 'kg' }] });

    // produtos: o novo nasce com preço informado e ligado à receita; o mesmo nome nunca vira um segundo produto
    const produtos = linhas({ nome: 'Pralinê', categoria: 'Sobremesas', preco: '35,90', receita: 'Pralinê de castanha', disponibilidade: 'Fora da vitrine' });
    expect(await repos.importacao.aplicarProdutos({ linhas: produtos })).toMatchObject({ criados: 1 });
    versao = armazenamento.versao();
    expect(await repos.importacao.aplicarProdutos({ linhas: produtos })).toMatchObject({ criados: 0, semMudanca: 1 });
    expect(armazenamento.versao()).toBe(versao);
    expect(await repos.importacao.aplicarProdutos({ linhas: linhas({ nome: 'PRALINÊ', preco: 39 }) })).toMatchObject({ atualizados: 1 });
    const pralinesNaLoja = (await repos.produtos.listar()).filter((p) => p.nome === 'Pralinê');
    expect(pralinesNaLoja).toHaveLength(1);
    expect(pralinesNaLoja[0]).toMatchObject({ criadoNoAdm: true, modoDePreco: 'informado', precoInformado: 39, receitaId: pralines[0].id, disponibilidade: 'oculto' });
  });

  it('o servidor não confia na prévia: o que a tela viu como novo, se já foi criado por outra importação, não duplica', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const [a, b] = [navegador(app), navegador(app)];
    await a.entrarComoAdm();
    await b.entrarComoAdm();
    const planilha = { linhas: linhas({ descricao: 'Fava tonka', categoria: 'SECOS', unidade: 'g', preco: '0,9' }) };
    // as duas pessoas viram "novo" na tela; a segunda a confirmar encontra o item já criado
    const [ra, rb] = await Promise.all([criarRepositoriosRemotos('/api', a.buscar).importacao.aplicarInsumos(planilha), criarRepositoriosRemotos('/api', b.buscar).importacao.aplicarInsumos(planilha)]);
    expect(ra.criados + rb.criados).toBe(1);
    expect(ra.semMudanca + rb.semMudanca).toBe(1);
    expect((await criarRepositoriosRemotos('/api', a.buscar).insumos.listar()).filter((i) => i.nome === 'Fava tonka')).toHaveLength(1);
  });

  it('aba com mais linhas que o limite é recusada inteira', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const muitas = Array.from({ length: 5001 }, (_, i) => ({ linha: i + 2, celulas: { nome: `Produto ${i}`, categoria: 'Tortas', preco: 1 } }));
    await expect(criarRepositoriosRemotos('/api', adm.buscar).importacao.aplicarProdutos({ linhas: muitas })).rejects.toThrow('A aba Produtos tem mais de 5.000 linhas.');
  });
});
