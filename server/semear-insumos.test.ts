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
    expect(primeiro.precos.map((p) => [p.arquivo, p.relatorio?.aplicados.length])).toEqual([['a-mercado.json', 2], ['b-atacado.json', 1]]);
    const repos = criarRepositoriosLocais(armazenamento);
    const espaguete = (await repos.insumos.listar()).find((i) => i.nome === 'Espaguete')!;
    expect(espaguete).toMatchObject({ precoPorEmbalagem: 6.98, precoDeBase: { fonte: 'Mercado Central', data: '2026-10-12' }, precoDefinido: false });
    expect(resumoDoResultado(primeiro)).toContain('2 linhas');

    // a dona digita o preço do Penne; ligar de novo não o troca. O Espaguete volta a passar pelos dois arquivos e termina igual.
    await repos.insumos.salvar(dadosComPrecoDeCompra((await repos.insumos.listar()).find((i) => i.nome === 'Penne')!, 7.77));
    const antes = armazenamento.getItem('encomendas:insumos');
    const segundo = await semearInsumos(armazenamento, pasta);
    expect(segundo.registro).toMatchObject({ criados: 0, jaRegistrados: 2 });
    expect(segundo.precos[0].relatorio?.mantidos.map((m) => m.nome)).toEqual(['Penne']);
    expect(JSON.parse(armazenamento.getItem('encomendas:insumos')!)).toEqual(JSON.parse(antes!));
    expect((await repos.insumos.listar()).find((i) => i.nome === 'Penne')).toMatchObject({ precoPorEmbalagem: 7.77, precoDefinido: true });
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
});
