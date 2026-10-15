import { describe, expect, it } from 'vitest';
import { criarApp } from '../../server/app';
import { criarArmazenamento } from '../../server/armazenamento';
import { ORIGEM_ESTOQUE, ORIGEM_MANUAL } from '@/dominio/compras';
import { calcularFicha } from '@/dominio/fichas';
import type { DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosRemotos, versaoDoServidor, type Buscar } from './remotos';
import { ErroDeAcesso } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

/** O app inteiro do servidor, em memória: o "fetch" das telas vai direto para ele. */
function servidor() {
  const app = criarApp(criarArmazenamento());
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), outroNavegador: criarRepositoriosRemotos('/api', buscar), buscar };
}
const acucar: DadosDoInsumo = { nome: 'Açúcar cristal', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, estoqueMinimo: 500, alertaQuando: 'atingir' };

describe('repositórios remotos: insumos, estoque, preparos, receitas novas, compras e importação', () => {
  it('insumos: o servidor cria, valida e devolve os erros das regras com a mesma mensagem', async () => {
    const { repos, outroNavegador } = servidor();
    expect((await repos.insumos.listar()).length).toBeGreaterThan(100); // os das receitas da planilha
    expect(await repos.precos.obter()).toEqual({});
    const criado = await repos.insumos.salvar(acucar);
    expect(criado).toMatchObject({ id: 'acucar-cristal', saldo: 0, precoDefinido: true });
    expect((await outroNavegador.insumos.listar()).find((i) => i.id === criado.id)).toEqual(criado);
    const repetido = await repos.insumos.salvar({ ...acucar }).catch((e: unknown) => e);
    expect(repetido).toBeInstanceOf(ErroDeAcesso);
    expect((repetido as Error).message).toBe('Já existe um insumo com esse nome.');
    await expect(repos.insumos.salvar({ ...acucar, nome: 'Outro', quantidadeNaEmbalagem: 0 })).rejects.toThrow('A quantidade na embalagem precisa ser maior que zero.');
    // o preço editado na tela da receita chega ao insumo
    await repos.precos.definir('Manteiga sem sal', 60);
    expect((await outroNavegador.precos.obter())['manteiga sem sal']).toBe(60);
  });

  it('estoque: lança no servidor, não repete a mesma operação e recusa o que as regras recusam', async () => {
    const { repos, outroNavegador } = servidor();
    const { id } = await repos.insumos.salvar(acucar);
    const compra = { alvo: 'insumo' as const, alvoId: id, tipo: 'compra' as const, quantidade: 2, unidade: 'kg' as const, chaveDaOperacao: 'nota-1' };
    const primeira = await repos.estoque.lancar(compra);
    const repetida = await outroNavegador.estoque.lancar(compra); // o outro navegador reenviou a mesma operação
    expect(repetida).toEqual(primeira);
    expect(primeira).toMatchObject({ saldoDepois: 2000, custoUnitario: 0.02, origem: 'manual', responsavel: '' });
    for (const [nova, mensagem] of [
      [{ ...compra, tipo: 'consumo' as const, quantidade: 3, chaveDaOperacao: 'a' }, 'Saldo insuficiente: a saída é maior que o saldo em estoque.'],
      [{ ...compra, tipo: 'perda' as const, chaveDaOperacao: 'b' }, 'Informe o nome de quem está fazendo o ajuste ou a perda.'],
      [{ ...compra, tipo: 'ajuste' as const, sentido: 'saida' as const, chaveDaOperacao: 'c' }, 'Informe o nome de quem está fazendo o ajuste ou a perda.'],
      [{ ...compra, unidade: 'L' as const, chaveDaOperacao: 'd' }, 'Não dá para converter L em g: são medidas diferentes.'],
    ] as const) {
      const falha = await repos.estoque.lancar(nova).catch((e: unknown) => e);
      expect(falha).toBeInstanceOf(ErroDeAcesso);
      expect((falha as Error).message).toBe(mensagem);
    }
    await repos.estoque.lancar({ ...compra, tipo: 'ajuste', sentido: 'saida', quantidade: 0.5, responsavel: 'Ana', chaveDaOperacao: 'e' });
    expect((await outroNavegador.estoque.movimentacoes({ alvo: 'insumo', alvoId: id })).map((m) => [m.tipo, m.quantidade, m.saldoDepois])).toEqual([['ajuste', -0.5, 1500], ['compra', 2, 2000]]);
    expect(await outroNavegador.estoque.movimentacoes()).toHaveLength(2); // sem filtro: todas
    expect((await repos.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(1500);
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('preparos prontos e receitas novas: custo calculado no servidor e retrato do custo na produção', async () => {
    const { repos, outroNavegador } = servidor();
    const farinha = await repos.insumos.salvar({ nome: 'Farinha especial', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' });
    const receita = await repos.receitas.criar({ titulo: 'Massa Especial', categoria: 'Bases', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 2, unidade: 'kg' } });
    expect(receita).toMatchObject({ id: 'massa-especial', blocos: [] });
    await expect(repos.receitas.criar({ titulo: 'Errada', categoria: '', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'ml' }], rendimento: { quantidade: 1, unidade: 'und' } })).rejects.toBeInstanceOf(ErroDeAcesso);
    const preparo = await repos.preparos.salvar({ nome: 'Massa especial pronta', unidade: 'g', receitaId: receita.id, validade: '3 dias' });
    expect(preparo).toMatchObject({ id: 'massa-especial-pronta', saldo: 0, custoUnitario: 0 });
    const producao = await repos.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 2, unidade: 'kg', origem: `receita:${receita.id}`, chaveDaOperacao: 'p1' });
    expect(producao).toMatchObject({ saldoDepois: 2000, origem: 'receita:massa-especial', custoUnitario: expect.closeTo(0.01, 9) });
    await repos.insumos.salvar({ ...farinha, precoPorEmbalagem: 30 });
    const [lido] = await outroNavegador.preparos.listar();
    expect(lido).toMatchObject({ saldo: 2000, custoCalculado: true, custoAtual: expect.closeTo(0.015, 9) });
    const cadastro = { insumos: await outroNavegador.insumos.listar(), preparos: await outroNavegador.preparos.listar(), receitas: await outroNavegador.receitas.listar() };
    expect(calcularFicha(cadastro.receitas.find((r) => r.id === receita.id)!, cadastro).total).toBeCloseTo(30, 9);
    expect((await outroNavegador.estoque.movimentacoes({ alvo: 'preparo' }))[0].custoUnitario).toBeCloseTo(0.01, 9); // o custo da época fica
    await expect(repos.preparos.salvar({ nome: 'massa ESPECIAL pronta', unidade: 'g' })).rejects.toThrow('Já existe um preparo pronto com esse nome.');
  });

  it('lista de compras: alerta automático, item manual, quantidade editada e a entrada no estoque uma vez só', async () => {
    const { repos, outroNavegador, buscar } = servidor();
    const { id } = await repos.insumos.salvar(acucar); // saldo zero com mínimo de 500 g
    expect(await outroNavegador.compras.listar()).toEqual([{ chave: 'acucar cristal', nome: 'Açúcar cristal', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'g', quantidade: 500, motivo: 'zerado' }] }]);
    // verificar de novo não duplica nem conta como gravação (as telas abertas não releem à toa)
    const versao = await versaoDoServidor('/api', buscar);
    expect(await repos.compras.verificarEstoque()).toHaveLength(1);
    expect(await versaoDoServidor('/api', buscar)).toBe(versao);

    await repos.compras.adicionarManual({ nome: 'Açúcar cristal', unidade: 'kg', quantidade: 1 });
    await repos.compras.adicionarManual({ nome: 'açúcar CRISTAL', unidade: 'kg', quantidade: 1 });
    await repos.compras.definirQuantidade('acucar cristal', ORIGEM_MANUAL, 'kg', 2);
    const [item] = await outroNavegador.compras.listar();
    expect(item.partes.map((p) => [p.origem, p.unidade, p.quantidade])).toEqual([[ORIGEM_ESTOQUE, 'g', 500], [ORIGEM_MANUAL, 'kg', 2]]);

    await expect(repos.compras.registrarEntrada('acucar cristal')).rejects.toThrow('Não há compra deste item esperando a entrada no estoque.');
    await repos.compras.comprar('acucar cristal');
    const entrada = await repos.compras.registrarEntrada('acucar cristal', { responsavel: 'Ana' });
    expect(entrada).toMatchObject({ tipo: 'compra', quantidade: 2500, saldoDepois: 2500, responsavel: 'Ana', origem: 'compra:acucar cristal' });
    const segunda = await outroNavegador.compras.registrarEntrada('acucar cristal').catch((e: unknown) => e);
    expect(segunda).toBeInstanceOf(ErroDeAcesso);
    expect((await repos.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(2500);
    expect(await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: id })).toHaveLength(1);

    // o saldo cai abaixo do mínimo: o alerta volta sozinho, como um pedido novo
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'consumo', quantidade: 2.2, unidade: 'kg', chaveDaOperacao: 'uso-1' });
    const estoque = (await outroNavegador.compras.listar())[0].partes.find((p) => p.origem === ORIGEM_ESTOQUE)!;
    expect(estoque).toMatchObject({ motivo: 'minimo', quantidade: expect.closeTo(200, 6) });
    expect(estoque.comprada).toBeUndefined();
  });

  it('o que falta para uma receita vai para a lista pela origem da receita', async () => {
    const { repos } = servidor();
    const faltas = await repos.compras.adicionarFaltasDaReceita('torta-de-limao-e-merengue', 2);
    expect(faltas.length).toBeGreaterThan(5);
    expect(faltas.every((f) => f.tipo === 'insumo' && f.id !== null && f.saldo === 0)).toBe(true);
    const lista = await repos.compras.listar();
    expect(lista).toHaveLength(faltas.length);
    expect(lista.every((i) => i.partes.length === 1 && i.partes[0].origem === 'receita:torta-de-limao-e-merengue')).toBe(true);
    await repos.compras.adicionarFaltasDaReceita('torta-de-limao-e-merengue', 2);
    expect(await repos.compras.listar()).toEqual(lista);
  });

  it('importação: a prévia não grava; confirmar grava e devolve o relatório', async () => {
    const { repos, outroNavegador, buscar } = servidor();
    const linhas = [
      ['Item', 'Grupo', 'Un', 'Qtd', 'Custo'],
      ['Açúcar cristal', 'Secos', 'kg', 5, 'R$ 24,50'],
      ['Manteiga sem sal', 'Laticínios', 'kg', '1', '62,00'],
      ['Fermento', 'Secos', 'pote', '1', '8'],
      ['Açúcar Cristal', 'Secos', 'kg', '1', '6'],
      [null, null, null, null, null],
    ];
    const mapa = { colunas: { nome: 0, categoria: 1, unidade: 2, precoPorEmbalagem: 4 }, primeiraLinha: 1 };
    const versao = await versaoDoServidor('/api', buscar);
    const previa = await repos.importacao.previa(linhas, mapa);
    expect(previa).toMatchObject({ criar: 1, atualizar: 1, rejeitar: 2 });
    expect(previa.linhas.map((l) => [l.linha, l.acao])).toEqual([[2, 'criar'], [3, 'atualizar'], [4, 'rejeitar'], [5, 'rejeitar']]);
    expect(previa.linhas[3].erros).toEqual(['Nome repetido no arquivo (já está na linha 2).']);
    expect(await versaoDoServidor('/api', buscar)).toBe(versao);

    const relatorio = await repos.importacao.confirmar(linhas, mapa, [3]);
    expect(relatorio.criados).toEqual([{ linha: 2, nome: 'Açúcar cristal' }]);
    expect(relatorio.atualizados).toEqual([{ linha: 3, nome: 'Manteiga sem sal' }]);
    expect(relatorio.rejeitados.map((r) => r.linha)).toEqual([4, 5]);
    const precos = await outroNavegador.precos.obter();
    expect(precos['acucar cristal']).toBe(24.5); // preço por unidade
    expect(precos['manteiga sem sal']).toBe(62);
    expect((await outroNavegador.insumos.listar()).filter((i) => i.precoDefinido)).toHaveLength(2);
  });
});
