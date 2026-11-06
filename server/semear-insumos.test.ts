import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { dadosComPrecoDeCompra } from '@/dominio/insumos';
import { criarArmazenamento } from './armazenamento';
import { resumoDoResultado, semearInsumos, textoDoResultado } from './semear-insumos';

const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

/** Uma pasta `dados-origem/` de teste, com a planilha e os arquivos de preços dados. */
function origem(itens: unknown[] | null, precos: Record<string, unknown> = {}) {
  const pasta = mkdtempSync(join(tmpdir(), 'origem-'));
  pastas.push(pasta);
  if (itens) writeFileSync(join(pasta, 'insumos-da-planilha.json'), JSON.stringify(itens));
  if (Object.keys(precos).length) mkdirSync(join(pasta, 'precos'));
  for (const [arquivo, conteudo] of Object.entries(precos)) writeFileSync(join(pasta, 'precos', arquivo), typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
  return pasta;
}
const ITENS = [
  { linha: 1, codigo: 'MPMS001', nome: 'Espaguete', categoria: 'MASSAS', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1.02 },
  { linha: 2, codigo: 'MPMS002', nome: 'Penne', categoria: 'MASSAS', subcategoria: null, unidade: 'kg', embalagem: null, fc: 0.54 },
];
const preco = (nome: string, valor: number, data = '2026-10-10') => ({ codigo: null, nome, preco: valor, unidade: 'kg', fonte: 'Mercado Central', data });

describe('insumos da planilha e preços de base ao ligar o servidor (e em `npm run insumos`)', () => {
  it('registra os itens e aplica os arquivos de preços em ordem; rodar de novo não grava nada', async () => {
    const armazenamento = criarArmazenamento();
    const pasta = origem(ITENS, { 'a-mercado.json': [preco('Espaguete', 6.5), preco('Penne', 6)], 'b-atacado.json': { precos: [preco('Espaguete', 6.98, '2026-10-12')] } });
    const primeiro = await semearInsumos(armazenamento, pasta);
    expect(primeiro.registro).toMatchObject({ total: 2, criados: 2 });
    // o Espaguete está nos dois arquivos: vale só a pesquisa mais nova (a do atacado); o do mercado fica como substituído
    expect(primeiro.precos.map((p) => [p.arquivo, p.relatorio?.aplicados.length])).toEqual([['a-mercado.json', 1], ['b-atacado.json', 1]]);
    expect(primeiro.precos[0].substituidos?.map((s) => s.nome)).toEqual(['Espaguete']);
    const repos = criarRepositoriosLocais(armazenamento);
    const espaguete = (await repos.insumos.listar()).find((i) => i.nome === 'Espaguete')!;
    expect(espaguete).toMatchObject({ precoPorEmbalagem: 6.98, precoDeBase: { fonte: 'Mercado Central', data: '2026-10-12' }, precoDefinido: false });
    expect(resumoDoResultado(primeiro)).toContain('2 linhas');

    // a dona digita o preço do Penne; ligar de novo não o troca, e o Espaguete não vai e volta entre os dois arquivos.
    await repos.insumos.salvar(dadosComPrecoDeCompra((await repos.insumos.listar()).find((i) => i.nome === 'Penne')!, 7.77));
    const antes = armazenamento.getItem('encomendas:insumos');
    const segundo = await semearInsumos(armazenamento, pasta);
    expect(segundo.registro).toMatchObject({ criados: 0, jaRegistrados: 2 });
    expect(segundo.precos[0].relatorio?.mantidos.map((m) => m.nome)).toEqual(['Penne']);
    expect(segundo.precos.flatMap((p) => p.relatorio?.aplicados ?? [])).toEqual([]);
    expect(JSON.parse(armazenamento.getItem('encomendas:insumos')!)).toEqual(JSON.parse(antes!));
    expect((await repos.insumos.listar()).find((i) => i.nome === 'Penne')).toMatchObject({ precoPorEmbalagem: 7.77, precoDefinido: true });
  });

  it('ao ligar sobre dados de um registro anterior: tira o item "18º" que ele mesmo criou, põe FC 1 na bebida, corrige "LATICÍNEOS" e não repete nada na vez seguinte', async () => {
    const armazenamento = criarArmazenamento();
    const repos = criarRepositoriosLocais(armazenamento);
    // como o registro anterior deixou: os "18º" de BOVINO e AVES entravam, a bebida ficava "Sem FC" e a categoria vinha com o erro da planilha
    const antigos = [
      { linha: 1, codigo: 'X1', nome: 'Bife Antigo', categoria: 'BOVINO', subcategoria: null, unidade: 'und', embalagem: null, fc: 1 },
      { linha: 2, codigo: null, nome: 'Iscas Antigas', categoria: 'AVES', subcategoria: null, unidade: 'kg', embalagem: null, fc: 1 },
      { linha: 3, codigo: 'MPBN105', nome: 'Gelo Escama', categoria: 'BEBIDAS NÃO ALC CONGELADA', subcategoria: null, unidade: 'und', embalagem: 'Pacote', fc: 0 },
      { linha: 4, codigo: 'MPLT001', nome: 'Coalhada Seca da planilha', categoria: 'QUEIJOS', subcategoria: null, unidade: 'L', embalagem: null, fc: 1 },
    ];
    await repos.insumos.registrarDaPlanilha(antigos as never);
    const renomeado: Record<string, object> = {
      'Bife antigo': { nome: '18º - Bife de Contra-filé 90g', codigo: 'SMPB033' },
      'Iscas antigas': { nome: '18º - Iscas de Frango 130g' },
      'Coalhada seca da planilha': { categoria: 'LATICÍNEOS' }, // os nomes já entraram no padrão de escrita
    };
    armazenamento.setItem('encomendas:insumos', JSON.stringify((await repos.insumos.listar()).map((i) => ({ ...i, ...renomeado[i.nome] }))));
    const iscas = (await repos.insumos.listar()).find((i) => i.nome === '18º - Iscas de Frango 130g')!;
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: iscas.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: 'compra-das-iscas' });

    const pasta = origem(
      [
        { linha: 3288, codigo: 'SMPB033', nome: '18º - Bife de Contra-filé 90g', categoria: 'BOVINO', subcategoria: 'PROTEÍNAS BOVINAS', unidade: 'und', embalagem: null, fc: 1 },
        { linha: 3357, codigo: null, nome: '18º - Iscas de Frango 130g', categoria: 'AVES', subcategoria: 'PROTEÍNAS AVES', unidade: 'kg', embalagem: null, fc: 1 },
        { linha: 206, codigo: 'MPBN105', nome: 'Gelo Escama', categoria: 'BEBIDAS NÃO ALC CONGELADA', subcategoria: null, unidade: 'und', embalagem: 'Pacote', fc: null },
        { linha: 700, codigo: 'MPLT001', nome: 'Coalhada Seca da planilha', categoria: 'LATICÍNEOS', subcategoria: null, unidade: 'L', embalagem: null, fc: 1 },
      ],
      { 'a.json': [{ codigo: 'SMPB033', nome: '18º - Bife de Contra-filé 90g', preco: 6.07, unidade: 'und', fonte: 'Mercado Central', data: '2026-10-13' }, { codigo: 'MPLT001', nome: 'Coalhada Seca da planilha', preco: 30, unidade: 'L', fonte: 'Mercado Central', data: '2026-10-13' }] },
    );
    const primeiro = await semearInsumos(armazenamento, pasta);
    const depois = await repos.insumos.listar();
    const doNome = (nome: string) => depois.find((i) => i.nome === nome);
    expect(doNome('18º - Bife de Contra-filé 90g')).toBeUndefined(); // criado pelo registro e nunca mexido: saiu
    expect(doNome('18º - Iscas de Frango 130g')).toMatchObject({ id: iscas.id, saldo: 1 }); // tem movimentação: fica
    expect(doNome('Gelo escama')).toMatchObject({ fc: 1 });
    expect(doNome('Coalhada seca da planilha')).toMatchObject({ categoria: 'Laticínios', precoPorEmbalagem: 30, precoDeBase: { fonte: 'Mercado Central', data: '2026-10-13' } });
    expect(primeiro.registro).toMatchObject({ criados: 0, removidos: [{ nome: '18º - Bife de contra-filé 90g' }], excluidosMantidos: [{ nome: '18º - Iscas de frango 130g', motivo: 'Tem movimentação de estoque' }] });
    expect(primeiro.precos[0].relatorio?.semInsumo.map((s) => s.nome)).toEqual(['18º - Bife de Contra-filé 90g']); // o preço do item retirado não o traz de volta
    const texto = textoDoResultado(primeiro);
    expect(texto).toContain('1 retirados do cadastro');
    expect(texto).toContain('18º - Iscas de frango 130g: Tem movimentação de estoque');
    expect(texto).toContain('LATICÍNEOS → Laticínios: 1 insumos');
    expect(texto).toContain('registrado com FC 1 por decisão da dona (1)');

    const guardado = armazenamento.getItem('encomendas:insumos');
    const segundo = await semearInsumos(armazenamento, pasta);
    expect(armazenamento.getItem('encomendas:insumos')).toBe(guardado);
    expect(segundo.registro).toMatchObject({ criados: 0, removidos: [], categoriasCorrigidas: [], excluidosMantidos: [{ nome: '18º - Iscas de frango 130g' }] });
    expect(await repos.estoque.conferir()).toEqual([]);
  });

  it('o mesmo item em mais de um arquivo: vale a rodada mais nova (campo `rodada`), depois a pesquisa mais nova (`data`), sem depender do nome do arquivo; rodar de novo não troca nada', async () => {
    const armazenamento = criarArmazenamento();
    const pasta = origem(ITENS, {
      // a segunda rodada da pesquisa (GRUPO_A.json etc.) pode vir com a rodada no arquivo e um nome que fica antes na ordem alfabética
      'GRUPO_A.json': { rodada: 2, precos: [preco('Espaguete', 7.5, '2026-10-01')] },
      'b-mais-nova.json': [preco('Penne', 6.2, '2026-10-20')],
      'z-primeira.json': [preco('Espaguete', 6.5, '2026-10-12'), preco('Penne', 6, '2026-10-10')],
    });
    const primeiro = await semearInsumos(armazenamento, pasta);
    const repos = criarRepositoriosLocais(armazenamento);
    const de = async (nome: string) => (await repos.insumos.listar()).find((i) => i.nome === nome)!;
    expect(await de('Espaguete')).toMatchObject({ precoPorEmbalagem: 7.5, precoDeBase: { data: '2026-10-01' } });
    expect(await de('Penne')).toMatchObject({ precoPorEmbalagem: 6.2, precoDeBase: { data: '2026-10-20' } });
    expect(primeiro.precos.find((p) => p.arquivo === 'z-primeira.json')?.substituidos?.map((s) => s.nome)).toEqual(['Espaguete', 'Penne']);
    expect(textoDoResultado(primeiro)).toContain('2 substituídas por outra entrada do mesmo insumo');

    const guardado = armazenamento.getItem('encomendas:insumos');
    const segundo = await semearInsumos(armazenamento, pasta);
    expect(segundo.precos.flatMap((p) => p.relatorio?.aplicados ?? [])).toEqual([]);
    expect(armazenamento.getItem('encomendas:insumos')).toBe(guardado);
  });

  it('o preço achado pelo nome vale mais que o achado só pelo código, em qualquer ordem (um "18º" com o código do item não troca o preço dele)', async () => {
    for (const ordem of [0, 1]) {
      const armazenamento = criarArmazenamento();
      const entradas = [
        { codigo: 'MPMS002', nome: '18º - Penne 90g', preco: 3, unidade: 'kg', fonte: 'Mercado Central', data: '2026-10-13' },
        { codigo: 'MPMS002', nome: 'Penne', preco: 6, unidade: 'kg', fonte: 'Mercado Central', data: '2026-10-13' },
      ];
      await semearInsumos(armazenamento, origem(ITENS, { 'a.json': ordem ? entradas.reverse() : entradas }));
      const penne = (await criarRepositoriosLocais(armazenamento).insumos.listar()).find((i) => i.nome === 'Penne');
      expect(penne).toMatchObject({ precoPorEmbalagem: 6 });
      const segundo = await semearInsumos(armazenamento, origem(ITENS, { 'a.json': entradas }));
      expect(segundo.precos[0].relatorio?.aplicados).toEqual([]);
    }
  });

  it('sem a planilha e sem a pasta de preços, não faz nada; arquivo de preços estragado é relatado e não impede os outros', async () => {
    const armazenamento = criarArmazenamento();
    const vazio = await semearInsumos(armazenamento, origem(null));
    expect(vazio).toEqual({ precos: [] });
    expect(armazenamento.length).toBe(0);
    expect(textoDoResultado(vazio)).toContain('não encontrado');

    const resultado = await semearInsumos(armazenamento, origem(ITENS, { 'a.json': '{ estragado', 'b.json': [preco('Penne', 6)] }));
    expect(resultado.precos[0]).toMatchObject({ arquivo: 'a.json', erro: expect.any(String) });
    expect(resultado.precos[1].relatorio?.aplicados).toHaveLength(1);
    expect(textoDoResultado(resultado)).toContain('não foi possível ler');
  });

  it('os insumos básicos (`insumos-basicos.json`) entram "Sem preço" na categoria certa, sem duplicar o que já existe; ligar de novo não repete', async () => {
    const armazenamento = criarArmazenamento();
    const pasta = origem(ITENS);
    const basicos = [
      { linha: 1, codigo: null, nome: 'Chuchu', categoria: 'HORTIFRUTI', subcategoria: null, unidade: 'kg', embalagem: null, fc: null },
      // o Espaguete já veio da planilha: não duplica nem troca nada nele
      { linha: 2, codigo: null, nome: 'espaguete', categoria: 'SECOS', subcategoria: null, unidade: 'kg', embalagem: null, fc: null },
    ];
    writeFileSync(join(pasta, 'insumos-basicos.json'), JSON.stringify(basicos));
    const primeiro = await semearInsumos(armazenamento, pasta);
    expect(primeiro.basicos).toMatchObject({ total: 2, criados: 1, jaRegistrados: 1 });
    const repos = criarRepositoriosLocais(armazenamento);
    const lista = await repos.insumos.listar();
    expect(lista.find((i) => i.nome === 'Chuchu')).toMatchObject({ categoria: 'Hortifruti', unidade: 'kg', semPreco: true, precoDefinido: false, saldo: 0 });
    expect(lista.find((i) => i.nome === 'Chuchu')).not.toHaveProperty('fc');
    expect(lista.filter((i) => i.nome.toLowerCase() === 'espaguete')).toHaveLength(1);
    expect(lista.find((i) => i.nome === 'Espaguete')).toMatchObject({ categoria: 'Massas', codigo: 'MPMS001' });
    expect(textoDoResultado(primeiro)).toContain('Insumos básicos: 2 linhas, 1 criados');

    const segundo = await semearInsumos(armazenamento, pasta);
    expect(segundo.basicos).toMatchObject({ criados: 0, jaRegistrados: 2 });
  });
});
