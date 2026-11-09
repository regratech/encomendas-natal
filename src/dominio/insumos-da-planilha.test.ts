import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { custoDoProduto } from './custos';
import { aplicarPrecosDeBase, BEBIDAS_COM_FC_1, ehPreparoDaCasa, registrarItensDaPlanilha, type ItemDaPlanilha, type PrecoDeBaseDoArquivo } from './insumos-da-planilha';
import { atualizarInsumo, CATEGORIA_DAS_RECEITAS, chaveDaCategoria, chaveDoInsumo, dadosComPrecoDeCompra, gruposDeInsumos, insumoPeloNome, insumosDasReceitas, situacaoDoPreco, tabelaDePrecosDosInsumos, type Insumo } from './insumos';
import { noPadraoDeEscrita } from './padrao-de-escrita';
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
  it('item novo nasce com código, FC, categoria, unidade e tipo de embalagem, "Sem preço", sem saldo e sem valer em conta nenhuma', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha([], [item({ nome: 'Espaguete', codigo: 'MPMS001', categoria: 'MASSAS', fc: 1.02 }), item({ linha: 2, nome: 'Alface Crespa', codigo: 'MPHF900', unidade: 'und', embalagem: 'Bandeja', fc: 1.3 })]);
    expect(insumos[0]).toEqual({
      id: 'espaguete',
      codigo: 'MPMS001',
      nome: 'Espaguete',
      categoria: 'Massas',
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
    expect(insumoPeloNome(insumos, 'Farinha de trigo')).toEqual({ ...farinha, codigo: 'MPDG073', fc: 1, categoria: 'Secos' });
    // a palavra toda em maiúsculas num nome misturado também segue o padrão (decisão da dona, 09/11/2026)
    expect(relatorio.unidos).toEqual([{ linha: 1176, nome: 'Farinha de trigo', codigo: 'MPDG073', unidadeDoInsumo: 'kg', unidadeDaPlanilha: 'kg' }]);
    // os que só existem nas receitas ficam no grupo próprio
    expect(insumoPeloNome(insumos, 'Sal refinado')?.categoria).toBe(CATEGORIA_DAS_RECEITAS);
  });

  it('insumo antigo das receitas, guardado sem categoria, vai para "Itens das Receitas"; o que a dona criou sem categoria fica como está', () => {
    const antigos: Insumo[] = [
      { ...insumoPeloNome(dasReceitas(), 'Sal refinado')!, categoria: '' },
      { id: 'meu', nome: 'Item da Dona', categoria: '', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: true, saldo: 0 },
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
    expect(insumos.map((i) => [i.nome, i.codigo])).toEqual([['Frango desfiado', 'MPAV014'], ['Pato inteiro', 'MPAV016'], ['Ovo caipira', 'MPAV016']]);
    expect(relatorio.repetidos).toEqual([{ linha: 3256, nome: 'Frango desfiado', codigo: 'SMPA012', ficouALinha: 27 }]);
    expect(relatorio.codigosRepetidos).toEqual([{ codigo: 'MPAV016', nomes: ['Pato inteiro', 'Ovo caipira'] }]);
  });

  it('sem categoria fica em "Sem categoria"; FC vazio ou zero fica "Sem FC" (nunca vira 1); sem unidade fica de fora; tudo relatado', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha(
      [],
      [item({ linha: 1, nome: 'Água Mineral', categoria: null }), item({ linha: 97, nome: 'Licor', fc: null }), item({ linha: 607, nome: 'Coco in natura', fc: 0 }), item({ linha: 9, nome: 'Sem Medida', unidade: null })],
    );
    expect(insumos.map((i) => i.nome)).toEqual(['Água mineral', 'Licor', 'Coco in natura']);
    expect(insumos[0].categoria).toBe('');
    expect(insumos[1]).not.toHaveProperty('fc');
    expect(insumos[2]).not.toHaveProperty('fc');
    expect(relatorio.semCategoria.map((l) => l.linha)).toEqual([1]);
    expect(relatorio.semFC.map((l) => l.linha)).toEqual([97, 607]);
    expect(relatorio.semUnidade.map((l) => l.linha)).toEqual([9]);
  });

  it('as nove bebidas com o FC vazio entram com FC 1 (decisão da dona); o FC zero do "Coco in natura" e qualquer outro FC vazio continuam "Sem FC"', () => {
    expect(BEBIDAS_COM_FC_1).toHaveLength(9);
    const bebidas = BEBIDAS_COM_FC_1.map((nome, n) => item({ linha: 100 + n, nome, categoria: 'BEBIDAS ALC', unidade: 'und', fc: null }));
    const { insumos, relatorio } = registrarItensDaPlanilha([], [...bebidas, item({ linha: 607, nome: 'Coco in natura', categoria: 'HORTIFRUTI', fc: 0 }), item({ linha: 700, nome: 'Outro Item sem FC', fc: null })]);
    expect(insumos.filter((i) => i.fc === 1).map((i) => i.nome)).toEqual(BEBIDAS_COM_FC_1.map(noPadraoDeEscrita));
    expect(insumoPeloNome(insumos, 'Coco in natura')).not.toHaveProperty('fc');
    expect(insumoPeloNome(insumos, 'Outro Item sem FC')).not.toHaveProperty('fc');
    expect(relatorio.fcDaDona.map((l) => l.nome)).toEqual(BEBIDAS_COM_FC_1.map(noPadraoDeEscrita));
    expect(relatorio.semFC.map((l) => l.nome)).toEqual(['Coco in natura', 'Outro item sem FC']);
    // a bebida que a planilha traz com FC próprio fica com o dela
    expect(registrarItensDaPlanilha([], [item({ nome: 'Gelo Escama', fc: 1.2 })]).insumos[0].fc).toBe(1.2);
  });

  it('a bebida já registrada "Sem FC" ganha o FC 1 no registro seguinte, sem mexer em mais nada; quem já tem FC fica com o seu', () => {
    const guardados: Insumo[] = [
      { id: 'gelo-escama', codigo: 'MPBN105', nome: 'Gelo Escama', categoria: 'Bebidas não alc congelada', unidade: 'und', tipoDeEmbalagem: 'Pacote', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: true, saldo: 4 },
      { id: 'suco-de-manga-5l', codigo: 'MPBN104', nome: 'Suco de Manga 5L', categoria: 'Bebidas não alc', unidade: 'und', fc: 1.1, precoPorEmbalagem: 0, quantidadeNaEmbalagem: 1, semPreco: true, alertaQuando: 'atingir', precoDefinido: false, saldo: 0 },
      { id: 'coco-in-natura', codigo: 'MPHF104', nome: 'Coco in natura', categoria: 'Hortifruti', unidade: 'kg', precoPorEmbalagem: 0, quantidadeNaEmbalagem: 1, semPreco: true, alertaQuando: 'atingir', precoDefinido: false, saldo: 0 },
    ];
    const itens = [
      item({ linha: 206, codigo: 'MPBN105', nome: 'Gelo Escama', categoria: 'BEBIDAS NÃO ALC CONGELADA', unidade: 'und', embalagem: 'Pacote', fc: null }),
      item({ linha: 189, codigo: 'MPBN104', nome: 'Suco de Manga 5L', categoria: 'BEBIDAS NÃO ALC', unidade: 'und', fc: null }),
      item({ linha: 607, codigo: 'MPHF104', nome: 'Coco in natura', categoria: 'HORTIFRUTI', fc: 0 }),
    ];
    const primeiro = registrarItensDaPlanilha(guardados, itens);
    expect(primeiro.insumos).toEqual([{ ...guardados[0], fc: 1 }, guardados[1], guardados[2]]);
    expect(primeiro.mudou).toBe(true);
    const segundo = registrarItensDaPlanilha(primeiro.insumos, itens);
    expect(segundo.mudou).toBe(false);
    expect(segundo.insumos).toEqual(primeiro.insumos);
  });

  it('a categoria "LATICÍNEOS" da planilha é guardada como "Laticínios": no item novo e no que já estava guardado, sem ir para a subcategoria', () => {
    const guardado: Insumo = { id: 'manteiga-sem-sal', codigo: 'MPLT012', nome: 'Manteiga sem sal', categoria: 'LATICÍNEOS', unidade: 'kg', fc: 1, precoPorEmbalagem: 50, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: false, saldo: 2 };
    const foraDaPlanilha: Insumo = { ...guardado, id: 'queijo-da-dona', codigo: 'X1', nome: 'Queijo da Dona', categoria: 'laticíneos ' };
    const daDona: Insumo = { ...guardado, id: 'leite-especial', codigo: 'X2', nome: 'Leite especial', categoria: 'Laticínios' };
    const itens = [item({ linha: 1, codigo: 'MPLT012', nome: 'Manteiga sem sal', categoria: 'LATICÍNEOS' }), item({ linha: 2, codigo: 'MPLT013', nome: 'Creme de Leite Fresco', categoria: 'LATICÍNEOS', unidade: 'L' })];
    const { insumos, relatorio, mudou } = registrarItensDaPlanilha([guardado, foraDaPlanilha, daDona], itens);
    expect(mudou).toBe(true);
    expect(insumos.map((i) => [i.nome, i.categoria, i.subcategoria])).toEqual([
      ['Manteiga sem sal', 'Laticínios', undefined],
      ['Queijo da Dona', 'Laticínios', undefined],
      ['Leite especial', 'Laticínios', undefined], // já está certa: fica como a dona escreveu
      ['Creme de leite fresco', 'Laticínios', undefined],
    ]);
    expect(insumos[0]).toEqual({ ...guardado, categoria: 'Laticínios' }); // preço, saldo e o resto ficam
    expect(relatorio.categoriasCorrigidas).toEqual([
      { de: 'LATICÍNEOS', para: 'Laticínios', insumos: 1 },
      { de: 'laticíneos ', para: 'Laticínios', insumos: 1 },
    ]);
    expect(gruposDeInsumos(insumos).map((g) => [g.nome, g.quantidade])).toEqual([['Laticínios', 4]]);
    const denovo = registrarItensDaPlanilha(insumos, itens);
    expect([denovo.mudou, denovo.relatorio.categoriasCorrigidas]).toEqual([false, []]);
    // o arquivo de preços da pesquisa acha o item pelo nome ou pelo código, não pela categoria
    const comPreco = aplicarPrecosDeBase(insumos, [{ codigo: 'MPLT013', nome: 'Creme de Leite Fresco', preco: 30, unidade: 'L', fonte: 'Teste', data: '2026-10-13' }]);
    expect(comPreco.relatorio.aplicados.map((a) => a.nome)).toEqual(['Creme de Leite Fresco']);
  });

  describe('item que passou a ficar de fora e já estava no cadastro', () => {
    const bife = item({ linha: 3288, codigo: 'SMPB033', nome: '18º - Bife de Contra-filé 90g', categoria: 'BOVINO', subcategoria: 'PROTEÍNAS BOVINAS', unidade: 'und' });
    const iscas = item({ linha: 3357, codigo: null, nome: '18º - Iscas de Frango 130g', categoria: 'AVES', subcategoria: 'PROTEÍNAS AVES', unidade: 'kg' });
    const criadoPeloRegistro = (extra: Partial<Insumo> = {}): Insumo => ({
      id: '18-bife-de-contra-file-90g',
      codigo: 'SMPB033',
      nome: '18º - Bife de Contra-filé 90g',
      categoria: 'Bovino',
      subcategoria: 'Proteínas bovinas',
      unidade: 'und',
      fc: 1,
      precoPorEmbalagem: 0,
      quantidadeNaEmbalagem: 1,
      semPreco: true,
      alertaQuando: 'atingir',
      precoDefinido: false,
      saldo: 0,
      ...extra,
    });
    const comBase = (extra: Partial<Insumo> = {}) => {
      const { semPreco: _semPreco, ...resto } = criadoPeloRegistro();
      return { ...resto, precoPorEmbalagem: 6.07, precoDeBase: { fonte: 'Pesquisa', data: '2026-10-13' }, ...extra } as Insumo;
    };
    const frango: Insumo = { ...criadoPeloRegistro(), id: '18-iscas-de-frango-130g', nome: '18º - Iscas de Frango 130g', categoria: 'Aves', subcategoria: 'Proteínas aves', unidade: 'kg', codigo: undefined };
    const outro: Insumo = { ...criadoPeloRegistro(), id: 'espaguete', codigo: 'MPMS001', nome: 'Espaguete', categoria: 'Massas', subcategoria: undefined, unidade: 'kg' };

    it('criado pelo registro e nunca mexido ("Sem preço" ou só com "Preço de Base"): é retirado, e rodar de novo não muda mais nada', () => {
      const { insumos, relatorio, mudou } = registrarItensDaPlanilha([comBase(), outro, frango], [bife, iscas, item({ linha: 5, codigo: 'MPMS001', nome: 'Espaguete', categoria: 'MASSAS' })]);
      expect(mudou).toBe(true);
      expect(insumos).toEqual([outro]);
      expect(relatorio.removidos.map((l) => l.nome)).toEqual(['18º - Bife de contra-filé 90g', '18º - Iscas de frango 130g']);
      expect(relatorio.excluidosMantidos).toEqual([]);
      expect([relatorio.preparosDaCasa.length, relatorio.noCadastro, relatorio.jaRegistrados]).toEqual([2, 1, 1]);

      const denovo = registrarItensDaPlanilha(insumos, [bife, iscas, item({ linha: 5, codigo: 'MPMS001', nome: 'Espaguete', categoria: 'MASSAS' })]);
      expect([denovo.mudou, denovo.relatorio.removidos, denovo.relatorio.excluidosMantidos]).toEqual([false, [], []]);
      expect(denovo.insumos).toEqual([outro]);
    });

    it.each<[string, Partial<Insumo>, string, ReadonlySet<string>?]>([
      ['tem saldo', { saldo: 3 }, 'Tem saldo'],
      ['tem movimentação de estoque (pela lista das movimentações)', {}, 'Tem movimentação de estoque', new Set(['18-bife-de-contra-file-90g'])],
      ['tem a data da última movimentação', { ultimaMovimentacaoEm: '2026-10-12T10:00:00.000Z' }, 'Tem movimentação de estoque'],
      ['a dona digitou o preço', { semPreco: undefined, precoPorEmbalagem: 7.5, precoDefinido: true }, 'Tem preço digitado pela dona'],
      ['tem um preço que não é de base (veio de fora do registro)', { semPreco: undefined, precoPorEmbalagem: 5 }, 'Tem preço digitado pela dona'],
      ['a dona pôs estoque mínimo', { estoqueMinimo: 2 }, 'Tem estoque mínimo definido'],
      ['tem outro código (não foi o registro que criou)', { codigo: 'MEU-1' }, 'Não foi criado pelo registro da planilha'],
    ])('NÃO é retirado quando %s: fica como está e é relatado com o motivo', (_caso, extra, motivo, comMovimentacao) => {
      const guardado = criadoPeloRegistro(extra);
      const { insumos, relatorio, mudou } = registrarItensDaPlanilha([guardado], [bife], new Set(), comMovimentacao);
      expect(mudou).toBe(false);
      expect(insumos).toEqual([guardado]);
      expect(relatorio.removidos).toEqual([]);
      expect(relatorio.excluidosMantidos).toEqual([{ linha: 3288, nome: '18º - Bife de contra-filé 90g', codigo: 'SMPB033', motivo }]);
    });

    it('NÃO é retirado quando é ingrediente de uma receita, nem quando a planilha também traz o mesmo nome numa linha que entra', () => {
      const guardado = criadoPeloRegistro();
      const daReceita = registrarItensDaPlanilha([guardado], [bife], new Set([chaveDoInsumo(bife.nome)]));
      expect(daReceita.insumos).toEqual([guardado]);
      expect(daReceita.relatorio.excluidosMantidos.map((l) => l.motivo)).toEqual(['É ingrediente de uma receita']);

      const quiche: Insumo = { ...criadoPeloRegistro(), id: 'quiche-de-alho-poro', codigo: 'MP001', nome: 'Quiche de alho poró', categoria: 'Panificação', subcategoria: undefined };
      const itens = [item({ linha: 1007, nome: 'Quiche de alho poró', categoria: 'PANIFICAÇÃO', unidade: 'und' }), item({ linha: 1091, nome: 'Quiche de Alho Poro', categoria: 'QUICHES / TORTAS', unidade: 'und' })];
      const duasLinhas = registrarItensDaPlanilha([quiche], itens);
      expect([duasLinhas.mudou, duasLinhas.insumos, duasLinhas.relatorio.removidos, duasLinhas.relatorio.excluidosMantidos]).toEqual([false, [quiche], [], []]);
    });

    it('pelo repositório: o insumo com movimentação fica, o que nunca foi mexido sai, e as movimentações continuam batendo', async () => {
      const guardado = memoria();
      const repos = criarRepositoriosLocais(guardado);
      // um registro antigo, quando os dois "18º" ainda entravam: eles nascem como qualquer item novo da planilha
      await repos.insumos.registrarDaPlanilha([{ ...bife, nome: 'Bife Antigo' }, { ...iscas, nome: 'Iscas Antigas' }]);
      const lista = (await repos.insumos.listar()).map((i) => (i.nome === 'Bife antigo' ? { ...i, nome: bife.nome } : i.nome === 'Iscas antigas' ? { ...i, nome: iscas.nome } : i));
      guardado.setItem('encomendas:insumos', JSON.stringify(lista));
      const doBife = insumoPeloNome(await repos.insumos.listar(), bife.nome)!;
      await repos.estoque.lancar({ alvo: 'insumo', alvoId: doBife.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: 'compra-do-bife' });
      await repos.estoque.lancar({ alvo: 'insumo', alvoId: doBife.id, tipo: 'consumo', quantidade: 2, chaveDaOperacao: 'consumo-do-bife' }); // saldo de volta a zero: a movimentação continua existindo

      const relatorio = await repos.insumos.registrarDaPlanilha([bife, iscas]);
      expect(relatorio.removidos.map((l) => l.nome)).toEqual([noPadraoDeEscrita(iscas.nome)]);
      expect(relatorio.excluidosMantidos).toEqual([{ linha: 3288, nome: noPadraoDeEscrita(bife.nome), codigo: 'SMPB033', motivo: 'Tem movimentação de estoque' }]);
      const depois = await repos.insumos.listar();
      expect(insumoPeloNome(depois, iscas.nome)).toBeUndefined();
      expect(insumoPeloNome(depois, bife.nome)).toMatchObject({ id: doBife.id, saldo: 0 });
      expect(await repos.estoque.movimentacoes()).toHaveLength(2);
      expect(await repos.estoque.conferir()).toEqual([]);

      const texto = guardado.getItem('encomendas:insumos');
      await repos.insumos.registrarDaPlanilha([bife, iscas]);
      expect(guardado.getItem('encomendas:insumos')).toBe(texto);
    });
  });

  it('preparos e itens da casa ficam de fora (decisão da dona): pelas categorias e pelo nome que começa com "18º", em qualquer categoria', () => {
    expect(ehPreparoDaCasa({ nome: '18º - Bife de Contra-filé 90g', categoria: 'BOVINO' })).toBe(true);
    expect(ehPreparoDaCasa({ nome: '18º - Iscas de Frango 130g', categoria: 'AVES' })).toBe(true);
    expect(ehPreparoDaCasa({ nome: '18º Steak Sobrecoxa 130g', categoria: null })).toBe(true);
    expect(ehPreparoDaCasa({ nome: 'Whisky 18 Anos', categoria: 'BEBIDAS ALC' })).toBe(false);
    for (const categoria of ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO'])
      expect(ehPreparoDaCasa({ nome: 'Qualquer', categoria }), categoria).toBe(true);
    expect(ehPreparoDaCasa({ nome: '18º - Ragu de Cupim 100g', categoria: null })).toBe(true);
    expect(ehPreparoDaCasa({ nome: 'Água', categoria: null })).toBe(false);
    expect(ehPreparoDaCasa({ nome: 'Molho de Tomate Pelado', categoria: 'SECOS' })).toBe(false);
    const { insumos, relatorio } = registrarItensDaPlanilha([], [item({ linha: 1007, nome: 'Quiche de alho poró', categoria: 'PANIFICAÇÃO' }), item({ linha: 1091, nome: 'Quiche de Alho Poro', categoria: 'QUICHES / TORTAS' })]);
    expect(insumos).toHaveLength(1);
    expect(relatorio.preparosDaCasa).toEqual([{ linha: 1091, nome: 'Quiche de alho poro', codigo: 'MP001', categoria: 'QUICHES / TORTAS' }]);
    expect(relatorio.repetidos).toEqual([]);
  });

  it('categoria igual com outro nome é unida, e o nome original fica na subcategoria', () => {
    const { insumos } = registrarItensDaPlanilha([], [item({ nome: 'Suco do Chef BAG', categoria: 'BEBIDAS NÃO ALCOÓLICAS', unidade: 'und' })]);
    expect(insumos[0]).toMatchObject({ categoria: 'Bebidas não alc', subcategoria: 'Bebidas não alcoólicas' });
  });
});

