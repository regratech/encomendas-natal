import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { NovoPedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import type { Arquivo, Documento } from './armazenamento-supabase';
import { abrirArmazenamentoEmTabelas, ErroDeContagem, type MarcaDaColecao, type PersistenciaEmTabelas } from './armazenamento-em-tabelas';
import { conferenciaOk, copiarParaTabelas, planejarCopia, verificarTabelas } from './migrar-para-tabelas';
import { COLECOES, estadoDoValor, linhasDaLista, mudancaDaChave, textoDaLista, textoDoEstado, type Mudanca } from './tabelas';

const PEDIDOS = 'encomendas:pedidos';
const INSUMOS = 'encomendas:insumos';
const COMPRAS = 'encomendas:lista-de-compras';

/**
 * Uma persistência na memória que faz o mesmo que as funções do banco (`gravar_chave`, `proximo_numero`,
 * `garantir_ultimo_numero`), anota cada chamada e pode falhar nas próximas `falhar` gravações.
 */
function bancoFalso() {
  const tabelas = new Map<string, Map<string, { ordem: number; texto: string }>>();
  const configuracoes = new Map<string, string>();
  const colecoes = new Map<string, MarcaDaColecao>();
  const contadores = new Map<string, number>();
  const arquivos = new Map<string, Arquivo>();
  const mudancas: Mudanca[] = [];
  const estado = { falhar: 0, falharChave: '' };
  const tabela = (nome: string) => tabelas.get(nome) ?? tabelas.set(nome, new Map()).get(nome)!;

  const persistencia: PersistenciaEmTabelas = {
    lerConfiguracoes: async () => [...configuracoes].map(([chave, valor]) => ({ chave, valor })),
    lerColecoes: async () => [...colecoes.values()].map((m) => ({ ...m })),
    lerLinhas: async (nome) => [...tabela(nome)].map(([id, l]) => ({ id, ...l })).sort((a, b) => a.ordem - b.ordem),
    async gravarChave(m) {
      if (estado.falhar > 0 || estado.falharChave === m.chave) {
        if (estado.falhar > 0) estado.falhar--;
        throw new Error(`falha simulada em ${m.chave}`);
      }
      mudancas.push(structuredClone(m));
      const anterior = colecoes.get(m.chave);
      if (m.operacao !== 'colecao') {
        if (anterior) {
          tabela(anterior.tabela).clear();
          colecoes.delete(m.chave);
        }
        if (m.operacao === 'valor') configuracoes.set(m.chave, m.valor);
        else configuracoes.delete(m.chave);
        return;
      }
      if (anterior && anterior.tabela !== m.tabela) throw new Error('tabela de outra chave');
      // uma transação: trabalha numa cópia e só troca no fim
      const linhas = new Map(tabela(m.tabela));
      if (m.completa) for (const id of [...linhas.keys()]) if (!m.gravar.some((g) => g.id === id)) linhas.delete(id);
      for (const id of m.apagar) linhas.delete(id);
      for (const g of m.gravar) linhas.set(g.id, { ordem: g.ordem, texto: g.dados });
      for (const o of m.ordens) {
        const l = linhas.get(o.id);
        if (l) linhas.set(o.id, { ...l, ordem: o.ordem });
      }
      if (linhas.size !== m.total) throw new ErroDeContagem(`contagem diferente em ${m.tabela}`);
      tabelas.set(m.tabela, linhas);
      configuracoes.delete(m.chave);
      colecoes.set(m.chave, { chave: m.chave, tabela: m.tabela, total: m.total });
    },
    async proximoNumero(contador, minimo) {
      const proximo = Math.max((contadores.get(contador) ?? -Infinity) + 1, minimo ?? 0, 5400);
      contadores.set(contador, proximo);
      return proximo;
    },
    async garantirUltimoNumero(contador, ultimo) {
      contadores.set(contador, Math.max(contadores.get(contador) ?? 0, ultimo, 0));
      return contadores.get(contador)!;
    },
    listarArquivos: async () => [...arquivos.keys()],
    baixarArquivo: async (chave) => arquivos.get(chave) ?? null,
    enviarArquivo: async (chave, arquivo) => void arquivos.set(chave, arquivo),
    apagarArquivos: async (chaves) => void chaves.forEach((c) => arquivos.delete(c)),
  };
  return { persistencia, tabelas, configuracoes, colecoes, contadores, mudancas, estado };
}

const semEspera = { esperar: async () => undefined, avisar: () => undefined };
const pedido = (id: string, numero: number, extra: Record<string, unknown> = {}) => ({ id, numero, criadoEm: '2026-10-01T10:00:00.000Z', ...extra });
const json = (v: unknown) => JSON.stringify(v);

describe('listas em linhas', () => {
  it('a lista dividida em linhas volta exatamente igual (ordem das propriedades, acentos, números)', () => {
    const lista = [{ z: 1, id: 'b', a: 'ç', n: [1.5, null] }, { id: 'a', m: { y: true, b: 'x' } }];
    const linhas = linhasDaLista(json(lista), 'id')!;
    expect(linhas.map((l) => [l.id, l.ordem])).toEqual([['b', 0], ['a', 1]]);
    expect(textoDaLista([...linhas].reverse())).toBe(json(lista));
    expect(textoDaLista([])).toBe('[]');
  });

  it('o que não é lista de registros com id único fica inteiro como valor', () => {
    for (const valor of [{ a: 1 }, ['x'], [{ id: 'a' }, { id: 'a' }], [{ nome: 'sem id' }], [{ id: 1 }], [null], 5]) {
      expect(linhasDaLista(json(valor), 'id')).toBeNull();
      expect(estadoDoValor(PEDIDOS, json(valor))).toEqual({ tipo: 'valor', texto: json(valor) });
    }
    expect(estadoDoValor('encomendas:configuracao', json([{ id: 'a' }]))?.tipo).toBe('valor');
    expect(estadoDoValor(PEDIDOS, null)).toBeUndefined();
  });

  it('a lista de compras usa a chave do item como id', () => {
    expect(COLECOES[COMPRAS]).toEqual({ tabela: 'itens_da_lista_de_compras', campoDoId: 'chave' });
    const estado = estadoDoValor(COMPRAS, json([{ chave: 'farinha', nome: 'Farinha' }]));
    expect(estado?.tipo === 'colecao' && [...estado.linhas.keys()]).toEqual(['farinha']);
  });

  it('cada chave de lista tem a sua tabela', () => {
    const tabelas = Object.values(COLECOES).map((c) => c.tabela);
    expect(new Set(tabelas).size).toBe(tabelas.length);
    expect(tabelas).not.toContain('colecao_de_teste');
  });

  it('as chaves novas da rodada 5 (planos de evento e responsáveis das etapas) são listas de registros com tabela própria', () => {
    expect(COLECOES['encomendas:planos-de-evento']).toEqual({ tabela: 'planos_de_evento', campoDoId: 'id' });
    expect(COLECOES['encomendas:responsaveis-das-etapas']).toEqual({ tabela: 'responsaveis_das_etapas', campoDoId: 'id' });
    // a configuração do frete é um objeto só: fica em `configuracoes`
    expect(COLECOES['encomendas:frete']).toBeUndefined();
  });

  it('toda tabela de COLECOES está na lista das permitidas da `gravar_chave` mais nova (senão o banco recusa a gravação)', () => {
    const pasta = join(process.cwd(), 'supabase', 'migrations');
    const comAFuncao = readdirSync(pasta)
      .filter((n) => n.endsWith('.sql'))
      .sort()
      .map((n) => readFileSync(join(pasta, n), 'utf8'))
      // a mais nova que define a lista (a M2 só troca a antiga, sem o buffet, por uma que chama a do Regra 3)
      .filter((sql) => sql.includes('function public.gravar_chave(') && sql.includes('c_tabelas constant text[]'));
    const lista = /c_tabelas constant text\[\] := array\[([^\]]*)\]/.exec(comAFuncao[comAFuncao.length - 1])?.[1] ?? '';
    const permitidas = [...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    for (const { tabela } of Object.values(COLECOES)) expect(permitidas, tabela).toContain(tabela);
  });
});

describe('o que mudou numa chave', () => {
  const de = (lista: unknown[]) => estadoDoValor(PEDIDOS, json(lista));

  it('manda só as linhas novas e mudadas, os ids que saíram e as posições que mudaram', () => {
    const antes = de([pedido('a', 1), pedido('b', 2), pedido('c', 3)]);
    const depois = de([pedido('c', 3), pedido('b', 2, { total: 9 }), pedido('d', 4)]);
    const m = mudancaDaChave(PEDIDOS, antes, depois);
    expect(m).toMatchObject({ operacao: 'colecao', tabela: 'pedidos', total: 3, completa: false, apagar: ['a'] });
    expect(m?.operacao === 'colecao' && m.gravar.map((g) => [g.id, g.ordem])).toEqual([['b', 1], ['d', 2]]);
    expect(m?.operacao === 'colecao' && m.ordens).toEqual([{ id: 'c', ordem: 0 }]);
  });

  it('nada mudou: nada a mandar; acrescentar no fim manda uma linha só', () => {
    const lista = [pedido('a', 1), pedido('b', 2)];
    expect(mudancaDaChave(PEDIDOS, de(lista), de(lista))).toBeNull();
    const m = mudancaDaChave(PEDIDOS, de(lista), de([...lista, pedido('c', 3)]));
    expect(m?.operacao === 'colecao' && [m.gravar.length, m.apagar.length, m.ordens.length]).toEqual([1, 0, 0]);
  });

  it('uma lista vazia ainda existe; apagar a chave tira tudo', () => {
    expect(mudancaDaChave(PEDIDOS, undefined, de([]))).toMatchObject({ operacao: 'colecao', total: 0 });
    expect(mudancaDaChave(PEDIDOS, de([pedido('a', 1)]), undefined)).toEqual({ operacao: 'apagar', chave: PEDIDOS });
    expect(mudancaDaChave(PEDIDOS, undefined, undefined)).toBeNull();
  });

  it('valor avulso: só manda quando o texto muda; completa manda tudo', () => {
    const v = estadoDoValor('encomendas:ultimo-numero', '5400');
    expect(mudancaDaChave('encomendas:ultimo-numero', v, v)).toBeNull();
    expect(mudancaDaChave('encomendas:ultimo-numero', v, estadoDoValor('encomendas:ultimo-numero', '5401'))).toEqual({ operacao: 'valor', chave: 'encomendas:ultimo-numero', valor: '5401' });
    const lista = [pedido('a', 1)];
    const m = mudancaDaChave(PEDIDOS, de(lista), de(lista), true);
    expect(m).toMatchObject({ completa: true, total: 1 });
    expect(m?.operacao === 'colecao' && m.gravar.length).toBe(1);
  });
});

describe('armazenamento em tabelas', () => {
  it('ao ligar, monta cada chave igual ao que foi gravado; a chave que nunca existiu continua sem valor', async () => {
    const banco = bancoFalso();
    const primeiro = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    const valores: Record<string, string> = {
      [PEDIDOS]: json([pedido('a', 5400, { z: 'ç', dados: { b: 1, a: 2 } }), pedido('b', 5401)]),
      'encomendas:conjuntos-de-cores': '[]',
      'encomendas:configuracao': json({ whatsapp: '1', chavePix: 'x' }),
      'encomendas:producao-faltas': json({ 'produto:x': ['a'], 'pedido:y': [] }),
      'encomendas:descricoes-semeadas': 'true',
      'encomendas:nulo': 'null',
      [COMPRAS]: json([{ chave: 'k1', nome: 'A' }, { chave: 'k2', nome: 'B' }]),
    };
    for (const [chave, valor] of Object.entries(valores)) primeiro.setItem(chave, valor);
    expect(await primeiro.esvaziar()).toBe(true);
    expect(banco.tabelas.get('pedidos')?.size).toBe(2);
    expect(banco.configuracoes.has(PEDIDOS)).toBe(false);

    const segundo = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    for (const [chave, valor] of Object.entries(valores)) expect(segundo.getItem(chave)).toBe(valor);
    expect(segundo.getItem(INSUMOS)).toBeNull();
    expect(segundo.length).toBe(Object.keys(valores).length);
  });

  it('cada gravação manda só o que mudou (inserir, trocar, apagar, mudar a ordem)', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2), pedido('c', 3)]));
    await arm.esvaziar();
    banco.mudancas.length = 0;

    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2), pedido('c', 3), pedido('d', 4)]));
    await arm.esvaziar();
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2, { excluidoEm: 'x' }), pedido('c', 3), pedido('d', 4)]));
    await arm.esvaziar();
    arm.setItem(PEDIDOS, json([pedido('d', 4), pedido('a', 1), pedido('b', 2, { excluidoEm: 'x' })]));
    await arm.esvaziar();

    const resumo = banco.mudancas.map((m) => (m.operacao === 'colecao' ? { gravar: m.gravar.map((g) => g.id), apagar: m.apagar, ordens: m.ordens.map((o) => o.id) } : m));
    expect(resumo).toEqual([
      { gravar: ['d'], apagar: [], ordens: [] },
      { gravar: ['b'], apagar: [], ordens: [] },
      { gravar: [], apagar: ['c'], ordens: ['d', 'a', 'b'] },
    ]);
    const depois = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    expect(depois.getItem(PEDIDOS)).toBe(arm.getItem(PEDIDOS));
  });

  it('duas gravações seguidas da mesma chave: a comparação é com o que o banco tem, não com a anterior', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    arm.setItem(PEDIDOS, json([pedido('a', 1)]));
    await arm.esvaziar();
    banco.estado.falhar = 1; // a primeira tentativa falha: as duas mudanças se juntam na fila
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2)]));
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2), pedido('c', 3)]));
    expect(await arm.esvaziar()).toBe(true);
    expect([...banco.tabelas.get('pedidos')!.keys()].sort()).toEqual(['a', 'b', 'c']);
    expect((await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera)).getItem(PEDIDOS)).toBe(arm.getItem(PEDIDOS));
  });

  it('uma chave que falha não segura as outras e é gravada quando o banco volta', async () => {
    const banco = bancoFalso();
    const avisos: string[] = [];
    // uma espera de verdade (curta): sem ela, as tentativas seguidas não deixam o teste continuar
    const esperar = (ms: number) => new Promise<void>((pronto) => setTimeout(pronto, Math.min(ms, 2)));
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, { esperar, avisar: (m) => avisos.push(m) });
    banco.estado.falharChave = PEDIDOS;
    arm.setItem(PEDIDOS, json([pedido('a', 1)]));
    arm.setItem('encomendas:ultimo-numero', '5400');
    await new Promise((pronto) => setTimeout(pronto, 20));
    expect(banco.configuracoes.get('encomendas:ultimo-numero')).toBe('5400');
    expect(banco.tabelas.get('pedidos')?.size ?? 0).toBe(0);
    banco.estado.falharChave = '';
    expect(await arm.esvaziar()).toBe(true);
    expect(banco.tabelas.get('pedidos')?.size).toBe(1);
    expect(avisos.length).toBeGreaterThan(0);
  });

  it('se o banco diz que a contagem não bate, a chave vai completa e o banco fica igual à memória', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2)]));
    await arm.esvaziar();
    banco.tabelas.get('pedidos')!.set('intruso', { ordem: 9, texto: json(pedido('intruso', 9)) }); // alguém mexeu por fora
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('b', 2), pedido('c', 3)]));
    expect(await arm.esvaziar()).toBe(true);
    expect(banco.mudancas.at(-1)).toMatchObject({ operacao: 'colecao', completa: true, total: 3 });
    expect([...banco.tabelas.get('pedidos')!.keys()].sort()).toEqual(['a', 'b', 'c']);
  });

  it('uma lista que deixa de ser lista de registros vai para configuracoes e volta igual', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    arm.setItem(PEDIDOS, json([pedido('a', 1)]));
    await arm.esvaziar();
    arm.setItem(PEDIDOS, json([pedido('a', 1), pedido('a', 2)])); // id repetido
    await arm.esvaziar();
    expect(banco.colecoes.has(PEDIDOS)).toBe(false);
    expect(banco.tabelas.get('pedidos')?.size).toBe(0);
    expect((await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera)).getItem(PEDIDOS)).toBe(arm.getItem(PEDIDOS));
    arm.removeItem(PEDIDOS);
    await arm.esvaziar();
    expect(banco.configuracoes.has(PEDIDOS)).toBe(false);
  });

  it('recusa um valor que não é JSON antes de mudar a memória', async () => {
    const arm = await abrirArmazenamentoEmTabelas(bancoFalso().persistencia, semEspera);
    expect(() => arm.setItem(PEDIDOS, 'não é JSON')).toThrow();
    expect(arm.getItem(PEDIDOS)).toBeNull();
  });
});

