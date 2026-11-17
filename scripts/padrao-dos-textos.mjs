/**
 * O padrão dos textos das telas (decisão da dona de 16/10/2026, que trocou a "Primeira Letra de Cada Palavra em
 * Maiúscula"): a frase começa com maiúscula e o resto vai em minúscula. Maiúscula no meio da frase, do título, do botão
 * ou do rótulo só em nomes próprios, siglas e marcas (`NOMES_PROPRIOS`; siglas em maiúsculas, como PIX, CEP e FC, e
 * nomes com maiúscula no meio, como WhatsApp, passam sempre). "Clique Aqui Para Salvar" vira "Clique aqui para salvar".
 *
 * Este script lê cada arquivo `.ts` e `.tsx` das telas com o próprio TypeScript e olha só para o que é texto (textos do
 * JSX, textos entre aspas e pedaços de modelo de texto), nunca para nomes do código nem para comentários. Ficam de
 * fora os valores que o código compara ou guarda (os de um tipo, as chaves de objeto, os de `===` e de `case`, as listas
 * `as const`), os textos de uma palavra só, os textos todos em maiúsculas, os atributos de código do JSX (`className`,
 * `to`, `value`…), os testes e os dados da planilha da dona.
 *
 *   node scripts/padrao-dos-textos.mjs              confere as maiúsculas e os traços e lista o que está fora do
 *                                                   padrão (sai com erro se houver)
 *   node scripts/padrao-dos-textos.mjs --corrigir   corrige as maiúsculas (confira a mudança antes de gravar no git)
 *   node scripts/padrao-dos-textos.mjs --acentos    só as palavras comuns escritas sem acento ("nao", "voce")
 *   node scripts/padrao-dos-textos.mjs --tracos     só os traços como pontuação (" — ", " - " entre palavras,
 *                                                   "13:00-15:00"), nas telas e nos modelos de e-mail (supabase/templates)
 *
 * O padrão de escrita (glossário, maiúsculas e pontuação) está em docs/padrao-de-escrita.md.
 *
 * Exceção de verdade (um nome que não está na lista, um valor guardado): o comentário `padrão-dos-textos: manter` na
 * própria linha ou na de cima.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
export const PASTAS = ['src', 'testes', 'server'];
/**
 * Fora da conferência das maiúsculas: a regra e os testes dela, os nomes da planilha da dona e a lista das marcas e
 * nomes próprios que ficam com maiúscula nos textos que entram da planilha.
 */
const FORA = new Set([
  'src/lib/titulo.ts',
  'src/lib/titulo.test.ts',
  'src/lib/padrao-dos-textos.test.ts',
  'src/dominio/insumos-da-planilha.ts',
  'src/dominio/padrao-de-escrita.ts',
]);
const MARCA = 'padrão-dos-textos: manter';

/**
 * Nomes próprios, marcas e lugares que ficam com maiúscula no meio da frase. "Regra" só em "Regra 3" e "São" só em
 * "São Paulo" (fora disso são palavras comuns). Siglas (PIX, CEP, FC, PAX, UF, PDF…) e nomes com maiúscula no meio
 * (WhatsApp, iFood, OpenRouteService) não precisam estar aqui.
 */
export const NOMES_PROPRIOS = new Set(
  // "Festa salva" (a marca, 05/11/2026): só o "Festa" em maiúscula. "Encomendas" (17/11/2026): o nome do sistema e da
  // aba no Regra+ ("Regra+" passa pelo "Regra", ver `maiusculaPermitida`)
  'Google WhatsApp PIX Supabase Vercel OpenRouteService Uber Lalamove iFood Natal Excel Gmail Resend Brasil Chrome Android iPhone Safari Instagram ViaCEP Paulo São Brasília Regra Fiorino Hono Postgres Windows Apple Microsoft Outlook Hotmail Yahoo Facebook Vimeo Festa Encomendas'.split(' '),
);

