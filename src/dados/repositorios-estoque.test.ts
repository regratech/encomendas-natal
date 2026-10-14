import { describe, expect, it } from 'vitest';
import { ORIGEM_ESTOQUE, ORIGEM_MANUAL, origemDaReceita, origemDoProduto } from '@/dominio/compras';
import { calcularReceita, custoDoProduto, origemDoCusto } from '@/dominio/custos';
import { calcularFicha } from '@/dominio/fichas';
import type { DadosDoInsumo } from '@/dominio/insumos';
import { criarRepositoriosLocais, ErroDeAcesso } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
/** Conta as gravações: verificar o estoque sem nada mudar não pode gravar (as telas releriam tudo à toa). */
function memoriaContada() {
  const m = memoria();
  let gravacoes = 0;
  const contada: Storage = { ...m, get length() { return m.length; }, setItem: (k, v) => { gravacoes++; m.setItem(k, v); } };
  return { armazenamento: contada, gravacoes: () => gravacoes };
}
const acucar: DadosDoInsumo = { nome: 'Açúcar cristal', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, estoqueMinimo: 500, alertaQuando: 'atingir' };
let chave = 0;
const op = () => `op-${++chave}`;

describe('insumos ligados às receitas da planilha', () => {
  it('começa com um insumo por ingrediente das receitas e nenhum custo muda', async () => {
    const r = criarRepositoriosLocais(memoria());
    const insumos = await r.insumos.listar();
    expect(insumos.length).toBeGreaterThan(100);
    expect(insumos.every((i) => i.precoDefinido === false && i.saldo === 0)).toBe(true);
    expect(await r.precos.obter()).toEqual({});
    const [produtos, receitas, precos] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter()]);
    for (const p of produtos) {
      const receita = receitas.find((x) => x.id === p.receitaId);
      expect(origemDoCusto(p, receita, precos)).toBe('planilha');
      expect(custoDoProduto(p, receita, precos)).toBe(p.custo);
    }
  });
  it('salvar um insumo da planilha sem mexer no preço, e movimentar o estoque, não muda custo nenhum', async () => {
    const r = criarRepositoriosLocais(memoria());
    const manteiga = (await r.insumos.listar()).find((i) => i.nome === 'Manteiga sem sal')!;
    await r.insumos.salvar({ ...manteiga, categoria: 'Laticínios', estoqueMinimo: 1 });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: manteiga.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: op() });
    expect(await r.precos.obter()).toEqual({});
    expect((await r.insumos.listar()).find((i) => i.id === manteiga.id)).toMatchObject({ categoria: 'Laticínios', saldo: 2, precoDefinido: false });
  });
  it('mudar o preço do insumo atualiza o custo das receitas e do produto que o usam', async () => {
    const r = criarRepositoriosLocais(memoria());
    const receita = (await r.receitas.listar()).find((x) => x.id === 'torta-de-limao-e-merengue')!;
    const produto = (await r.produtos.listar()).find((p) => p.receitaId === receita.id)!;
    const antes = calcularReceita(receita, await r.precos.obter());
    const manteiga = (await r.insumos.listar()).find((i) => i.nome === 'Manteiga sem sal')!;
    await r.insumos.salvar({ ...manteiga, categoria: 'Laticínios', unidade: 'g', quantidadeNaEmbalagem: 200, precoPorEmbalagem: 12 }); // R$ 60/kg (era 50)
    const precos = await r.precos.obter();
    expect(Object.keys(precos)).toEqual(['manteiga sem sal']);
    expect(precos['manteiga sem sal']).toBeCloseTo(60, 9);
    const depois = calcularReceita(receita, precos);
    expect(depois[1].total - antes[1].total).toBeCloseTo(1, 6); // 100 g de manteiga na Base doce
    expect(origemDoCusto(produto, receita, precos)).toBe('receita');
    expect(custoDoProduto(produto, receita, precos)).not.toBe(produto.custo);
  });
  it('`precos.definir` (edição na tela da receita) atualiza o insumo, sem mexer na embalagem', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.precos.definir('Manteiga  sem SAL', 60);
    const manteiga = (await criarRepositoriosLocais(m).insumos.listar()).find((i) => i.nome === 'Manteiga sem sal')!;
    expect(manteiga).toMatchObject({ unidade: 'kg', quantidadeNaEmbalagem: 1, precoPorEmbalagem: 60, precoDefinido: true });
    expect(await r.precos.obter()).toEqual({ 'manteiga sem sal': 60 });
    // ingrediente que ainda não era insumo vira um
    await r.precos.definir('Ingrediente Novo', 12);
    expect((await r.insumos.listar()).find((i) => i.nome === 'Ingrediente Novo')).toMatchObject({ precoPorEmbalagem: 12, precoDefinido: true, saldo: 0 });
    expect((await r.precos.obter())['ingrediente novo']).toBe(12);
    await expect(r.precos.definir('Sal refinado', -1)).rejects.toThrow(ErroDeAcesso);
  });
  it('os preços que já estavam editados (dados antigos) viram insumos com preço definido; nada é apagado', async () => {
    const m = memoria();
    m.setItem('encomendas:precos-ingredientes', JSON.stringify({ 'manteiga sem sal': 60, 'ingrediente antigo': 9 }));
    const r = criarRepositoriosLocais(m);
    expect(await r.precos.obter()).toEqual({ 'manteiga sem sal': 60, 'ingrediente antigo': 9 });
    const insumos = await r.insumos.listar();
    expect(insumos.find((i) => i.nome === 'Manteiga sem sal')).toMatchObject({ precoPorEmbalagem: 60, precoDefinido: true });
    expect(insumos.filter((i) => i.precoDefinido)).toHaveLength(2);
    // depois de uma gravação, continua tudo lá
    await r.precos.definir('Sal refinado', 4);
    expect(await criarRepositoriosLocais(m).precos.obter()).toEqual({ 'manteiga sem sal': 60, 'ingrediente antigo': 9, 'sal refinado': 4 });
    expect(m.getItem('encomendas:precos-ingredientes')).not.toBeNull();
  });
  it('ingrediente novo numa receita da planilha ganha o seu insumo ao ler', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.precos.definir('Sal refinado', 4); // já há insumos guardados
    const receita = (await r.receitas.listar())[1];
    const bloco = receita.blocos[0];
    await r.receitas.salvar({ ...receita, blocos: [{ ...bloco, ingredientes: [...bloco.ingredientes, ['Raspas de tangerina', 5, 'ml', 1, 5, 80, 0.4]], ligacoes: [...bloco.ligacoes, null] }, ...receita.blocos.slice(1)] });
    expect((await r.insumos.listar()).find((i) => i.nome === 'Raspas de tangerina')).toMatchObject({ unidade: 'L', precoPorEmbalagem: 80, precoDefinido: false });
  });
});

