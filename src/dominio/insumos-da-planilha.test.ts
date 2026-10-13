import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { custoDoProduto } from './custos';
import { aplicarPrecosDeBase, ehPreparoDaCasa, registrarItensDaPlanilha, type ItemDaPlanilha, type PrecoDeBaseDoArquivo } from './insumos-da-planilha';
import { atualizarInsumo, CATEGORIA_DAS_RECEITAS, chaveDoInsumo, dadosComPrecoDeCompra, insumoPeloNome, insumosDasReceitas, situacaoDoPreco, tabelaDePrecosDosInsumos, type Insumo } from './insumos';
import { linhaDaPlanilha } from './precificacao';

/** A planilha de insumos da dona, como foi extraída (1.859 linhas de alimentos e bebidas). */
const DA_PLANILHA = JSON.parse(readFileSync(new URL('../../dados-origem/insumos-da-planilha.json', import.meta.url), 'utf8')) as ItemDaPlanilha[];

const item = (extra: Partial<ItemDaPlanilha> & { nome: string }): ItemDaPlanilha => ({ linha: 1, codigo: 'MP001', categoria: 'SECOS', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1, ...extra });
const dasReceitas = () => insumosDasReceitas(RECEITAS);
const chavesDasReceitas = () => new Set(dasReceitas().map((i) => chaveDoInsumo(i.nome)));

function memoria(): Storage {
  const dados = new Map<string, string>();
  return {
    get length() {
      return dados.size;
    },
    key: (i: number) => [...dados.keys()][i] ?? null,
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, v),
    removeItem: (k: string) => void dados.delete(k),
    clear: () => dados.clear(),
  };
}

/** O custo e o valor sugerido dos 14 produtos da planilha, com o cadastro de insumos dado. */
const precosDosProdutos = (insumos: readonly Insumo[]) =>
  PRODUTOS_DA_PLANILHA.map((p) => {
    const custo = custoDoProduto(p, RECEITAS.find((r) => r.id === p.receitaId), tabelaDePrecosDosInsumos(insumos));
    return [p.id, custo, linhaDaPlanilha({ ...p, custo }, EMBALAGEM_DA_PLANILHA).valorSugerido];
  });

