/**
 * O padrão dos textos das telas (decisão da dona): a Primeira Letra de Cada Palavra em Maiúscula, com as palavras de
 * ligação (de, do, da, os, e, para, com…) em minúscula quando não são a primeira palavra da frase. A regra está em
 * `src/lib/titulo.ts` (`emTitulo`); este script confere os textos ESCRITOS À MÃO no código: lê cada arquivo `.ts` e
 * `.tsx` com o próprio TypeScript e olha só para o que é texto (textos do JSX, textos entre aspas, pedaços de modelo
 * de texto e expressões regulares dos testes), nunca para nomes do código nem para comentários.
 *
 *   node scripts/padrao-dos-textos.mjs              confere e lista o que está fora do padrão (sai com erro se houver)
 *   node scripts/padrao-dos-textos.mjs --corrigir   corrige os arquivos
 *
 * Fica de fora: a linha marcada com o comentário `padrão-dos-textos: manter` (um valor guardado nos dados, por exemplo)
 * e os arquivos de `FORA` (os testes da própria regra, que escrevem o padrão antigo de propósito).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
export const PASTAS = ['src', 'testes', 'server'];
const FORA = new Set(['src/lib/titulo.ts', 'src/lib/titulo.test.ts', 'src/lib/padrao-dos-textos.test.ts']);
const MARCA = 'padrão-dos-textos: manter';

const LIGACAO =
  'a o as os um uma uns umas de do da dos das em no na nos nas por pelo pela pelos pelas para pra com sem sob sobre entre até ao aos à às e ou mas que se como quando num numa'.split(' ');
const comMaiuscula = (p) => p[0].toLocaleUpperCase('pt-BR') + p.slice(1);
/** A palavra de ligação escrita com a inicial maiúscula, sozinha entre espaços (não "E-mail", não "(A Combinar)"). */
const PROCURA = new RegExp(`(?<![^\\s])(${LIGACAO.map(comMaiuscula).join('|')})(?![^\\s])`, 'gu');