describe('cadastro de insumos', () => {
  it('o aviso antigo "ao ficar abaixo" é lido como "quando restar a quantidade ou menos" (a quantidade fica)', async () => {
    const guardado = memoria();
    const r = criarRepositoriosLocais(guardado);
    const criado = await r.insumos.salvar({ ...acucar, estoqueMinimo: 5 });
    guardado.setItem('encomendas:insumos', JSON.stringify((await r.insumos.listar()).filter((i) => i.id === criado.id).map((i) => ({ ...i, alertaQuando: 'abaixo' }))));
    expect((await r.insumos.listar()).find((i) => i.id === criado.id)).toMatchObject({ estoqueMinimo: 5, alertaQuando: 'atingir' });
  });
  it('cria com id próprio, valida e recusa nome repetido', async () => {
    const r = criarRepositoriosLocais(memoria());
    const criado = await r.insumos.salvar(acucar);
    expect(criado).toMatchObject({ id: 'acucar-cristal', saldo: 0, precoDefinido: true });
    await expect(r.insumos.salvar({ ...acucar, nome: 'AÇÚCAR  cristal' })).rejects.toThrow('Já existe um insumo com esse nome.');
    await expect(r.insumos.salvar({ ...acucar, nome: 'Sal refinado' })).rejects.toThrow('Já existe um insumo com esse nome.'); // o da planilha
    await expect(r.insumos.salvar({ ...acucar, nome: '', precoPorEmbalagem: -1 })).rejects.toThrow('Informe o nome. O preço de compra não pode ser negativo.');
    await expect(r.insumos.salvar({ ...acucar, nome: 'Outro', quantidadeNaEmbalagem: 0 })).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(r.insumos.salvar({ ...acucar, id: 'nao-existe' })).rejects.toThrow('Insumo não encontrado.');
  });
  it('o saldo não é campo do cadastro: salvar nunca o muda', async () => {
    const r = criarRepositoriosLocais(memoria());
    const criado = await r.insumos.salvar(acucar);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: criado.id, tipo: 'compra', quantidade: 3, unidade: 'kg', chaveDaOperacao: op() });
    const salvo = await r.insumos.salvar({ ...criado, saldo: 99999, categoria: 'Açúcares' } as DadosDoInsumo);
    expect(salvo).toMatchObject({ saldo: 3000, categoria: 'Açúcares' });
    expect(await r.estoque.conferir()).toEqual([]);
  });
});

