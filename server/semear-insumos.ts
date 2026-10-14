/**
 * Os insumos da planilha da dona e os preços de base da pesquisa de mercado entram no cadastro a partir da pasta
 * `dados-origem/` do projeto:
 *   - `insumos-da-planilha.json`: os itens (alimentos e bebidas) extraídos da planilha de insumos;
 *   - `insumos-basicos.json`: o básico da cozinha que faltava no cadastro (no mesmo formato, sem código, sem FC e sem
 *     preço: entram "Sem Preço"); o que já existe com o mesmo nome não se repete;
 *   - `precos/*.json`: listas de `{ codigo, nome, preco, unidade, fonte, data }` (ou `{ "rodada": 2, "precos": [...] }`).
 * Roda quando o servidor liga e pelo comando `npm run insumos`. Pode rodar quantas vezes for: não duplica, não mexe em
 * saldo nem em movimentação e NUNCA troca um preço da dona (as regras estão em `dominio/insumos-da-planilha.ts`).
 *
 * Arquivos de preços novos (a segunda rodada da pesquisa, por exemplo GRUPO_A.json, GRUPO_B.json e GRUPO_C.json) é só
 * pôr na pasta `precos/`: todo `*.json` dela é lido. Quando o mesmo insumo aparece em mais de uma entrada, vale UMA só,
 * sempre a mesma (`escolherPrecosDeBase`): a achada pelo nome antes da achada só pelo código, depois a rodada mais nova
 * (`rodada` na entrada ou no arquivo; sem ela, 1), depois a pesquisa mais nova (`data`), depois o arquivo que vem por
 * último na ordem alfabética. Assim o resultado não depende de quantas vezes o servidor liga, e uma rodada mais nova
 * vence a anterior mesmo que o nome do arquivo venha antes.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { escolherPrecosDeBase, type ArquivoDePrecos, type ItemDaPlanilha, type PrecoDeBaseDoArquivo, type RelatorioDoRegistro, type RelatorioDosPrecosDeBase } from '@/dominio/insumos-da-planilha';

export const ARQUIVO_DOS_INSUMOS = 'insumos-da-planilha.json';
export const ARQUIVO_DOS_BASICOS = 'insumos-basicos.json';
export const PASTA_DOS_PRECOS = 'precos';

export interface ResultadoDaSemente {
  /** `undefined` quando o arquivo dos insumos não existe na pasta. */
  registro?: RelatorioDoRegistro;
  /** O registro dos insumos básicos; `undefined` quando o arquivo não existe. */
  basicos?: RelatorioDoRegistro;
  /** `substituidos`: entradas deste arquivo que perderam para outra entrada do mesmo insumo (ver `escolherPrecosDeBase`). */
  precos: { arquivo: string; relatorio?: RelatorioDosPrecosDeBase; substituidos?: { nome: string; codigo: string }[]; erro?: string }[];
}

const lerJson = (caminho: string): unknown => JSON.parse(readFileSync(caminho, 'utf8').replace(/^﻿/, ''));
/** Aceita a lista direto ou dentro de `{ precos: [...] }` / `{ itens: [...] }`. */
function comoLista(valor: unknown): unknown[] | null {
  if (Array.isArray(valor)) return valor;
  const dentro = valor && typeof valor === 'object' ? ((valor as Record<string, unknown>).precos ?? (valor as Record<string, unknown>).itens) : undefined;
  return Array.isArray(dentro) ? dentro : null;
}
/** A rodada da pesquisa escrita no arquivo (`{ "rodada": 2, "precos": [...] }`), quando há. */
function rodadaDoArquivo(valor: unknown): number | undefined {
  const rodada = valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>).rodada : undefined;
  return typeof rodada === 'number' && Number.isFinite(rodada) ? rodada : undefined;
}

