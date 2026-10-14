/**
 * Os insumos da planilha da dona e os preços de base da pesquisa de mercado entram no cadastro a partir da pasta
 * `dados-origem/` do projeto:
 *   - `insumos-da-planilha.json`: os itens (alimentos e bebidas) extraídos da planilha de insumos;
 *   - `precos/*.json`: listas de `{ codigo, nome, preco, unidade, fonte, data }`.
 * Roda quando o servidor liga e pelo comando `npm run insumos`. Pode rodar quantas vezes for: não duplica, não mexe em
 * saldo nem em movimentação e NUNCA troca um preço da dona (as regras estão em `dominio/insumos-da-planilha.ts`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { ItemDaPlanilha, PrecoDeBaseDoArquivo, RelatorioDoRegistro, RelatorioDosPrecosDeBase } from '@/dominio/insumos-da-planilha';

export const ARQUIVO_DOS_INSUMOS = 'insumos-da-planilha.json';
export const PASTA_DOS_PRECOS = 'precos';

export interface ResultadoDaSemente {
  /** `undefined` quando o arquivo dos insumos não existe na pasta. */
  registro?: RelatorioDoRegistro;
  precos: { arquivo: string; relatorio?: RelatorioDosPrecosDeBase; erro?: string }[];
}

const lerJson = (caminho: string): unknown => JSON.parse(readFileSync(caminho, 'utf8').replace(/^﻿/, ''));
/** Aceita a lista direto ou dentro de `{ precos: [...] }` / `{ itens: [...] }`. */
function comoLista(valor: unknown): unknown[] | null {
  if (Array.isArray(valor)) return valor;
  const dentro = valor && typeof valor === 'object' ? ((valor as Record<string, unknown>).precos ?? (valor as Record<string, unknown>).itens) : undefined;
  return Array.isArray(dentro) ? dentro : null;
}

export async function semearInsumos(armazenamento: Storage, pastaDeOrigem: string): Promise<ResultadoDaSemente> {
  const repos = criarRepositoriosLocais(armazenamento);
  const resultado: ResultadoDaSemente = { precos: [] };
  const arquivoDosInsumos = join(pastaDeOrigem, ARQUIVO_DOS_INSUMOS);
  if (existsSync(arquivoDosInsumos)) {
    const itens = comoLista(lerJson(arquivoDosInsumos));
    if (itens) resultado.registro = await repos.insumos.registrarDaPlanilha(itens as ItemDaPlanilha[]);
  }
  const pastaDosPrecos = join(pastaDeOrigem, PASTA_DOS_PRECOS);
  if (existsSync(pastaDosPrecos)) {
    // em ordem alfabética: se dois arquivos trazem o mesmo item, vale o do último
    for (const arquivo of readdirSync(pastaDosPrecos).filter((a) => a.toLowerCase().endsWith('.json')).sort()) {
      try {
        const precos = comoLista(lerJson(join(pastaDosPrecos, arquivo)));
        if (!precos) throw new Error('O arquivo não traz uma lista de preços.');
        resultado.precos.push({ arquivo, relatorio: await repos.insumos.aplicarPrecosDeBase(precos as PrecoDeBaseDoArquivo[]) });
      } catch (erro) {
        resultado.precos.push({ arquivo, erro: erro instanceof Error ? erro.message : String(erro) });
      }
    }
  }
  return resultado;
}

const nomes = (lista: { nome: string; codigo?: string; linha?: number }[], limite = 400) =>
  lista
    .slice(0, limite)
    .map((l) => `    ${l.linha !== undefined ? `linha ${l.linha}: ` : ''}${l.nome}${l.codigo ? ` (${l.codigo})` : ''}`)
    .join('\n');