describe('estoque por movimentações', () => {
  it('lança, guarda o histórico (a mais nova primeiro) e o saldo do insumo', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const { id } = await r.insumos.salvar(acucar);
    const compra = await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'compra', quantidade: 2, unidade: 'kg', chaveDaOperacao: op(), origem: 'nota 123' });
    expect(compra).toMatchObject({ quantidade: 2, unidade: 'kg', saldoDepois: 2000, unidadeDoSaldo: 'g', custoUnitario: 0.02, origem: 'nota 123' });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'perda', quantidade: 100, responsavel: 'Ana', chaveDaOperacao: op() });
    const outro = criarRepositoriosLocais(m);
    expect((await outro.insumos.listar()).find((i) => i.id === id)).toMatchObject({ saldo: 1900 });
    const historico = await outro.estoque.movimentacoes({ alvo: 'insumo', alvoId: id });
    expect(historico.map((x) => [x.tipo, x.quantidade, x.saldoDepois])).toEqual([['perda', -100, 1900], ['compra', 2, 2000]]);
    expect(await outro.estoque.movimentacoes({ alvo: 'preparo' })).toEqual([]);
    expect(await outro.estoque.movimentacoes()).toHaveLength(2);
    expect(await outro.estoque.conferir()).toEqual([]);
  });
  it('a mesma operação repetida não lança duas vezes', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    const nova = { alvo: 'insumo' as const, alvoId: id, tipo: 'compra' as const, quantidade: 1000, chaveDaOperacao: 'entrada-da-nota-7' };
    const primeira = await r.estoque.lancar(nova);
    const segunda = await r.estoque.lancar(nova);
    expect(segunda.id).toBe(primeira.id);
    expect(await r.estoque.movimentacoes()).toHaveLength(1);
    expect((await r.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(1000);
  });
  it('recusa saldo negativo, ajuste/perda sem responsável, unidade de outra grandeza e alvo que não existe; nada é gravado', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'compra', quantidade: 500, chaveDaOperacao: op() });
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'consumo', quantidade: 501, chaveDaOperacao: op() })).rejects.toThrow('Saldo insuficiente');
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'ajuste', sentido: 'saida', quantidade: 10, chaveDaOperacao: op() })).rejects.toThrow('Informe o nome de quem');
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'perda', quantidade: 10, chaveDaOperacao: op() })).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'compra', quantidade: 1, unidade: 'L', chaveDaOperacao: op() })).rejects.toThrow('são medidas diferentes');
    await expect(r.estoque.lancar({ alvo: 'insumo', alvoId: 'nao-existe', tipo: 'compra', quantidade: 1, chaveDaOperacao: op() })).rejects.toThrow('Insumo não encontrado.');
    expect(await r.estoque.movimentacoes()).toHaveLength(1);
    expect((await r.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(500);
  });
  it('unidade do insumo: muda dentro da mesma medida (o saldo acompanha); para outra, só sem movimentações', async () => {
    const r = criarRepositoriosLocais(memoria());
    const criado = await r.insumos.salvar(acucar);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: criado.id, tipo: 'compra', quantidade: 1500, chaveDaOperacao: op() });
    const atual = (await r.insumos.listar()).find((i) => i.id === criado.id)!;
    await expect(r.insumos.salvar({ ...atual, unidade: 'ml' })).rejects.toThrow('já tem movimentações');
    expect(await r.insumos.salvar({ ...atual, unidade: 'kg', quantidadeNaEmbalagem: 1, estoqueMinimo: 0.5 })).toMatchObject({ saldo: 1.5, unidade: 'kg' });
    expect(await r.estoque.conferir()).toEqual([]);
  });
});