const minuscula = (s) => s.toLocaleLowerCase('pt-BR');
const maiuscula = (s) => s.toLocaleUpperCase('pt-BR');

/**
 * A palavra começa uma frase? `antes`: o texto anterior no mesmo trecho. No começo do texto, depois de ". ", "? ", "! "
 * e "… ", depois de um separador (" · ", " › ", " | ", " / "), de uma quebra de linha (fora do JSX) e de aspas abertas
 * (o nome de um botão citado). Depois de ":" e de "(" a frase continua. `continuacao`: o trecho vem depois de um valor
 * (`${n} pedidos`, `{n} itens`).
 */
function comecaFrase(antes, continuacao, jsx) {
  if (jsx) antes = antes.replace(/\s*\n\s*/g, ' ');
  const a = antes.replace(/\$\{[^}]*\}/g, 'X');
  const aparado = a.trimEnd();
  if (/^\s*%\s*$/.test(a)) return false;
  if (!/[\p{L}\p{N}]/u.test(aparado)) {
    if (!continuacao) return true;
    if (aparado === '') return false;
    return /[.!?…·›|•"“]$/u.test(aparado) || /\n\s*$/.test(antes);
  }
  if (/\n\s*$/.test(antes)) return true;
  if (/[.!?…]$/u.test(aparado)) return aparado.length < a.length;
  if (/:$/u.test(aparado)) return false;
  return /(\s[·›|•/]|["“])$/u.test(aparado);
}

/** A palavra (com a inicial maiúscula) pode ficar assim no meio da frase? Sigla, nome com maiúscula no meio ou nome próprio. */
function maiusculaPermitida(palavra, depois) {
  if (palavra === 'L' || (palavra.length > 1 && palavra === maiuscula(palavra))) return true; // sigla, ou o L de litro
  if (/\p{Lu}/u.test(palavra.slice(1).replace(/-\p{Lu}/gu, ''))) return true;
  const primeira = palavra.split('-')[0];
  if (!NOMES_PROPRIOS.has(primeira)) return false;
  if (primeira === 'São') return /^ Paulo/.test(depois);
  // "Regra 3" e "Regra+" (o sistema do Regra 3, 17/11/2026)
  if (primeira === 'Regra') return /^( 3|\+)/.test(depois);
  return true;
}

/**
 * O texto no padrão de frase: as palavras com inicial maiúscula fora do começo da frase vão para minúscula, menos as de
 * `maiusculaPermitida` e a letra de um nome ("Rua A", "Opção B"). "E-Mail" no começo vira "E-mail".
 */
export function emFrase(texto, continuacao = false, jsx = false) {
  return texto.replace(/(?<![\p{L}\p{N}\p{M}_.@'’\\])\p{L}[\p{L}\p{M}]*(?:-\p{L}[\p{L}\p{M}]*)*(?![\p{L}\p{N}_@'’$])/gu, (palavra, posicao, todo) => {
    if (!/^\p{Lu}/u.test(palavra)) return palavra;
    const antes = todo.slice(0, posicao);
    if (maiusculaPermitida(palavra, todo.slice(posicao + palavra.length))) return palavra;
    const partes = palavra.split('-');
    if (comecaFrase(antes, continuacao, jsx)) return partes.length > 1 ? [partes[0], ...partes.slice(1).map(minuscula)].join('-') : palavra;
    if (palavra.length === 1 && /(Rua|Opção|Plano|Tipo|Grupo|Bloco|Lote|Letra|Casa|Apto|Classe)\s$/u.test(antes)) return palavra;
    return partes.map((x) => (x.length > 1 && x === maiuscula(x) ? x : minuscula(x))).join('-');
  });
}

const arvoreDe = (caminho, fonte) => ts.createSourceFile(caminho, fonte, ts.ScriptTarget.Latest, true, caminho.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const ehLiteral = (no) => ts.isStringLiteral(no) || ts.isNoSubstitutionTemplateLiteral(no);
const IGUALDADE = [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken];

/** O texto é um valor do código (um tipo, uma chave, uma comparação, um `case`, um item de lista `as const`)? */
function ehValorDoCodigo(no) {
  const pai = no.parent;
  if (!pai) return true;
  return (
    ts.isImportDeclaration(pai) ||
    ts.isExportDeclaration(pai) ||
    ts.isExternalModuleReference(pai) ||
    ts.isLiteralTypeNode(pai) ||
    (ts.isPropertyAssignment(pai) && pai.name === no) ||
    ts.isComputedPropertyName(pai) ||
    (ts.isElementAccessExpression(pai) && pai.argumentExpression === no) ||
    ts.isCaseClause(pai) ||
    (ts.isBinaryExpression(pai) && IGUALDADE.includes(pai.operatorToken.kind)) ||
    (ts.isArrayLiteralExpression(pai) && !!pai.parent && ts.isAsExpression(pai.parent) && pai.parent.type.getText() === 'const')
  );
}

/** Os atributos do JSX que são código, não texto de tela. */
const ATRIBUTO_DE_CODIGO = /^(className|to|href|id|name|type|key|role|autoComplete|inputMode|htmlFor|src|value|defaultValue|pattern|accept|target|rel|method|action|lang|data-.*|variant|tamanho|tom|tipo|icone|cor|testid|form|path|element|scope|situacao|modo|valor|lado)$/;
/** Os métodos cujo texto é uma chave ou um caminho, não tela. */
const METODOS_DE_CODIGO = new Set(['includes', 'has', 'get', 'startsWith', 'endsWith', 'indexOf', 'split', 'getItem', 'setItem', 'removeItem', 'querySelector', 'from', 'eq', 'select', 'rpc', 'order', 'channel', 'join']);

function foraDaTela(no) {
  if (ehValorDoCodigo(no)) return true;
  const pai = no.parent;
  if (ts.isJsxAttribute(pai)) return ATRIBUTO_DE_CODIGO.test(pai.name.getText());
  if (ts.isCallExpression(pai) && ts.isPropertyAccessExpression(pai.expression)) return METODOS_DE_CODIGO.has(pai.expression.name.text);
  return false;
}

/** Os valores do código de todos os arquivos (um texto igual a um deles, em qualquer lugar, também é valor). */
function valoresDoCodigo(raiz) {
  const valores = new Set();
  for (const pasta of PASTAS) {
    for (const caminho of arquivosDe(join(raiz, pasta))) {
      const nome = relative(raiz, caminho).split(sep).join('/');
      if (FORA_DA_TELA(nome)) continue;
      const visitar = (no) => {
        if (ehLiteral(no) && no.parent && !ts.isImportDeclaration(no.parent) && ehValorDoCodigo(no)) valores.add(no.text);
        ts.forEachChild(no, visitar);
      };
      visitar(arvoreDe(caminho, readFileSync(caminho, 'utf8')));
    }
  }
  return valores;
}

/**
 * As maiúsculas fora do padrão num arquivo: `{ posicao, fim, velho, novo, linha, texto }` para cada trecho de texto da
 * tela que muda pelo padrão de frase. `valores`: os valores do código (ver `valoresDoCodigo`).
 */
export function maiusculasForaDoPadrao(fonte, caminho, valores = new Set()) {
  const arvore = arvoreDe(caminho, fonte);
  const linhas = fonte.split('\n');
  const marcadas = linhasComMarca(linhas);
  const achados = [];
  const conferir = (inicio, fim, continuacao, tipo) => {
    if (fim <= inicio) return;
    const velho = fonte.slice(inicio, fim);
    if (tipo !== 'jsx' && !continuacao && (valores.has(velho) || !/\s/.test(velho))) return;
    if (!/\p{Ll}/u.test(velho)) return;
    const novo = emFrase(velho, continuacao, tipo === 'jsx');
    if (novo === velho) return;
    const linha = fonte.slice(0, inicio + velho.search(/\S/)).split('\n').length - 1;
    if (marcadas.has(linha)) return;
    achados.push({ posicao: inicio, fim, velho, novo, linha: linha + 1, texto: linhas[linha].trim() });
  };
  const visitar = (no) => {
    if (no.kind === ts.SyntaxKind.JsxText) {
      // depois de um valor na mesma linha (`{n} itens`) ou de um elemento que não fecha a frase, o texto continua
      const irmaos = no.parent.children ?? [];
      const anterior = irmaos[irmaos.indexOf(no) - 1];
      const texto = fonte.slice(no.pos, no.end);
      const continua =
        !!anterior &&
        !/^\s*\n/.test(texto) &&
        (ts.isJsxExpression(anterior) || (ts.isJsxElement(anterior) && !/[.!?]\s*$/.test(anterior.getText(arvore).replace(/<[^>]*>/g, ''))));
      conferir(no.pos, no.end, continua, 'jsx');
    } else if (ehLiteral(no)) {
      if (!foraDaTela(no)) conferir(no.getStart(arvore) + 1, no.end - 1, false, 'texto');
    } else if (ts.isTemplateExpression(no)) {
      if (!foraDaTela(no)) {
        conferir(no.head.getStart(arvore) + 1, no.head.end - 2, false, 'texto');
        for (const s of no.templateSpans) conferir(s.literal.getStart(arvore) + 1, ts.isTemplateTail(s.literal) ? s.literal.end - 1 : s.literal.end - 2, true, 'pedaco');
      }
    }
    ts.forEachChild(no, visitar);
  };
  visitar(arvore);
  return achados;
}

/** Confere (e, com `corrigir`, corrige) as maiúsculas de todos os arquivos de tela do projeto. */
export function conferirProjeto(corrigir = false, raiz = RAIZ) {
  const valores = valoresDoCodigo(raiz);
  const resultado = [];
  for (const pasta of PASTAS) {
    for (const caminho of arquivosDe(join(raiz, pasta))) {
      const nome = relative(raiz, caminho).split(sep).join('/');
      if (FORA_DA_TELA(nome)) continue;
      const fonte = readFileSync(caminho, 'utf8');
      const achados = maiusculasForaDoPadrao(fonte, nome, valores);
      if (corrigir && achados.length) {
        let nova = fonte;
        for (const a of [...achados].sort((x, y) => y.posicao - x.posicao)) nova = nova.slice(0, a.posicao) + a.novo + nova.slice(a.fim);
        writeFileSync(caminho, nova);
      }
      for (const a of achados) resultado.push({ arquivo: nome, ...a });
    }
  }
  return resultado;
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


function arquivosDe(pasta) {
  const saida = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) saida.push(...arquivosDe(caminho));
    else if (/\.tsx?$/.test(nome) && !nome.endsWith('.d.ts')) saida.push(caminho);
  }
  return saida;
}

/**
 * Palavras comuns que aparecem sem acento por descuido, com a forma certa. Só entram palavras que, sem acento, não são
 * outra palavra do português ("e"/"é", "esta"/"está", "pais"/"país" ficam de fora: dependem da frase).
 */
export const SEM_ACENTO = Object.fromEntries(
  `não nao|você voce|vocês voces|são sao|já ja|até ate|também tambem|além alem|porém porem|então entao|após apos|próximo proximo|próxima proxima|próximos proximos|próximas proximas|último ultimo|última ultima|últimos ultimos|últimas ultimas|página pagina|páginas paginas|código codigo|códigos codigos|único unico|única unica|possível possivel|possíveis possiveis|impossível impossivel|disponível disponivel|disponíveis disponiveis|indisponível indisponivel|mínimo minimo|mínima minima|máximo maximo|máxima maxima|horário horario|horários horarios|usuário usuario|usuários usuarios|relatório relatorio|relatórios relatorios|veículo veiculo|veículos veiculos|vídeo video|vídeos videos|preço preco|preços precos|saída saida|saídas saidas|conteúdo conteudo|referência referencia|sábado sabado|terça terca|três tres|rápido rapido|fácil facil|difícil dificil|automático automatico|automática automatica|período periodo|cartão cartao|cartões cartoes|sessão sessao|padrão padrao|botão botao|botões botoes|área area|áreas areas|histórico historico|porção porcao|porções porcoes|edição edicao|exclusão exclusao|confirmação confirmacao|alteração alteracao|alterações alteracoes|mudança mudanca|mudanças mudancas|configuração configuracao|configurações configuracoes|preparação preparacao|produção producao|informação informacao|informações informacoes|situação situacao|situações situacoes|atenção atencao|opção opcao|opções opcoes|descrição descricao|observação observacao|observações observacoes|atribuição atribuicao|notificação notificacao|notificações notificacoes|endereço endereco|endereços enderecos|água agua|açúcar acucar|administração administracao|condição condicao|condições condicoes|função funcao|impressão impressao|permissão permissao|permissões permissoes|seção secao|ação acao|ações acoes|movimentação movimentacao|movimentações movimentacoes|obrigatório obrigatorio|obrigatória obrigatoria|necessário necessario|necessária necessaria|olá ola|alguém alguem|ninguém ninguem|concluído concluido|concluída concluida|excluído excluido|excluída excluida|mês mes|útil util`
    .split('|')
    .map((par) => par.split(' '))
    .filter(([certo, errado]) => certo !== errado)
    .map(([certo, errado]) => [errado, certo]),
);
const PROCURA_SEM_ACENTO = new RegExp(`(?<![\\p{L}\\p{N}/:_.\\-])(${Object.keys(SEM_ACENTO).join('|')})(?![\\p{L}\\p{N}/_\\-])`, 'giu');
/**
 * Fora da conferência da acentuação: os dados da planilha da dona (nomes como ela escreveu) e os testes (que usam chaves
 * normalizadas, sem acento de propósito, como "acucar refinado").
 */
const FORA_DOS_ACENTOS = (nome) => nome.startsWith('src/dados/semente/') || nome.startsWith('testes/') || /.test.tsx?$/.test(nome);

/** A palavra certa com as mesmas maiúsculas da escrita ("Nao" → "Não", "NAO" → "NÃO"). */
function comAsMesmasMaiusculas(escrita, certo) {
  if (escrita === escrita.toLocaleUpperCase('pt-BR')) return certo.toLocaleUpperCase('pt-BR');
  if (escrita[0] === escrita[0].toLocaleUpperCase('pt-BR')) return certo[0].toLocaleUpperCase('pt-BR') + certo.slice(1);
  return certo;
}

/**
 * As palavras comuns escritas sem acento nos textos de um arquivo (aspas, modelos de texto e JSX; nunca nomes do código
 * nem comentários). Um texto todo em minúsculas de uma palavra só é uma chave ("configuracao"), e com hífens ou dois-pontos
 * é a lista de classes do visual ("cartao grid gap-3"): nenhum dos dois é texto de tela.
 */
export function palavrasSemAcento(fonte, caminho) {
  const linhas = fonte.split('\n');
  const marcadas = new Set();
  linhas.forEach((l, n) => {
    if (l.includes(MARCA)) marcadas.add(n).add(n + 1);
  });
  const achados = [];
  for (const { inicio, fim } of trechosDeTexto(fonte, caminho)) {
    if (fim <= inicio) continue;
    const texto = fonte.slice(inicio, fim);
    // chave ("configuracao") ou lista de classes do visual ("cartao grid gap-3"): não é texto de tela
    if (texto === texto.toLowerCase() && (!/\s/.test(texto.trim()) || /[-:[\]/]/.test(texto))) continue;
    for (const m of texto.matchAll(PROCURA_SEM_ACENTO)) {
      const posicao = inicio + m.index;
      const linha = fonte.slice(0, posicao).split('\n').length - 1;
      if (marcadas.has(linha)) continue;
      const certo = comAsMesmasMaiusculas(m[0], SEM_ACENTO[m[0].toLocaleLowerCase('pt-BR')]);
      achados.push({ palavra: m[0], certo, linha: linha + 1, texto: linhas[linha].trim() });
    }
  }
  return achados;
}

/** Confere a acentuação de todos os arquivos das pastas do projeto. */
export function conferirAcentosDoProjeto(raiz = RAIZ) {
  const resultado = [];
  for (const pasta of PASTAS) {
    for (const caminho of arquivosDe(join(raiz, pasta))) {
      const nome = relative(raiz, caminho).split(sep).join('/');
      if (FORA_DOS_ACENTOS(nome)) continue;
      for (const a of palavrasSemAcento(readFileSync(caminho, 'utf8'), nome)) resultado.push({ arquivo: nome, ...a });
    }
  }
  return resultado;
}


/** Os testes e os dados da planilha da dona não são texto de tela: ficam fora das conferências dos traços e das maiúsculas (e os arquivos de `FORA`). */
const FORA_DA_TELA = (nome) => nome.startsWith('src/dados/semente/') || nome.startsWith('testes/') || /\.test\.tsx?$/.test(nome) || FORA.has(nome);

/** As linhas marcadas com `padrão-dos-textos: manter` (a marca vale para a própria linha e a de baixo). */
function linhasComMarca(linhas) {
  const marcadas = new Set();
  linhas.forEach((l, n) => {
    if (l.includes(MARCA)) marcadas.add(n).add(n + 1);
  });
  return marcadas;
}

/**
 * Os traços usados como pontuação nos textos (aspas, modelos de texto e JSX; nunca comentários nem expressões regulares):
 * o travessão e a meia-risca entre palavras (" — ", " – "), o hífen solto entre palavras (" - "), o "—" sozinho (valor
 * vazio) e os intervalos com traço ("13:00-15:00", "13h – 15h"). O padrão é escrever com palavras: "Sem Valor",
 * "13:00 a 15:00". O hífen dentro da palavra ("E-mail"), as classes do visual, as chaves e os telefones ficam em paz.
 */
export function tracosComoPontuacao(fonte, caminho) {
  const linhas = fonte.split('\n');
  const marcadas = linhasComMarca(linhas);
  const achados = [];
  for (const { inicio, fim, tipo } of trechosDeTexto(fonte, caminho)) {
    if (fim <= inicio) continue;
    const no = fonte.slice(inicio - 1, inicio);
    if (no === '/') continue; // expressão regular
    const texto = fonte.slice(inicio, fim);
    // lista de classes do visual ("grid gap-3 max-sm:-mx-4", "calc(100% - 2rem)"): não é texto de tela
    if (texto === texto.toLowerCase() && /[-:[\]/(]/.test(texto) && !/[—–]/.test(texto)) continue;
    const procuras = [
      /^\s*[—–-]\s*$/u, // o traço sozinho: valor vazio
      /\s[—–]\s|[\p{L}\p{N})][—–]\s|\s[—–][\p{L}\p{N}(]/u, // travessão ou meia-risca entre palavras
      /[\p{L}\p{N})]\s+-\s+[\p{L}\p{N}(]/u, // hífen solto entre palavras
      /\d\s*[—–]\s*\d/u, // intervalo com travessão ou meia-risca
      /\d{1,2}(?::\d{2}|h)\s*-\s*\d{1,2}(?::\d{2}|h)/u, // intervalo de horas com hífen
    ];
    if (tipo === 'jsx' && !texto.trim()) continue;
    const m = procuras.map((p) => texto.match(p)).find(Boolean);
    if (!m) continue;
    const linha = fonte.slice(0, inicio + m.index).split('\n').length - 1;
    if (marcadas.has(linha)) continue;
    achados.push({ trecho: m[0].trim() || m[0], linha: linha + 1, texto: linhas[linha].trim() });
  }
  return achados;
}


/** Roda uma conferência em todos os arquivos de tela do projeto. */
function conferirTelasDoProjeto(conferencia, raiz = RAIZ) {
  const resultado = [];
  for (const pasta of PASTAS) {
    for (const caminho of arquivosDe(join(raiz, pasta))) {
      const nome = relative(raiz, caminho).split(sep).join('/');
      if (FORA_DA_TELA(nome)) continue;
      for (const a of conferencia(readFileSync(caminho, 'utf8'), nome)) resultado.push({ arquivo: nome, ...a });
    }
  }
  return resultado;
}
/** Os modelos de e-mail do Supabase: o texto entre as marcas do HTML também não usa traço como pontuação. */
const PASTA_DOS_MODELOS_DE_EMAIL = 'supabase/templates';

/**
 * Os traços como pontuação no texto de um HTML (o que fica entre as marcas; nunca atributos, estilos nem comentários).
 * A marca `padrão-dos-textos: manter` vale como nos arquivos de tela.
 */
export function tracosNoHtml(fonte) {
  const semCodigo = fonte.replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, (m) => m.replace(/[^\n]/g, ' '));
  const linhas = fonte.split('\n');
  const marcadas = linhasComMarca(linhas);
  const achados = [];
  for (const m of semCodigo.matchAll(/>([^<]+)</g)) {
    const texto = m[1].replace(/\{\{[^}]*\}\}/g, 'X');
    const t = texto.match(/\s[—–]\s|[\p{L}\p{N})][—–]|[—–][\p{L}\p{N}(]|[\p{L}\p{N})]\s+-\s+[\p{L}\p{N}(]|^\s*[—–-]\s*$/u);
    if (!t) continue;
    const linha = fonte.slice(0, m.index + 1 + t.index).split('\n').length - 1;
    if (marcadas.has(linha)) continue;
    achados.push({ trecho: t[0].trim() || t[0], linha: linha + 1, texto: linhas[linha].trim() });
  }
  return achados;
}

/** Os traços como pontuação nas telas e nos modelos de e-mail. */
export function conferirTracosDoProjeto(raiz = RAIZ) {
  const resultado = conferirTelasDoProjeto(tracosComoPontuacao, raiz);
  let modelos = [];
  try {
    modelos = readdirSync(join(raiz, PASTA_DOS_MODELOS_DE_EMAIL)).filter((n) => n.endsWith('.html'));
  } catch {
    // sem a pasta dos modelos, só as telas
  }
  for (const nome of modelos) {
    const arquivo = `${PASTA_DOS_MODELOS_DE_EMAIL}/${nome}`;
    for (const a of tracosNoHtml(readFileSync(join(raiz, arquivo), 'utf8'))) resultado.push({ arquivo, ...a });
  }
  return resultado;
}

/** Lista os traços como pontuação e devolve quantos achou. */
function listarTracos() {
  const achados = conferirTracosDoProjeto();
  for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.trecho}" em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} traços como pontuação em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  return achados.length;
}

const ESTE_SCRIPT = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (ESTE_SCRIPT && process.argv.includes('--tracos')) {
  if (listarTracos()) process.exit(1);
} else if (ESTE_SCRIPT && process.argv.includes('--acentos')) {
  const achados = conferirAcentosDoProjeto();
  for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.palavra}" (o certo é "${a.certo}") em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} palavras sem acento em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (achados.length) process.exit(1);
} else if (ESTE_SCRIPT) {
  const corrigir = process.argv.includes('--corrigir');
  const achados = conferirProjeto(corrigir);
  const curto = (t) => t.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!process.argv.includes('--resumo')) for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${curto(a.velho)}" → "${curto(a.novo)}"`);
  console.log(`${achados.length} ${corrigir ? 'textos corrigidos' : 'textos com maiúscula fora do padrão'} em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  // os traços como pontuação entram sempre na conferência (só listados: o --corrigir não mexe neles)
  const tracos = listarTracos();
  if (!corrigir && (achados.length || tracos)) process.exit(1);
}