describe('número dos pedidos', () => {
  it('o contador: nunca repete, nunca volta atrás, nunca abaixo de 5400 nem do mínimo', async () => {
    const { persistencia } = bancoFalso();
    expect(await persistencia.proximoNumero('pedidos', 0)).toBe(5400);
    expect(await persistencia.proximoNumero('pedidos', 10)).toBe(5401);
    expect(await persistencia.proximoNumero('pedidos', 5500)).toBe(5500);
    expect(await persistencia.garantirUltimoNumero('pedidos', 5000)).toBe(5500);
    expect(await persistencia.proximoNumero('pedidos', 0)).toBe(5501);
  });

  const novoPedido = (): NovoPedido => ({
    contaId: 'c1',
    itens: [{ produtoId: 'beef-wellington', nome: 'Item', modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  });

  it('o pedido novo leva o número do contador do banco, mesmo depois de religar com dados que ficaram para trás', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    const repos = criarRepositoriosLocais(arm, { reservarNumeroDoPedido: arm.reservarNumeroDoPedido });
    expect((await repos.pedidos.criar(novoPedido())).numero).toBe(5400);
    expect((await repos.pedidos.criar(novoPedido())).numero).toBe(5401);
    await arm.esvaziar();
    // o contador do banco andou por fora (um pedido que não chegou a ser gravado): o número não volta
    await banco.persistencia.proximoNumero('pedidos', 0);
    const religado = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    const outros = criarRepositoriosLocais(religado, { reservarNumeroDoPedido: religado.reservarNumeroDoPedido });
    const p = await outros.pedidos.criar(novoPedido());
    expect(p.numero).toBe(5403);
    expect(religado.getItem('encomendas:ultimo-numero')).toBe('5403');
  });

  it('sem resposta do banco, usa o próximo pelos dados e avisa', async () => {
    const banco = bancoFalso();
    const avisos: string[] = [];
    const arm = await abrirArmazenamentoEmTabelas({ ...banco.persistencia, proximoNumero: () => Promise.reject(new Error('fora do ar')) }, { ...semEspera, avisar: (m) => avisos.push(m) });
    const repos = criarRepositoriosLocais(arm, { reservarNumeroDoPedido: arm.reservarNumeroDoPedido });
    expect((await repos.pedidos.criar(novoPedido())).numero).toBe(5400);
    expect((await repos.pedidos.criar(novoPedido())).numero).toBe(5401);
    expect(avisos).toHaveLength(2);
    const lento = await abrirArmazenamentoEmTabelas({ ...banco.persistencia, proximoNumero: () => new Promise<number>(() => undefined) }, { ...semEspera, avisar: () => undefined, limiteDoNumeroMs: 5 });
    expect(await lento.reservarNumeroDoPedido(5410)).toBe(5410);
  });
});

describe('cópia de documentos para as tabelas', () => {
  const documentos: Documento[] = [
    { chave: PEDIDOS, valor: json([pedido('a', 5400, { z: 1, dados: { b: 1, a: 2 } }), pedido('b', 5403)]) },
    { chave: 'encomendas:ultimo-numero', valor: '5405' },
    { chave: INSUMOS, valor: json([{ id: 'i1', nome: 'Açúcar', categoria: '' }]) },
    { chave: 'encomendas:conjuntos-de-cores', valor: '[]' },
    { chave: 'encomendas:configuracao', valor: json({ whatsapp: '1', chavePix: 'x' }) },
    { chave: 'encomendas:nulo', valor: 'null' },
  ];

  it('o ensaio não grava nada e mostra o destino de cada chave', async () => {
    const banco = bancoFalso();
    const { plano } = await copiarParaTabelas(documentos, banco.persistencia, { ensaio: true });
    expect(banco.mudancas).toHaveLength(0);
    expect(plano.problemas).toEqual([]);
    expect(plano.ultimoNumero).toBe(5405);
    expect(Object.fromEntries(plano.itens.map((i) => [i.chave, [i.destino, i.linhas]]))).toMatchObject({
      [PEDIDOS]: ['pedidos', 2],
      [INSUMOS]: ['insumos', 1],
      'encomendas:conjuntos-de-cores': ['conjuntos_de_cores', 0],
      'encomendas:configuracao': ['configuracoes', 1],
    });
  });

  it('copia, confere igual, pode repetir e tira o que não está em documentos', async () => {
    const banco = bancoFalso();
    const arm = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    arm.setItem('encomendas:sobra', '1');
    arm.setItem('encomendas:veiculos', json([{ id: 'v1' }]));
    await arm.esvaziar();

    const primeira = await copiarParaTabelas(documentos, banco.persistencia, { ensaio: false });
    expect(primeira.conferencia && conferenciaOk(primeira.conferencia)).toBe(true);
    expect(primeira.contador).toBe(5405);
    expect(banco.configuracoes.has('encomendas:sobra')).toBe(false);
    expect(banco.colecoes.has('encomendas:veiculos')).toBe(false);

    const segunda = await copiarParaTabelas(documentos, banco.persistencia, { ensaio: false });
    expect(segunda.conferencia && conferenciaOk(segunda.conferencia)).toBe(true);
    const lido = await abrirArmazenamentoEmTabelas(banco.persistencia, semEspera);
    for (const d of documentos) expect(lido.getItem(d.chave)).toBe(d.valor);
  });

  it('a conferência acha a chave diferente, a que falta e a que sobra', async () => {
    const banco = bancoFalso();
    await copiarParaTabelas(documentos, banco.persistencia, { ensaio: false });
    const mudados = documentos.map((d) => (d.chave === INSUMOS ? { ...d, valor: '[]' } : d)).filter((d) => d.chave !== 'encomendas:nulo');
    const c = await verificarTabelas([...mudados, { chave: 'encomendas:nova', valor: '1' }], banco.persistencia);
    expect(c.diferentes).toEqual([INSUMOS]);
    expect(c.faltando).toEqual(['encomendas:nova']);
    expect(c.sobrando).toEqual(['encomendas:nulo']);
    expect(conferenciaOk(c)).toBe(false);
  });

  it('número de pedido ou movimentação repetida: aparece no plano e nada é gravado', async () => {
    const banco = bancoFalso();
    const repetidos: Documento[] = [
      { chave: PEDIDOS, valor: json([pedido('a', 5400), pedido('b', 5400)]) },
      { chave: 'encomendas:movimentacoes', valor: json([{ id: 'm1', chaveDaOperacao: 'k' }, { id: 'm2', chaveDaOperacao: 'k' }]) },
    ];
    const { plano, conferencia } = await copiarParaTabelas(repetidos, banco.persistencia, { ensaio: false });
    expect([...plano.problemas].sort()).toEqual(['Movimentação repetida: k.', 'Número de pedido repetido: 5400.']);
    expect(conferencia).toBeUndefined();
    expect(banco.mudancas).toHaveLength(0);
  });

  it('a lista dividida volta igual ao texto de documentos', () => {
    for (const item of planejarCopia(documentos).itens) expect(textoDoEstado(item.estado)).toBe(documentos.find((d) => d.chave === item.chave)!.valor);
  });
});