describe('preparos prontos (estoque separado)', () => {
  it('cadastra, produz e consome por movimentações, com o retrato do custo na produção', async () => {
    const r = criarRepositoriosLocais(memoria());
    const massa = await r.preparos.salvar({ nome: 'Massa doce pronta', unidade: 'g', custoUnitario: 0.03, validade: '3 dias', armazenamento: 'Geladeira' });
    expect(massa).toMatchObject({ id: 'massa-doce-pronta', saldo: 0, validade: '3 dias', armazenamento: 'Geladeira' });
    await expect(r.preparos.salvar({ nome: 'massa DOCE pronta', unidade: 'g' })).rejects.toThrow('Já existe um preparo pronto com esse nome.');
    const producao = await r.estoque.lancar({ alvo: 'preparo', alvoId: massa.id, tipo: 'producao', quantidade: 1, unidade: 'kg', chaveDaOperacao: op() });
    expect(producao).toMatchObject({ alvo: 'preparo', quantidade: 1, saldoDepois: 1000, custoUnitario: 0.03 });
    await r.estoque.lancar({ alvo: 'preparo', alvoId: massa.id, tipo: 'consumo', quantidade: 400, chaveDaOperacao: op() });
    await expect(r.estoque.lancar({ alvo: 'preparo', alvoId: massa.id, tipo: 'consumo', quantidade: 601, chaveDaOperacao: op() })).rejects.toThrow('Saldo insuficiente');
    expect(await r.preparos.listar()).toEqual([expect.objectContaining({ id: massa.id, saldo: 600, custoAtual: 0.03, custoCalculado: false })]);
    // não mexe no estoque dos insumos
    expect(await r.estoque.movimentacoes({ alvo: 'insumo' })).toEqual([]);
  });
  it('ligado a uma receita, o custo é o da receita e muda com o preço do insumo; a produção guarda o custo da época', async () => {
    const r = criarRepositoriosLocais(memoria());
    const farinha = await r.insumos.salvar({ nome: 'Farinha especial', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' });
    const receita = await r.receitas.criar({ titulo: 'Massa especial', categoria: 'Bases', componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 2, unidade: 'kg' } });
    const preparo = await r.preparos.salvar({ nome: 'Massa especial pronta', unidade: 'g', receitaId: receita.id });
    expect((await r.preparos.listar())[0]).toMatchObject({ custoCalculado: true, custoAtual: expect.closeTo(0.01, 9) }); // R$ 20 ÷ 2000 g
    const antes = await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 500, chaveDaOperacao: op() });
    await r.insumos.salvar({ ...farinha, precoPorEmbalagem: 30 });
    const depois = await r.estoque.lancar({ alvo: 'preparo', alvoId: preparo.id, tipo: 'producao', quantidade: 500, chaveDaOperacao: op() });
    expect(antes.custoUnitario).toBeCloseTo(0.01, 9);
    expect(depois.custoUnitario).toBeCloseTo(0.015, 9);
    // o histórico guarda o custo de cada época
    expect((await r.estoque.movimentacoes({ alvo: 'preparo', alvoId: preparo.id })).map((m) => m.custoUnitario)).toEqual([expect.closeTo(0.015, 9), expect.closeTo(0.01, 9)]);
    await expect(r.preparos.salvar({ nome: 'Sem receita', unidade: 'g', receitaId: 'nao-existe' })).rejects.toThrow('A receita deste preparo não existe mais.');
  });
});