export async function semearInsumos(armazenamento: Storage, pastaDeOrigem: string): Promise<ResultadoDaSemente> {
  const repos = criarRepositoriosLocais(armazenamento);
  const resultado: ResultadoDaSemente = { precos: [] };
  const arquivoDosInsumos = join(pastaDeOrigem, ARQUIVO_DOS_INSUMOS);
  if (existsSync(arquivoDosInsumos)) {
    const itens = comoLista(lerJson(arquivoDosInsumos));
    if (itens) resultado.registro = await repos.insumos.registrarDaPlanilha(itens as ItemDaPlanilha[]);
  }
  // depois da planilha (que manda nos nomes dela) e antes dos preços (que podem trazer o preço de um básico)
  const arquivoDosBasicos = join(pastaDeOrigem, ARQUIVO_DOS_BASICOS);
  if (existsSync(arquivoDosBasicos)) {
    const itens = comoLista(lerJson(arquivoDosBasicos));
    if (itens) resultado.basicos = await repos.insumos.registrarDaPlanilha(itens as ItemDaPlanilha[]);
  }
  const pastaDosPrecos = join(pastaDeOrigem, PASTA_DOS_PRECOS);
  if (existsSync(pastaDosPrecos)) {
    // primeiro lê todos os arquivos (em ordem alfabética); depois escolhe uma entrada só por insumo e aplica
    const lidos: (ArquivoDePrecos | { arquivo: string; erro: string })[] = [];
    for (const arquivo of readdirSync(pastaDosPrecos).filter((a) => a.toLowerCase().endsWith('.json')).sort()) {
      try {
        const conteudo = lerJson(join(pastaDosPrecos, arquivo));
        const precos = comoLista(conteudo);
        if (!precos) throw new Error('O arquivo não traz uma lista de preços.');
        lidos.push({ arquivo, rodada: rodadaDoArquivo(conteudo), precos: precos as PrecoDeBaseDoArquivo[] });
      } catch (erro) {
        lidos.push({ arquivo, erro: erro instanceof Error ? erro.message : String(erro) });
      }
    }
    const validos = lidos.filter((l): l is ArquivoDePrecos => 'precos' in l);
    const escolhidos = escolherPrecosDeBase(await repos.insumos.listar(), validos);
    for (const lido of lidos) {
      if ('erro' in lido) {
        resultado.precos.push(lido);
        continue;
      }
      const { precos, substituidos } = escolhidos[validos.indexOf(lido)];
      const relatorio = await repos.insumos.aplicarPrecosDeBase(precos);
      // o total do relatório conta todas as entradas do arquivo, também as substituídas
      resultado.precos.push({ arquivo: lido.arquivo, relatorio: { ...relatorio, total: lido.precos.length }, substituidos });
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
  if (r.basicos)
    partes.push(
      `Insumos básicos: ${r.basicos.total} linhas, ${r.basicos.criados} criados (Sem Preço), ${r.basicos.jaRegistrados + r.basicos.unidos.length} já estavam no cadastro.`,
    );
  if (!r.precos.length) partes.push(`Preços de base: nenhum arquivo em ${PASTA_DOS_PRECOS}/.`);
  for (const { arquivo, relatorio: p, erro, substituidos = [] } of r.precos) {
    if (erro || !p) {
      partes.push(`Preços de base (${arquivo}): não foi possível ler. ${erro ?? ''}`);
      continue;
    }
    partes.push(
      `Preços de base (${arquivo}): ${p.total} entradas, ${p.aplicados.length} aplicadas, ${p.iguais} já estavam iguais, ${p.mantidos.length} mantidas com o preço da dona, ` +
        `${p.semInsumo.length} sem insumo, ${p.unidadeDiferente.length} com unidade de outra medida, ${p.invalidos.length} inválidas, ` +
        `${substituidos.length} substituídas por outra entrada do mesmo insumo (mais nova, ou achada pelo nome).`,
    );
    if (substituidos.length) partes.push(`  Substituídas (o insumo ficou com outra entrada):\n${nomes(substituidos)}`);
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