/** A mesma pergunta de `comecaFrase` em `src/lib/titulo.ts`: a palavra é a primeira de uma frase? */
function comecaFrase(antes) {
  const aparado = antes.trimEnd();
  if (!/[\p{L}\p{N}]/u.test(aparado)) return true;
  if (/[.:?!…]$/u.test(aparado)) return aparado.length < antes.length;
  return /[(·›|/—–]$/u.test(aparado);
}
const UNIDADES = new Set(['g', 'kg', 'ml', 'L', 'und', 'cm', 'mm', 'x']);
/**
 * O texto antes da palavra está escrito como prosa (só a primeira letra da frase em maiúscula, como as mensagens das
 * regras e os títulos dos testes)? Olha a palavra anterior que não é de ligação nem unidade: se ela começa com
 * minúscula, é prosa, e uma maiúscula ali é um nome (uma situação, um dado), não o padrão antigo das telas.
 */
function emProsa(antes) {
  // a extensão de um arquivo (".xlsx") não é palavra do texto; a palavra composta ("E-mail", "Pop-ups") vale inteira
  const palavras = antes.match(/(?<![.\p{L}-])\p{L}[\p{L}-]*/gu) ?? [];
  for (let i = palavras.length - 1; i >= 0; i--) {
    const p = palavras[i];
    if (LIGACAO.includes(p.toLocaleLowerCase('pt-BR')) || UNIDADES.has(p)) continue;
    return p[0] !== p[0].toLocaleUpperCase('pt-BR');
  }
  return false;
}

/**
 * As palavras de ligação fora do padrão num trecho de texto do código: devolve a posição de cada uma dentro do trecho.
 * `tipo`: 'jsx' (texto do JSX), 'texto' (entre aspas) ou 'pedaco' (a continuação de um modelo de texto, depois de um valor).
 */
function foraDoPadrao(texto, tipo) {
  const achados = [];
  if (!/\p{Ll}/u.test(texto)) return achados; // tudo em maiúsculas: sigla ou nome de categoria da planilha
  for (const m of texto.matchAll(PROCURA)) {
    // as sequências de escape (a quebra de linha de um texto, o "\d" de uma expressão regular) não são letras do texto
    const antes = texto.slice(0, m.index).replace(/\\[a-zA-Z]/g, '  ');
    const depois = texto.slice(m.index + m[0].length);
    // "Rua A", "Opção A": uma letra sozinha no fim de um texto entre aspas é um nome, não o artigo
    if (tipo === 'texto' && depois === '' && m[0].length === 1 && antes.trim() !== '') continue;
    if (antes.trim() === '') {
      // a primeira palavra do trecho: começa a frase, a não ser que o trecho seja a continuação de outra coisa
      // (" De " depois de um valor). Um espaço só: dois ou mais são o recuo de uma linha de relatório, e no JSX o espaço
      // com quebra de linha é só a formatação do código.
      const continua = antes === ' ' || (tipo === 'pedaco' && /^[ ]+$/.test(antes));
      if (!continua) continue;
    } else if (comecaFrase(antes) || emProsa(antes)) continue;
    achados.push({ posicao: m.index, palavra: m[0] });
  }
  return achados;
}

/** Os trechos de texto de um arquivo: `{ inicio, fim, tipo }` (posições no arquivo, sem as aspas). */
function trechosDeTexto(fonte, caminho) {
  const arvore = ts.createSourceFile(caminho, fonte, ts.ScriptTarget.Latest, true, caminho.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const trechos = [];
  const visitar = (no) => {
    const inicio = no.getStart(arvore);
    switch (no.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
        // o caminho de um import não é texto de tela
        if (!(no.parent && (ts.isImportDeclaration(no.parent) || ts.isExportDeclaration(no.parent)))) trechos.push({ inicio: inicio + 1, fim: no.end - 1, tipo: 'texto' });
        break;
      case ts.SyntaxKind.TemplateHead:
        trechos.push({ inicio: inicio + 1, fim: no.end - 2, tipo: 'texto' });
        break;
      case ts.SyntaxKind.TemplateMiddle:
        trechos.push({ inicio: inicio + 1, fim: no.end - 2, tipo: 'pedaco' });
        break;
      case ts.SyntaxKind.TemplateTail:
        trechos.push({ inicio: inicio + 1, fim: no.end - 1, tipo: 'pedaco' });
        break;
      case ts.SyntaxKind.JsxText:
        trechos.push({ inicio: no.pos, fim: no.end, tipo: 'jsx' });
        break;
      case ts.SyntaxKind.RegularExpressionLiteral:
        trechos.push({ inicio: inicio + 1, fim: fonte.lastIndexOf('/', no.end - 1), tipo: 'texto' });
        break;
      default:
    }
    ts.forEachChild(no, visitar);
  };
  visitar(arvore);
  return trechos;
}

/** Confere (e, com `corrigir`, corrige) um arquivo. Devolve os achados e a fonte nova. */
export function conferirArquivo(fonte, caminho, corrigir = false) {
  const linhasMarcadas = new Set();
  const linhas = fonte.split('\n');
  linhas.forEach((l, n) => {
    if (l.includes(MARCA)) {
      linhasMarcadas.add(n);
      linhasMarcadas.add(n + 1); // a marca pode vir na linha de cima
    }
  });
  const linhaDe = (posicao) => fonte.slice(0, posicao).split('\n').length - 1;
  const achados = [];
  for (const { inicio, fim, tipo } of trechosDeTexto(fonte, caminho)) {
    if (fim <= inicio) continue;
    for (const a of foraDoPadrao(fonte.slice(inicio, fim), tipo)) {
      const posicao = inicio + a.posicao;
      const linha = linhaDe(posicao);
      if (linhasMarcadas.has(linha)) continue;
      achados.push({ posicao, palavra: a.palavra, linha: linha + 1, texto: linhas[linha].trim() });
    }
  }
  let nova = fonte;
  if (corrigir) for (const a of [...achados].sort((x, y) => y.posicao - x.posicao)) nova = nova.slice(0, a.posicao) + a.palavra.toLocaleLowerCase('pt-BR') + nova.slice(a.posicao + a.palavra.length);
  return { achados, nova };
}

function arquivosDe(pasta) {
  const saida = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) saida.push(...arquivosDe(caminho));
    else if (/\.tsx?$/.test(nome) && !nome.endsWith('.d.ts')) saida.push(caminho);
  }
  return saida;
}

/** Confere todos os arquivos das pastas do projeto. `corrigir`: grava as correções. */
export function conferirProjeto(corrigir = false, raiz = RAIZ) {
  const resultado = [];
  for (const pasta of PASTAS) {
    for (const caminho of arquivosDe(join(raiz, pasta))) {
      const nome = relative(raiz, caminho).split(sep).join('/');
      if (FORA.has(nome)) continue;
      const fonte = readFileSync(caminho, 'utf8');
      const { achados, nova } = conferirArquivo(fonte, nome, corrigir);
      if (corrigir && nova !== fonte) writeFileSync(caminho, nova);
      for (const a of achados) resultado.push({ arquivo: nome, ...a });
    }
  }
  return resultado;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const corrigir = process.argv.includes('--corrigir');
  const achados = conferirProjeto(corrigir);
  if (!process.argv.includes('--resumo')) for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.palavra}" em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} ${corrigir ? 'palavras de ligação corrigidas' : 'palavras de ligação fora do padrão'} em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (!corrigir && achados.length) process.exit(1);
}