describe('receitas novas', () => {
  it('cria com insumos e preparos prontos, e o custo acompanha o preço do insumo', async () => {
    const r = criarRepositoriosLocais(memoria());
    const farinha = await r.insumos.salvar({ nome: 'Farinha especial', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' });
    const massa = await r.preparos.salvar({ nome: 'Massa pronta', unidade: 'g', custoUnitario: 0.03 });
    const receita = await r.receitas.criar({
      titulo: 'Bolo da Casa',
      categoria: 'Sobremesas',
      descricao: ' Bolo simples ',
      componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 100, unidade: 'g' }, { tipo: 'preparo', id: massa.id, quantidade: 200, unidade: 'g' }],
      rendimento: { quantidade: 4, unidade: 'und' },
    });
    expect(receita).toMatchObject({ id: 'bolo-da-casa', blocos: [], descricao: 'Bolo simples' });
    const cadastro = async () => ({ insumos: await r.insumos.listar(), preparos: await r.preparos.listar(), receitas: await r.receitas.listar() });
    const ficha = calcularFicha(receita, await cadastro());
    expect(ficha.total).toBeCloseTo(8, 9); // 100 g a R$ 0,02 + 200 g a R$ 0,03
    expect(ficha.custoPorRendimento).toBeCloseTo(2, 9);
    await r.insumos.salvar({ ...farinha, precoPorEmbalagem: 40 });
    expect(calcularFicha(receita, await cadastro()).total).toBeCloseTo(10, 9);
    // as receitas da planilha continuam lá, e a nova não dá custo a produto nenhum sozinha
    expect(await r.receitas.listar()).toHaveLength(15);
    expect((await r.receitas.criar({ titulo: 'Bolo da casa', categoria: receita.categoria, componentes: receita.componentes!, rendimento: receita.rendimento })).id).toBe('bolo-da-casa-2');
  });
  it('recusa receita inválida: sem componentes, unidade de outra medida, insumo que não existe', async () => {
    const r = criarRepositoriosLocais(memoria());
    const farinha = await r.insumos.salvar({ nome: 'Farinha especial', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' });
    const base = { titulo: 'Bolo', categoria: '', rendimento: { quantidade: 1, unidade: 'und' as const } };
    await expect(r.receitas.criar({ ...base, componentes: [] })).rejects.toThrow('Escolha pelo menos um insumo ou preparo pronto.');
    await expect(r.receitas.criar({ ...base, componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'L' }] })).rejects.toThrow('não combina com a do cadastro');
    await expect(r.receitas.criar({ ...base, componentes: [{ tipo: 'insumo', id: 'sumiu', quantidade: 1, unidade: 'g' }] })).rejects.toThrow('Insumo não encontrado no cadastro.');
    const boa = await r.receitas.criar({ ...base, componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 1, unidade: 'kg' }] });
    await expect(r.receitas.salvar({ ...boa, rendimento: undefined })).rejects.toThrow('Informe o rendimento.');
    await r.receitas.salvar({ ...boa, titulo: 'Bolo Maior' });
    expect((await r.receitas.listar()).find((x) => x.id === boa.id)!.titulo).toBe('Bolo Maior');
    expect(await r.receitas.listar()).toHaveLength(15);
  });
});