describe('registrar os itens da planilha de insumos', () => {
  it('item novo nasce com código, FC, categoria, unidade e tipo de embalagem, "Sem Preço", sem saldo e sem valer em conta nenhuma', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha([], [item({ nome: 'Espaguete', codigo: 'MPMS001', categoria: 'MASSAS', fc: 1.02 }), item({ linha: 2, nome: 'Alface Crespa', codigo: 'MPHF900', unidade: 'und', embalagem: 'Bandeja', fc: 1.3 })]);
    expect(insumos[0]).toEqual({
      id: 'espaguete',
      codigo: 'MPMS001',
      nome: 'Espaguete',
      categoria: 'MASSAS',
      unidade: 'kg',
      fc: 1.02,
      precoPorEmbalagem: 0,
      quantidadeNaEmbalagem: 1,
      semPreco: true,
      alertaQuando: 'atingir',
      precoDefinido: false,
      saldo: 0,
    });
    expect(insumos[1]).toMatchObject({ unidade: 'und', tipoDeEmbalagem: 'Bandeja' });
    expect(relatorio).toMatchObject({ total: 2, criados: 2, jaRegistrados: 0, noCadastro: 2 });
    expect(tabelaDePrecosDosInsumos(insumos)).toEqual({});
  });

  it('rodar de novo não duplica nem muda nada (nem a unidade e o preço que a dona já mexeu)', () => {
    const itens = [item({ nome: 'Espaguete', fc: 1.02 }), item({ linha: 2, nome: 'Penne', codigo: 'MP002', fc: 0.54 })];
    const primeira = registrarItensDaPlanilha([], itens);
    const editado = primeira.insumos.map((i) => (i.nome === 'Espaguete' ? { ...atualizarInsumo(i, dadosComPrecoDeCompra({ ...i, unidade: 'g' }, 0.00698)), saldo: 500, ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' } : i));
    const segunda = registrarItensDaPlanilha(editado, itens);
    expect(segunda.mudou).toBe(false);
    expect(segunda.insumos).toEqual(editado);
    expect(segunda.relatorio).toMatchObject({ criados: 0, jaRegistrados: 2, noCadastro: 2 });
  });

  it('une ao insumo que nasceu das receitas (mesmo nome, sem ligar para acento e maiúscula): fica um só, com a unidade, o preço e a ligação dele', () => {
    const farinha = insumoPeloNome(dasReceitas(), 'Farinha de trigo')!;
    const { insumos, relatorio } = registrarItensDaPlanilha(dasReceitas(), [item({ linha: 1176, nome: 'FARINHA  de Trigo', codigo: 'MPDG073', categoria: 'SECOS', fc: 1 })], chavesDasReceitas());
    expect(insumos).toHaveLength(dasReceitas().length);
    expect(insumoPeloNome(insumos, 'Farinha de trigo')).toEqual({ ...farinha, codigo: 'MPDG073', fc: 1, categoria: 'SECOS' });
    expect(relatorio.unidos).toEqual([{ linha: 1176, nome: 'FARINHA de Trigo', codigo: 'MPDG073', unidadeDoInsumo: 'kg', unidadeDaPlanilha: 'kg' }]);
    // os que só existem nas receitas ficam no grupo próprio
    expect(insumoPeloNome(insumos, 'Sal refinado')?.categoria).toBe(CATEGORIA_DAS_RECEITAS);
  });

  it('insumo antigo das receitas, guardado sem categoria, vai para "Itens Das Receitas"; o que a dona criou sem categoria fica como está', () => {
    const antigos: Insumo[] = [
      { ...insumoPeloNome(dasReceitas(), 'Sal refinado')!, categoria: '' },
      { id: 'meu', nome: 'Item Da Dona', categoria: '', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: true, saldo: 0 },
    ];
    const { insumos } = registrarItensDaPlanilha(antigos, [], chavesDasReceitas());
    expect(insumos.map((i) => i.categoria)).toEqual([CATEGORIA_DAS_RECEITAS, '']);
  });

  it('nome repetido: fica a primeira linha e as outras são relatadas; código repetido: os dois itens ficam', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha(
      [],
      [
        item({ linha: 27, nome: 'Frango Desfiado', codigo: 'MPAV014' }),
        item({ linha: 29, nome: 'Pato Inteiro', codigo: 'MPAV016' }),
        item({ linha: 30, nome: 'Ovo Caipira', codigo: 'MPAV016', unidade: 'und' }),
        item({ linha: 3256, nome: 'frango  desfiado', codigo: 'SMPA012' }),
      ],
    );
    expect(insumos.map((i) => [i.nome, i.codigo])).toEqual([['Frango Desfiado', 'MPAV014'], ['Pato Inteiro', 'MPAV016'], ['Ovo Caipira', 'MPAV016']]);
    expect(relatorio.repetidos).toEqual([{ linha: 3256, nome: 'frango desfiado', codigo: 'SMPA012', ficouALinha: 27 }]);
    expect(relatorio.codigosRepetidos).toEqual([{ codigo: 'MPAV016', nomes: ['Pato Inteiro', 'Ovo Caipira'] }]);
  });

  it('sem categoria fica em "Sem Categoria"; FC vazio ou zero fica "Sem FC" (nunca vira 1); sem unidade fica de fora; tudo relatado', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha(
      [],
      [item({ linha: 1, nome: 'Água Mineral', categoria: null }), item({ linha: 97, nome: 'Licor', fc: null }), item({ linha: 607, nome: 'Coco in natura', fc: 0 }), item({ linha: 9, nome: 'Sem Medida', unidade: null })],
    );
    expect(insumos.map((i) => i.nome)).toEqual(['Água Mineral', 'Licor', 'Coco in natura']);
    expect(insumos[0].categoria).toBe('');
    expect(insumos[1]).not.toHaveProperty('fc');
    expect(insumos[2]).not.toHaveProperty('fc');
    expect(relatorio.semCategoria.map((l) => l.linha)).toEqual([1]);
    expect(relatorio.semFC.map((l) => l.linha)).toEqual([97, 607]);
    expect(relatorio.semUnidade.map((l) => l.linha)).toEqual([9]);
  });

  it('preparos da casa ficam de fora (decisão da dona): pelas categorias e, sem categoria, pelo nome que começa com "18º -"', () => {
    for (const categoria of ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO'])
      expect(ehPreparoDaCasa({ nome: 'Qualquer', categoria }), categoria).toBe(true);
    expect(ehPreparoDaCasa({ nome: '18º - Ragu de Cupim 100g', categoria: null })).toBe(true);
    expect(ehPreparoDaCasa({ nome: 'Água', categoria: null })).toBe(false);
    expect(ehPreparoDaCasa({ nome: 'Molho de Tomate Pelado', categoria: 'SECOS' })).toBe(false);
    const { insumos, relatorio } = registrarItensDaPlanilha([], [item({ linha: 1007, nome: 'Quiche de alho poró', categoria: 'PANIFICAÇÃO' }), item({ linha: 1091, nome: 'Quiche de Alho Poro', categoria: 'QUICHES / TORTAS' })]);
    expect(insumos).toHaveLength(1);
    expect(relatorio.preparosDaCasa).toEqual([{ linha: 1091, nome: 'Quiche de Alho Poro', codigo: 'MP001', categoria: 'QUICHES / TORTAS' }]);
    expect(relatorio.repetidos).toEqual([]);
  });

  it('categoria igual com outro nome é unida, e o nome original fica na subcategoria', () => {
    const { insumos } = registrarItensDaPlanilha([], [item({ nome: 'Suco do Chef BAG', categoria: 'BEBIDAS NÃO ALCOÓLICAS', unidade: 'und' })]);
    expect(insumos[0]).toMatchObject({ categoria: 'BEBIDAS NÃO ALC', subcategoria: 'BEBIDAS NÃO ALCOÓLICAS' });
  });
});

describe('a planilha inteira da dona sobre os insumos das receitas', () => {
  const antes = precosDosProdutos(dasReceitas());
  const registro = registrarItensDaPlanilha(dasReceitas(), DA_PLANILHA, chavesDasReceitas());

  it('os números do registro: 1.859 linhas, 165 preparos da casa de fora, 17 nomes repetidos, 1.635 criados e 42 unidos aos das receitas', () => {
    const r = registro.relatorio;
    expect([r.total, r.preparosDaCasa.length, r.repetidos.length, r.semUnidade.length, r.criados, r.unidos.length]).toEqual([1859, 165, 17, 0, 1635, 42]);
    expect(r.noCadastro).toBe(122 + 1635);
    expect(r.total).toBe(r.preparosDaCasa.length + r.repetidos.length + r.semUnidade.length + r.criados + r.unidos.length + r.jaRegistrados);
    expect(new Set(registro.insumos.map((i) => i.id)).size).toBe(registro.insumos.length);
    expect(new Set(registro.insumos.map((i) => chaveDoInsumo(i.nome))).size).toBe(registro.insumos.length);
  });

  it('nenhum preparo da casa entrou', () => {
    const categorias = new Set(registro.insumos.map((i) => i.categoria));
    for (const c of ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO']) expect(categorias.has(c), c).toBe(false);
    // os dois "18º -" que a planilha põe em BOVINO e AVES têm categoria de insumo: ficam (a regra só tira os sem categoria)
    expect(registro.insumos.filter((i) => i.nome.startsWith('18º')).map((i) => [i.nome, i.categoria])).toEqual([
      ['18º - Bife de Contra-filé 90g', 'BOVINO'],
      ['18º - Iscas de Frango 130g', 'AVES'],
    ]);
  });

  it('o custo e o preço dos 14 produtos não mudam: depois do registro e depois dos preços de base', () => {
    expect(precosDosProdutos(registro.insumos)).toEqual(antes);
    // um preço de base para TODOS os itens, inclusive para os ingredientes das receitas
    const precos: PrecoDeBaseDoArquivo[] = registro.insumos.map((i) => ({ codigo: i.codigo ?? null, nome: i.nome, preco: 99.99, unidade: i.unidade, fonte: 'Teste', data: '2026-10-13' }));
    const comBase = aplicarPrecosDeBase(registro.insumos, precos);
    expect(comBase.relatorio.aplicados).toHaveLength(1635);
    expect(comBase.relatorio.mantidos).toHaveLength(122); // os das receitas já tinham o preço da planilha dela
    expect(tabelaDePrecosDosInsumos(comBase.insumos)).toEqual({});
    expect(precosDosProdutos(comBase.insumos)).toEqual(antes);
  });

  it('pelo repositório: grava uma vez, a segunda não grava nada, e saldo e movimentações ficam como estavam', async () => {
    const guardado = memoria();
    const repos = criarRepositoriosLocais(guardado);
    const farinha = insumoPeloNome(await repos.insumos.listar(), 'Farinha de trigo')!;
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: farinha.id, tipo: 'compra', quantidade: 3, chaveDaOperacao: 'a' });
    const primeiro = await repos.insumos.registrarDaPlanilha(DA_PLANILHA);
    expect([primeiro.criados, primeiro.unidos.length]).toEqual([1635, 42]);
    const depois = await repos.insumos.listar();
    expect(depois).toHaveLength(1757);
    expect(insumoPeloNome(depois, 'Farinha de trigo')).toMatchObject({ id: farinha.id, saldo: 3, codigo: 'MPDG073', categoria: 'SECOS', precoDefinido: false });
    expect(await repos.estoque.conferir()).toEqual([]);
    expect(await repos.precos.obter()).toEqual({});

    const texto = guardado.getItem('encomendas:insumos');
    const segundo = await repos.insumos.registrarDaPlanilha(DA_PLANILHA);
    expect([segundo.criados, segundo.unidos.length, segundo.jaRegistrados]).toEqual([0, 0, 1677]);
    expect(guardado.getItem('encomendas:insumos')).toBe(texto);
    expect(await repos.estoque.movimentacoes()).toHaveLength(1);
  });
});