/** O relatório em texto (para o console e para quem roda `npm run insumos`). */
export function textoDoResultado(r: ResultadoDaSemente): string {
  const partes: string[] = [];
  const g = r.registro;
  if (!g) partes.push(`Insumos da planilha: arquivo ${ARQUIVO_DOS_INSUMOS} não encontrado.`);
  else {
    partes.push(
      `Insumos da planilha: ${g.total} linhas, ${g.preparosDaCasa.length} preparos da casa (de fora), ${g.removidos.length} retirados do cadastro, ${g.criados} criados, ${g.unidos.length} unidos a insumos que já existiam, ${g.jaRegistrados} já registrados, ` +
        `${g.repetidos.length} nomes repetidos (de fora), ${g.semUnidade.length} sem unidade (de fora). O cadastro tem ${g.noCadastro} insumos (${g.dasReceitas} em "Itens das Receitas").`,
    );
    if (g.removidos.length) partes.push(`  Retirados do cadastro (itens da casa que um registro anterior tinha criado, sem movimentação, sem saldo e sem preço da dona):\n${nomes(g.removidos)}`);
    if (g.excluidosMantidos.length) partes.push(`  Itens da casa que continuam no cadastro (não foram retirados):\n${g.excluidosMantidos.map((l) => `    ${l.nome}${l.codigo ? ` (${l.codigo})` : ''}: ${l.motivo}`).join('\n')}`);
    if (g.fcDaDona.length) partes.push(`  FC vazio na planilha, registrado com FC 1 por decisão da dona (${g.fcDaDona.length}):\n${nomes(g.fcDaDona)}`);
    if (g.categoriasCorrigidas.length) partes.push(`  Categorias com o nome corrigido:\n${g.categoriasCorrigidas.map((c) => `    ${c.de} → ${c.para}: ${c.insumos} insumos`).join('\n')}`);
    if (g.unidos.length) partes.push(`  Unidos (o insumo que já existia recebeu código, FC e categoria):\n${nomes(g.unidos)}`);
    const diferentes = g.unidos.filter((u) => u.unidadeDoInsumo !== u.unidadeDaPlanilha);
    if (diferentes.length)
      partes.push(`  Unidos com unidade diferente (ficou a do insumo que já existia):\n${diferentes.map((u) => `    ${u.nome}: ${u.unidadeDoInsumo} (planilha: ${u.unidadeDaPlanilha})`).join('\n')}`);
    if (g.repetidos.length) partes.push(`  Nomes repetidos (ficou a primeira linha):\n${g.repetidos.map((l) => `    linha ${l.linha}: ${l.nome} (${l.codigo}), ficou a linha ${l.ficouALinha}`).join('\n')}`);
    if (g.preparosDaCasa.length) {
      const porCategoria = new Map<string, number>();
      for (const l of g.preparosDaCasa) {
        const grupo = /^18º/.test(l.nome) && l.categoria !== '18º MICRO' ? 'Nome começando por "18º"' : l.categoria;
        porCategoria.set(grupo, (porCategoria.get(grupo) ?? 0) + 1);
      }
      partes.push(`  Preparos da casa, de fora por decisão da dona:\n${[...porCategoria].map(([c, n]) => `    ${c}: ${n}`).join('\n')}`);
    }
    if (g.semUnidade.length) partes.push(`  Sem unidade (de fora):\n${nomes(g.semUnidade)}`);
    if (g.semFC.length) partes.push(`  Sem FC (${g.semFC.length}):\n${nomes(g.semFC)}`);
    if (g.semCategoria.length) partes.push(`  Sem categoria (${g.semCategoria.length}):\n${nomes(g.semCategoria)}`);
    if (g.categoriasUnidas.length) partes.push(`  Categorias unidas:\n${g.categoriasUnidas.map((l) => `    ${l.nome}: ${l.de} → ${l.para}`).join('\n')}`);
    if (g.codigosRepetidos.length) partes.push(`  Códigos repetidos (${g.codigosRepetidos.length}; os itens ficam):\n${g.codigosRepetidos.map((c) => `    ${c.codigo}: ${c.nomes.join(' | ')}`).join('\n')}`);
  }
  if (!r.precos.length) partes.push(`Preços de base: nenhum arquivo em ${PASTA_DOS_PRECOS}/.`);
  for (const { arquivo, relatorio: p, erro } of r.precos) {
    if (erro || !p) {
      partes.push(`Preços de base (${arquivo}): não foi possível ler. ${erro ?? ''}`);
      continue;
    }
    partes.push(
      `Preços de base (${arquivo}): ${p.total} entradas, ${p.aplicados.length} aplicadas, ${p.iguais} já estavam iguais, ${p.mantidos.length} mantidas com o preço da dona, ` +
        `${p.semInsumo.length} sem insumo, ${p.unidadeDiferente.length} com unidade de outra medida, ${p.invalidos.length} inválidas.`,
    );
    if (p.mantidos.length) partes.push(`  Mantidos com o preço da dona:\n${nomes(p.mantidos)}`);
    if (p.semInsumo.length) partes.push(`  Sem insumo com esse nome:\n${nomes(p.semInsumo)}`);
    if (p.unidadeDiferente.length) partes.push(`  Unidade de outra medida:\n${p.unidadeDiferente.map((u) => `    ${u.nome}: preço por ${u.unidadeDoPreco}, insumo em ${u.unidadeDoInsumo}`).join('\n')}`);
    if (p.invalidos.length) partes.push(`  Inválidas:\n${nomes(p.invalidos)}`);
  }
  return partes.join('\n');
}

/** A primeira linha de cada parte: o que cabe no console do servidor ao ligar. */
export const resumoDoResultado = (r: ResultadoDaSemente) =>
  textoDoResultado(r)
    .split('\n')
    .filter((l) => !l.startsWith(' '))
    .join('\n');