describe('lista de compras com o estoque', () => {
  it('o alerta entra sozinho quando o saldo chega ao mínimo, uma vez só, e sai quando o saldo volta', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar); // mínimo 500 g, saldo 0: já nasce em alerta
    expect(await r.compras.listar()).toEqual([{ chave: 'acucar cristal', nome: 'Açúcar cristal', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'g', quantidade: 500, motivo: 'zerado' }] }]);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'compra', quantidade: 2000, chaveDaOperacao: op() });
    expect(await r.compras.listar()).toEqual([]);
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'consumo', quantidade: 1700, chaveDaOperacao: op() }); // saldo 300
    await r.compras.verificarEstoque();
    await r.compras.verificarEstoque();
    expect(await r.compras.listar()).toEqual([{ chave: 'acucar cristal', nome: 'Açúcar cristal', partes: [{ origem: ORIGEM_ESTOQUE, unidade: 'g', quantidade: 200, motivo: 'minimo' }] }]);
    expect(await r.compras.faltas()).toEqual({}); // o alerta do estoque não marca "Falta" em produção nenhuma
  });
  it('insumo renomeado: o alerta acompanha o nome novo e as receitas continuam ligadas pelo antigo', async () => {
    const r = criarRepositoriosLocais(memoria());
    const criado = await r.insumos.salvar(acucar);
    const renomeado = await r.insumos.salvar({ ...criado, nome: 'Açúcar cristal fino' });
    expect(renomeado.outrosNomes).toEqual(['acucar cristal']);
    expect((await r.compras.listar()).map((i) => i.chave)).toEqual(['acucar cristal fino']);
    expect(Object.keys(await r.precos.obter()).sort()).toEqual(['acucar cristal', 'acucar cristal fino']);
    await expect(r.insumos.salvar({ ...acucar })).rejects.toThrow('Já existe um insumo com esse nome.');
  });
  it('os insumos da planilha, sem mínimo e nunca movimentados, não enchem a lista', async () => {
    const r = criarRepositoriosLocais(memoria());
    expect(await r.compras.verificarEstoque()).toEqual([]);
  });
  it('verificar sem nada mudar não grava nada', async () => {
    const { armazenamento, gravacoes } = memoriaContada();
    const r = criarRepositoriosLocais(armazenamento);
    await r.insumos.salvar(acucar);
    const antes = gravacoes();
    await r.compras.verificarEstoque();
    await r.compras.verificarEstoque();
    expect(gravacoes()).toBe(antes);
  });
  it('item manual: entra sem duplicar, edita a quantidade, e não marca falta na Produção', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.compras.adicionarManual({ nome: 'Papel toalha', unidade: 'und', quantidade: 2 });
    await r.compras.adicionarManual({ nome: 'papel  TOALHA', unidade: 'und', quantidade: 2 });
    await r.compras.definirQuantidade('papel toalha', ORIGEM_MANUAL, 'und', 6);
    expect(await r.compras.listar()).toEqual([{ chave: 'papel toalha', nome: 'Papel toalha', partes: [{ origem: ORIGEM_MANUAL, unidade: 'und', quantidade: 6, editada: true }] }]);
    expect(await r.compras.faltas()).toEqual({});
    await r.compras.comprar('papel toalha');
    await r.compras.desfazerCompra('papel toalha');
    expect(await r.compras.faltas()).toEqual({});
    await expect(r.compras.adicionarManual({ nome: '', unidade: 'und', quantidade: 1 })).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(r.compras.definirQuantidade('nao-existe', ORIGEM_MANUAL, 'und', 1)).rejects.toThrow('não está mais na lista');
    await r.compras.remover('papel toalha');
    expect(await r.compras.listar()).toEqual([]);
  });
  it('as origens de produto continuam como eram, ao lado das novas', async () => {
    const r = criarRepositoriosLocais(memoria());
    const origem = origemDoProduto('beef-wellington');
    await r.compras.adicionar({ nome: 'Açúcar cristal', unidade: 'g', quantidade: 300 }, origem);
    await r.insumos.salvar(acucar);
    await r.compras.adicionarManual({ nome: 'Açúcar cristal', unidade: 'kg', quantidade: 1 });
    const [item] = await r.compras.listar();
    expect(item.partes.map((p) => [p.origem, p.unidade, p.quantidade])).toEqual([[origem, 'g', 300], [ORIGEM_ESTOQUE, 'g', 500], [ORIGEM_MANUAL, 'kg', 1]]);
    expect(await r.compras.faltas()).toEqual({ [origem]: ['acucar cristal|g'] });
    await r.compras.comprar('acucar cristal');
    await r.compras.desfazerCompra('acucar cristal');
    expect(await r.compras.faltas()).toEqual({ [origem]: ['acucar cristal|g'] });
  });
  it('registrar a entrada do comprado lança a compra no estoque uma vez só', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    await r.compras.adicionarManual({ nome: 'Açúcar cristal', unidade: 'kg', quantidade: 2 });
    await expect(r.compras.registrarEntrada('acucar cristal')).rejects.toThrow('Não há compra deste item esperando a entrada no estoque.');
    await r.compras.comprar('acucar cristal'); // 500 g do alerta + 2 kg à mão
    const entrada = await r.compras.registrarEntrada('acucar cristal', { responsavel: 'Ana' });
    expect(entrada).toMatchObject({ tipo: 'compra', quantidade: 2500, unidade: 'g', saldoDepois: 2500, origem: 'compra:acucar cristal', chaveDaOperacao: 'compra:acucar cristal:1', responsavel: 'Ana' });
    await expect(r.compras.registrarEntrada('acucar cristal')).rejects.toThrow('Não há compra deste item esperando a entrada no estoque.');
    expect((await r.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(2500);
    expect(await r.estoque.movimentacoes({ alvo: 'insumo', alvoId: id })).toHaveLength(1);
    expect(await r.estoque.conferir()).toEqual([]);
    // o item continua em "Comprados", sem nada pendente
    const [item] = await r.compras.listar();
    expect(item.partes.every((p) => p.comprada === p.quantidade && p.entrada === p.comprada)).toBe(true);
  });
  it('a entrada pode levar a quantidade realmente comprada; item sem insumo no cadastro é recusado', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    await r.compras.comprar('acucar cristal');
    const entrada = await r.compras.registrarEntrada('acucar cristal', { quantidade: 5, unidade: 'kg', custoUnitario: 0.018 });
    expect(entrada).toMatchObject({ quantidade: 5, unidade: 'kg', saldoDepois: 5000, custoUnitario: 0.018 });
    expect((await r.insumos.listar()).find((i) => i.id === id)).toMatchObject({ saldo: 5000, precoPorEmbalagem: 20 }); // o preço do insumo não muda sozinho
    await r.compras.adicionarManual({ nome: 'Papel toalha', unidade: 'und', quantidade: 2 });
    await r.compras.comprar('papel toalha');
    await expect(r.compras.registrarEntrada('papel toalha')).rejects.toThrow('Cadastre o insumo "Papel toalha" antes de registrar a entrada no estoque.');
    await expect(r.compras.registrarEntrada('nao-existe')).rejects.toThrow('não está mais na lista');
  });
  it('depois da entrada, um novo alerta começa um pedido novo', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    await r.compras.comprar('acucar cristal');
    await r.compras.registrarEntrada('acucar cristal', { quantidade: 1000 });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'consumo', quantidade: 900, chaveDaOperacao: op() }); // saldo 100
    const [item] = await r.compras.listar();
    expect(item.partes).toEqual([{ origem: ORIGEM_ESTOQUE, unidade: 'g', quantidade: 400, motivo: 'minimo' }]);
    await r.compras.comprar('acucar cristal');
    expect((await r.compras.registrarEntrada('acucar cristal')).chaveDaOperacao).toBe('compra:acucar cristal:2');
    expect((await r.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(500);
  });
  it('o item que saiu da lista e voltou (o alerta acabou e recomeçou) lança a entrada da compra nova', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar(acucar);
    const saldo = async () => (await r.insumos.listar()).find((i) => i.id === id)!.saldo;
    await r.compras.comprar('acucar cristal');
    await r.compras.registrarEntrada('acucar cristal', { quantidade: 400 }); // saldo 400: o alerta recomeça
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'ajuste', sentido: 'entrada', quantidade: 600, responsavel: 'Ana', chaveDaOperacao: op() }); // saldo 1000
    expect(await r.compras.listar()).toEqual([]); // sem alerta, o item sai da lista
    await r.estoque.lancar({ alvo: 'insumo', alvoId: id, tipo: 'consumo', quantidade: 900, chaveDaOperacao: op() }); // saldo 100: alerta de novo
    await r.compras.comprar('acucar cristal');
    const entrada = await r.compras.registrarEntrada('acucar cristal');
    expect(entrada).toMatchObject({ quantidade: 400, saldoDepois: 500, chaveDaOperacao: 'compra:acucar cristal:2' });
    expect(await saldo()).toBe(500);
    expect(await r.estoque.conferir()).toEqual([]);
  });
  it('item manual pedido de novo depois da entrada lança a entrada da compra nova', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { id } = await r.insumos.salvar({ ...acucar, estoqueMinimo: undefined });
    for (const esperado of [1000, 2000]) {
      await r.compras.adicionarManual({ nome: 'Açúcar cristal', unidade: 'kg', quantidade: 1 });
      await r.compras.comprar('acucar cristal');
      await r.compras.registrarEntrada('acucar cristal');
      expect((await r.insumos.listar()).find((i) => i.id === id)!.saldo).toBe(esperado);
    }
    expect(await r.estoque.movimentacoes({ alvo: 'insumo', alvoId: id })).toHaveLength(2);
  });
  it('o que falta para uma receita entra na lista pela origem da receita, sem duplicar', async () => {
    const r = criarRepositoriosLocais(memoria());
    const farinha = await r.insumos.salvar({ nome: 'Farinha especial', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' });
    const leite = await r.insumos.salvar({ nome: 'Leite especial', categoria: 'Laticínios', unidade: 'L', precoPorEmbalagem: 6, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' });
    await r.estoque.lancar({ alvo: 'insumo', alvoId: leite.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: op() });
    const receita = await r.receitas.criar({
      titulo: 'Bolo',
      categoria: '',
      componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 0.5, unidade: 'kg' }, { tipo: 'insumo', id: leite.id, quantidade: 250, unidade: 'ml' }],
      rendimento: { quantidade: 1, unidade: 'und' },
    });
    const faltas = await r.compras.adicionarFaltasDaReceita(receita.id, 2);
    expect(faltas.map((f) => [f.nome, f.quantidade, f.saldo, f.falta])).toEqual([['Farinha especial', 1000, 0, 1000], ['Leite especial', 0.5, 1, 0]]);
    await r.compras.adicionarFaltasDaReceita(receita.id, 2);
    expect(await r.compras.listar()).toEqual([{ chave: 'farinha especial', nome: 'Farinha especial', partes: [{ origem: origemDaReceita('bolo'), unidade: 'g', quantidade: 1000 }] }]);
    await expect(r.compras.adicionarFaltasDaReceita('nao-existe')).rejects.toThrow('Receita não encontrada.');
    // também vale para as receitas da planilha
    const daPlanilha = await r.compras.adicionarFaltasDaReceita('torta-de-limao-e-merengue');
    expect(daPlanilha.find((f) => f.nome === 'Farinha de trigo')).toMatchObject({ unidade: 'kg', saldo: 0, falta: expect.closeTo(0.2, 9) });
  });
});