describe('preços de base (pesquisa de mercado)', () => {
  const cadastro = (): Insumo[] => registrarItensDaPlanilha(dasReceitas(), [item({ nome: 'Espaguete', codigo: 'MPMS001', fc: 1.02 }), item({ linha: 2, nome: 'Penne', codigo: 'MPMS002', unidade: 'g', fc: 0.54 })], chavesDasReceitas()).insumos;
  const preco = (extra: Partial<PrecoDeBaseDoArquivo> & { nome: string }): PrecoDeBaseDoArquivo => ({ codigo: null, preco: 6.98, unidade: 'kg', fonte: 'Mercado Central', data: '2026-10-10', ...extra });

  it('entra no item "Sem Preço": vira "Preço De Base", guarda a fonte e a data e NÃO passa a valer nas receitas', () => {
    const { insumos, relatorio } = aplicarPrecosDeBase(cadastro(), [preco({ nome: 'ESPAGUETE' })]);
    const espaguete = insumoPeloNome(insumos, 'Espaguete')!;
    expect(espaguete).toMatchObject({ precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDeBase: { fonte: 'Mercado Central', data: '2026-10-10' }, precoDefinido: false });
    expect(espaguete).not.toHaveProperty('semPreco');
    expect(situacaoDoPreco(espaguete)).toBe('base');
    expect(relatorio.aplicados).toEqual([{ nome: 'ESPAGUETE', codigo: '', preco: 6.98, unidade: 'kg' }]);
    expect(tabelaDePrecosDosInsumos(insumos)).toEqual({});
  });

  it('o preço vem por kg e o insumo está em g: guarda o preço por grama', () => {
    const { insumos } = aplicarPrecosDeBase(cadastro(), [preco({ nome: 'Penne', preco: 6 })]);
    expect(insumoPeloNome(insumos, 'Penne')!.precoPorEmbalagem).toBeCloseTo(0.006, 12);
  });

  it('NUNCA troca o preço que a dona digitou, nem o das receitas da planilha dela', () => {
    const comBase = aplicarPrecosDeBase(cadastro(), [preco({ nome: 'Espaguete' })]).insumos;
    const daDona = comBase.map((i) => (i.nome === 'Espaguete' ? atualizarInsumo(i, dadosComPrecoDeCompra(i, 7.5)) : i));
    expect(insumoPeloNome(daDona, 'Espaguete')).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(insumoPeloNome(daDona, 'Espaguete')).not.toHaveProperty('precoDeBase');

    const { insumos, relatorio, mudou } = aplicarPrecosDeBase(daDona, [preco({ nome: 'Espaguete', preco: 9.99, data: '2026-11-01' }), preco({ nome: 'Farinha de trigo', preco: 1 })]);
    expect(mudou).toBe(false);
    expect(insumos).toEqual(daDona);
    expect(relatorio.mantidos.map((m) => m.nome)).toEqual(['Espaguete', 'Farinha de trigo']);
  });

  it('pode rodar quantas vezes for: a segunda vez não muda nada; uma pesquisa nova atualiza quem ainda está com preço de base', () => {
    const arquivo = [preco({ nome: 'Espaguete' }), preco({ nome: 'Penne', preco: 6 })];
    const primeira = aplicarPrecosDeBase(cadastro(), arquivo);
    const segunda = aplicarPrecosDeBase(primeira.insumos, arquivo);
    expect(segunda.mudou).toBe(false);
    expect(segunda.insumos).toEqual(primeira.insumos);
    expect(segunda.relatorio).toMatchObject({ iguais: 2, aplicados: [] });
    const nova = aplicarPrecosDeBase(primeira.insumos, [preco({ nome: 'Espaguete', preco: 7.2, data: '2026-11-01' })]);
    expect(insumoPeloNome(nova.insumos, 'Espaguete')).toMatchObject({ precoPorEmbalagem: 7.2, precoDeBase: { data: '2026-11-01' }, precoDefinido: false });
  });

  it('acha pelo código quando o nome não bate e só um insumo tem o código; relata o que não achou, o de outra medida e o inválido', () => {
    const { insumos, relatorio } = aplicarPrecosDeBase(cadastro(), [
      preco({ nome: 'Macarrão Espaguete Nº 8', codigo: 'MPMS001' }),
      preco({ nome: 'Não Existe' }),
      preco({ nome: 'Penne', unidade: 'und' }),
      preco({ nome: 'Penne', preco: 0 }),
      preco({ nome: 'Penne', unidade: 'saco' }),
    ]);
    expect(situacaoDoPreco(insumoPeloNome(insumos, 'Espaguete')!)).toBe('base');
    expect(situacaoDoPreco(insumoPeloNome(insumos, 'Penne')!)).toBe('sem');
    expect(relatorio.semInsumo.map((e) => e.nome)).toEqual(['Não Existe']);
    expect(relatorio.unidadeDiferente).toEqual([{ nome: 'Penne', codigo: '', unidadeDoPreco: 'und', unidadeDoInsumo: 'g' }]);
    expect(relatorio.invalidos).toHaveLength(2);
  });

  it('pelo repositório: aplica, não grava de novo na segunda vez e respeita o preço digitado depois', async () => {
    const guardado = memoria();
    const repos = criarRepositoriosLocais(guardado);
    await repos.insumos.registrarDaPlanilha([item({ nome: 'Espaguete', fc: 1.02 })]);
    const arquivo = [preco({ nome: 'Espaguete' })];
    expect((await repos.insumos.aplicarPrecosDeBase(arquivo)).aplicados).toHaveLength(1);
    const texto = guardado.getItem('encomendas:insumos');
    expect(await repos.insumos.aplicarPrecosDeBase(arquivo)).toMatchObject({ iguais: 1, aplicados: [] });
    expect(guardado.getItem('encomendas:insumos')).toBe(texto);

    const espaguete = insumoPeloNome(await repos.insumos.listar(), 'Espaguete')!;
    await repos.insumos.salvar(dadosComPrecoDeCompra(espaguete, 8));
    expect((await repos.insumos.aplicarPrecosDeBase([preco({ nome: 'Espaguete', preco: 5 })])).mantidos).toHaveLength(1);
    expect(insumoPeloNome(await repos.insumos.listar(), 'Espaguete')).toMatchObject({ precoPorEmbalagem: 8, precoDefinido: true });
  });
});