describe('a planilha inteira da dona sobre os insumos das receitas', () => {
  const antes = precosDosProdutos(dasReceitas());
  const registro = registrarItensDaPlanilha(dasReceitas(), DA_PLANILHA, chavesDasReceitas());

  it('os números do registro: 1.859 linhas, 167 preparos e itens da casa de fora, 17 nomes repetidos, 1.633 criados e 42 unidos aos das receitas', () => {
    const r = registro.relatorio;
    expect([r.total, r.preparosDaCasa.length, r.repetidos.length, r.semUnidade.length, r.criados, r.unidos.length]).toEqual([1859, 167, 17, 0, 1633, 42]);
    expect(r.noCadastro).toBe(122 + 1633);
    expect([r.removidos, r.excluidosMantidos]).toEqual([[], []]);
    expect(r.total).toBe(r.preparosDaCasa.length + r.repetidos.length + r.semUnidade.length + r.criados + r.unidos.length + r.jaRegistrados);
    expect(new Set(registro.insumos.map((i) => i.id)).size).toBe(registro.insumos.length);
    expect(new Set(registro.insumos.map((i) => chaveDoInsumo(i.nome))).size).toBe(registro.insumos.length);
  });

  it('nenhum preparo da casa entrou', () => {
    const categorias = new Set(registro.insumos.map((i) => chaveDaCategoria(i.categoria)));
    for (const c of ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO']) expect(categorias.has(chaveDaCategoria(c)), c).toBe(false);
    // nem os dois "18º -" que a planilha põe em BOVINO e AVES: item de nome "18º" é da casa, em qualquer categoria
    expect(registro.insumos.filter((i) => i.nome.startsWith('18º'))).toEqual([]);
    expect(DA_PLANILHA.filter((i) => i.nome.trim().startsWith('18º'))).toHaveLength(26);
    expect(registro.relatorio.preparosDaCasa.filter((l) => l.nome.startsWith('18º'))).toHaveLength(26);
  });

  it('FC e categoria da planilha inteira: as 9 bebidas com FC 1, só o "Coco in natura" sem FC, e "Laticínios" no lugar de "LATICÍNEOS"', () => {
    expect(registro.relatorio.fcDaDona.map((l) => l.nome)).toEqual(BEBIDAS_COM_FC_1.map(noPadraoDeEscrita));
    expect(registro.relatorio.semFC.map((l) => l.nome)).toEqual(['Coco in natura']);
    for (const nome of BEBIDAS_COM_FC_1) expect(insumoPeloNome(registro.insumos, nome)?.fc, nome).toBe(1);
    expect(insumoPeloNome(registro.insumos, 'Coco in natura')).not.toHaveProperty('fc');
    expect(registro.insumos.filter((i) => i.categoria === 'LATICÍNEOS')).toEqual([]);
    expect(registro.insumos.filter((i) => i.categoria === 'Laticínios')).toHaveLength(62);
  });

  it('preço da ficha de receitas da dona nunca é trocado pela pesquisa: com os arquivos de preços de verdade, os 122 das receitas ficam com o preço que tinham', () => {
    const pasta = new URL('../../dados-origem/precos/', import.meta.url);
    const arquivos = readdirSync(pasta).filter((a) => a.endsWith('.json')).sort();
    expect(arquivos.length).toBeGreaterThan(0);
    let insumos = registro.insumos;
    const mantidos = new Set<string>();
    for (const arquivo of arquivos) {
      const precos = JSON.parse(readFileSync(new URL(arquivo, pasta), 'utf8').replace(/^\uFEFF/, '')) as PrecoDeBaseDoArquivo[] | { precos: PrecoDeBaseDoArquivo[] };
      const aplicado = aplicarPrecosDeBase(insumos, Array.isArray(precos) ? precos : precos.precos);
      aplicado.relatorio.mantidos.forEach((m) => mantidos.add(chaveDoInsumo(m.nome)));
      insumos = aplicado.insumos;
    }
    const preco = (lista: readonly Insumo[]) => new Map(lista.map((i) => [i.id, [i.precoPorEmbalagem, i.quantidadeNaEmbalagem, i.semPreco, i.precoDeBase, i.precoDefinido]]));
    const antesDaPesquisa = preco(registro.insumos);
    const depoisDaPesquisa = preco(insumos);
    const daFicha = dasReceitas();
    expect(daFicha).toHaveLength(122);
    for (const i of daFicha) expect(depoisDaPesquisa.get(i.id), i.nome).toEqual(antesDaPesquisa.get(i.id));
    expect(daFicha.filter((i) => insumoPeloNome(insumos, i.nome)?.precoDeBase)).toEqual([]);
    // a pesquisa traz preço para vários deles (por isso o teste vale): todos relatados como mantidos
    expect(daFicha.filter((i) => mantidos.has(chaveDoInsumo(i.nome))).length).toBeGreaterThan(0);
    expect(insumos.filter((i) => i.precoDeBase).length).toBeGreaterThan(1000);
  });

  it('o custo e o preço dos 14 produtos não mudam: depois do registro e depois dos preços de base', () => {
    expect(precosDosProdutos(registro.insumos)).toEqual(antes);
    // um preço de base para TODOS os itens, inclusive para os ingredientes das receitas
    const precos: PrecoDeBaseDoArquivo[] = registro.insumos.map((i) => ({ codigo: i.codigo ?? null, nome: i.nome, preco: 99.99, unidade: i.unidade, fonte: 'Teste', data: '2026-10-13' }));
    const comBase = aplicarPrecosDeBase(registro.insumos, precos);
    expect(comBase.relatorio.aplicados).toHaveLength(1633);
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
    expect([primeiro.criados, primeiro.unidos.length]).toEqual([1633, 42]);
    const depois = await repos.insumos.listar();
    expect(depois).toHaveLength(1755);
    expect(insumoPeloNome(depois, 'Farinha de trigo')).toMatchObject({ id: farinha.id, saldo: 3, codigo: 'MPDG073', categoria: 'Secos', precoDefinido: false });
    expect(await repos.estoque.conferir()).toEqual([]);
    expect(await repos.precos.obter()).toEqual({});

    const texto = guardado.getItem('encomendas:insumos');
    const segundo = await repos.insumos.registrarDaPlanilha(DA_PLANILHA);
    expect([segundo.criados, segundo.unidos.length, segundo.jaRegistrados]).toEqual([0, 0, 1675]);
    expect(guardado.getItem('encomendas:insumos')).toBe(texto);
    expect(await repos.estoque.movimentacoes()).toHaveLength(1);
  });
});

describe('preços de base (pesquisa de mercado)', () => {
  const cadastro = (): Insumo[] => registrarItensDaPlanilha(dasReceitas(), [item({ nome: 'Espaguete', codigo: 'MPMS001', fc: 1.02 }), item({ linha: 2, nome: 'Penne', codigo: 'MPMS002', unidade: 'g', fc: 0.54 })], chavesDasReceitas()).insumos;
  const preco = (extra: Partial<PrecoDeBaseDoArquivo> & { nome: string }): PrecoDeBaseDoArquivo => ({ codigo: null, preco: 6.98, unidade: 'kg', fonte: 'Mercado Central', data: '2026-10-10', ...extra });

  it('entra no item "Sem preço": vira "Preço de Base", guarda a fonte e a data e NÃO passa a valer nas receitas', () => {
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

describe('os textos da planilha entram no padrão de escrita da dona', () => {
  const guardado: Insumo = { id: 'farinha-de-trigo', codigo: 'MPDG073', nome: 'Farinha de trigo', categoria: 'Secos', unidade: 'kg', fc: 1, precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: true, saldo: 3 };
  const itens = [
    item({ linha: 1, codigo: 'MPDG073', nome: 'FARINHA DE TRIGO', categoria: 'SECOS' }),
    item({ linha: 2, codigo: 'MPLT020', nome: 'QUEIJO PEPPER JACK', categoria: 'LATICÍNEOS', subcategoria: 'QUEIJOS DUROS' }),
    item({ linha: 3, codigo: 'MPBN200', nome: 'SUCO DE UVA INTEGRAL 1L', categoria: 'BEBIDAS NÃO ALCOÓLICAS', unidade: 'und' }),
    item({ linha: 4, codigo: 'MPDG200', nome: 'GELO SECO KG', categoria: 'DRY GOODS' }),
  ];

  it('planilha toda em maiúsculas: nomes, categorias e subcategorias no padrão, e o nome igual (sem olhar maiúsculas) acha o mesmo insumo', () => {
    const { insumos, relatorio } = registrarItensDaPlanilha([guardado], itens);
    expect(insumos.map((i) => [i.nome, i.categoria, i.subcategoria])).toEqual([
      ['Farinha de trigo', 'Secos', undefined],
      ['Queijo pepper Jack', 'Laticínios', 'Queijos duros'],
      ['Suco de uva integral 1L', 'Bebidas não alc', 'Bebidas não alcoólicas'],
      ['Gelo seco kg', 'Dry goods', undefined],
    ]);
    expect(insumos[0]).toEqual(guardado); // o que já existia não se repete nem muda
    expect([relatorio.criados, relatorio.jaRegistrados]).toEqual([3, 1]);
    expect(gruposDeInsumos(insumos).map((g) => g.nome)).toEqual(['Bebidas não alc', 'Dry goods', 'Laticínios', 'Secos']);
  });

  it('registrar de novo a mesma planilha não muda nada nem repete categoria', () => {
    const primeiro = registrarItensDaPlanilha([guardado], itens);
    const segundo = registrarItensDaPlanilha(primeiro.insumos, itens);
    expect(segundo.mudou).toBe(false);
    expect(segundo.insumos).toEqual(primeiro.insumos);
    expect(segundo.relatorio.jaRegistrados).toBe(4);
  });

  it('a categoria guardada toda em maiúsculas (de um registro antigo) passa ao padrão, sem repetir o grupo', () => {
    const antigo: Insumo = { ...guardado, id: 'acucar', codigo: 'MPDG001', nome: 'Açúcar', categoria: 'SECOS', subcategoria: 'AÇÚCARES' };
    const { insumos, mudou } = registrarItensDaPlanilha([guardado, antigo], itens.slice(0, 1));
    expect(mudou).toBe(true);
    expect(insumos.map((i) => [i.nome, i.categoria, i.subcategoria])).toEqual([
      ['Farinha de trigo', 'Secos', undefined],
      ['Açúcar', 'Secos', 'Açúcares'],
    ]);
    expect(gruposDeInsumos(insumos).map((g) => [g.nome, g.quantidade])).toEqual([['Secos', 2]]);
  });
});