describe('importação de insumos', () => {
  const linhas = [
    ['Item', 'Grupo', 'Un', 'Qtd', 'Custo'],
    ['Açúcar cristal', 'Secos', 'kg', '5', 'R$ 24,50'],
    ['Manteiga sem sal', 'Laticínios', 'kg', '1', '62,00'],
    ['Fermento', 'Secos', 'pote', '1', '8'],
  ];
  const mapa = { colunas: { nome: 0, categoria: 1, unidade: 2, precoPorEmbalagem: 4 }, primeiraLinha: 1 };
  it('a prévia não grava nada', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const previa = await r.importacao.previa(linhas, mapa);
    expect(previa.linhas.map((l) => [l.linha, l.acao])).toEqual([[2, 'criar'], [3, 'atualizar'], [4, 'rejeitar']]);
    expect(m.length).toBe(0);
    expect(await r.precos.obter()).toEqual({});
  });
  it('confirmar cria os novos e só atualiza os existentes marcados; o relatório conta tudo', async () => {
    const r = criarRepositoriosLocais(memoria());
    const semMarcar = await r.importacao.confirmar(linhas, mapa);
    expect([semMarcar.criados.length, semMarcar.atualizados.length, semMarcar.rejeitados.length]).toEqual([1, 0, 2]);
    expect(await r.precos.obter()).toEqual({ 'acucar cristal': 24.5 }); // o preço é por unidade (a coluna de quantidade não é lida); a manteiga da planilha ficou como estava
    // importar de novo: o açúcar agora já existe (não duplica); marcando as duas linhas, atualiza as duas
    const marcadas = await r.importacao.confirmar(linhas, mapa, [2, 3]);
    expect(marcadas).toMatchObject({ criados: [], atualizados: [{ linha: 2, nome: 'Açúcar cristal' }, { linha: 3, nome: 'Manteiga sem sal' }] });
    expect(marcadas.rejeitados).toEqual([{ linha: 4, nome: 'Fermento', motivos: ['Unidade desconhecida: "pote" (use g, kg, ml, L ou und).'] }]);
    const insumos = await r.insumos.listar();
    expect(insumos.filter((i) => i.nome === 'Açúcar cristal')).toHaveLength(1);
    expect(insumos.find((i) => i.nome === 'Manteiga sem sal')).toMatchObject({ categoria: 'Laticínios', precoPorEmbalagem: 62, precoDefinido: true });
    expect((await r.precos.obter())['manteiga sem sal']).toBe(62);
  });
});
