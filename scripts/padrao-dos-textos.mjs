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
 * Também confere a acentuação (`--acentos`): as palavras comuns escritas sem acento ("nao", "voce", "configuracoes") não
 * podem aparecer em texto nenhum (`palavrasSemAcento`).
 *
 * E, nos textos de tela (fora os testes e os dados da planilha):
 *   --tracos       os traços como pontuação (" — ", " - " entre palavras, o "—" de valor vazio, "13:00-15:00")
 *   --maiusculas   as palavras em minúscula nos textos fixos das telas ("Criar conta" em vez de "Criar Conta")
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
const FORA = new Set([
  'src/lib/titulo.ts',
  'src/lib/titulo.test.ts',
  'src/lib/padrao-dos-textos.test.ts',
  // já escritos em frase (só a primeira letra em maiúscula), o padrão novo da dona (16/10/2026)
  'src/adm/configuracoes.tsx',
  'src/adm/secao-de-configuracao.tsx',
  'src/adm/configuracoes.test.tsx',
  'src/cliente/linha-do-produto.tsx',
  'src/cliente/detalhe-do-produto.tsx',
  'src/adm/cadastro-do-produto.tsx',
  'src/cliente/loja-vitrine.test.tsx',
  'src/adm/produtos-cadastro.test.tsx',
]);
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

/** Os testes e os dados da planilha da dona não são texto de tela: ficam fora das conferências dos traços e das maiúsculas. */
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

/**
 * Os atributos do JSX e as propriedades de objeto que levam texto de tela: os do HTML (`title`, `placeholder`, `alt`,
 * `aria-label`) e os dos componentes do sistema (`rotulo`, `titulo`, `texto`, `descricao`, `erro`…). Os outros
 * (`className`, `to`, `autoComplete`, `scope`, `situacao`…) são código ou valor guardado.
 */
const TEXTO_DE_TELA = /^(title|placeholder|alt|aria-label|aria-valuetext|aria-description)$|^(rotulo|titulo|texto|descricao|subtitulo|dica|legenda|mensagem|acao|vazio|aviso|pergunta|explicacao|erro|confirmar)/i;
/** Palavras que ficam em minúscula no texto: unidades e abreviações. */
const MINUSCULAS_PERMITIDAS = new Set(['g', 'kg', 'ml', 'L', 'l', 'und', 'un', 'cm', 'mm', 'mg', 'x', 'h', 'min', 'ex', 'etc']);

/**
 * O trecho de texto (`no`) aparece na tela? Sobe pelos parênteses, pelos dois lados de um `?:`, pelo `&&`/`||`/`??` e
 * pelos modelos de texto até achar onde o valor é usado: dentro do JSX (filho ou atributo que não é de código), na
 * chamada de um `setAlgo(...)` (o erro de um campo), numa atribuição, numa constante, num `return`, como valor de uma
 * propriedade de texto (`titulo: '…'`) ou item de uma lista. Comparações (`=== 'Em transporte'`), chaves de objeto, tipos, `case` e argumentos das
 * outras funções (inclusive `emTitulo`, que já corrige o texto) não são tela.
 */
function naTela(no, arvore) {
  let atual = no;
  if (ts.isTemplateHead(no) || ts.isTemplateMiddle(no) || ts.isTemplateTail(no)) {
    while (atual && !ts.isTemplateExpression(atual)) atual = atual.parent;
    if (!atual) return false;
  }
  for (;;) {
    const pai = atual.parent;
    if (!pai) return false;
    if (ts.isParenthesizedExpression(pai) || ts.isAsExpression(pai) || ts.isTemplateSpan(pai) || ts.isTemplateExpression(pai)) {
      atual = pai;
      continue;
    }
    if (ts.isConditionalExpression(pai) && pai.condition !== atual) {
      atual = pai;
      continue;
    }
    if (ts.isBinaryExpression(pai) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(pai.operatorToken.kind)) {
      atual = pai;
      continue;
    }
    if (ts.isJsxAttribute(pai)) return TEXTO_DE_TELA.test(pai.name.getText(arvore));
    if (ts.isJsxExpression(pai)) return pai.parent && ts.isJsxAttribute(pai.parent) ? TEXTO_DE_TELA.test(pai.parent.name.getText(arvore)) : true;
    if (ts.isCallExpression(pai)) return pai.arguments.includes(atual) && /^set[A-Z]/.test(pai.expression.getText(arvore));
    if (ts.isBinaryExpression(pai)) return pai.operatorToken.kind === ts.SyntaxKind.EqualsToken && pai.right === atual;
    if (ts.isVariableDeclaration(pai) || ts.isReturnStatement(pai) || ts.isArrowFunction(pai)) return true;
    if (ts.isPropertyAssignment(pai)) return pai.initializer === atual && TEXTO_DE_TELA.test(pai.name.getText(arvore));
    if (ts.isArrayLiteralExpression(pai)) return !(pai.parent && ts.isPropertyAccessExpression(pai.parent));
    return false;
  }
}

/** As palavras que começam com minúscula num texto de tela, fora as de ligação, as unidades, os códigos e o que vem entre aspas. */
function minusculasDoTexto(texto) {
  const limpo = texto
    .replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, (t) => ' '.repeat(t.length))
    .replace(/\S+:\/\/\S*/g, (t) => ' '.repeat(t.length));
  const achados = [];
  for (const m of limpo.matchAll(/(?<![\p{L}\p{N}_@/.\-'’#&])\p{Ll}[\p{L}\p{M}]*(?![\p{L}\p{N}_@\-'’/]|\.\p{L})/gu)) {
    const p = m[0];
    if (LIGACAO.includes(p) || MINUSCULAS_PERMITIDAS.has(p)) continue;
    achados.push({ posicao: m.index, palavra: p });
  }
  return achados;
}

/**
 * As palavras em minúscula nos textos fixos das telas (só arquivos `.tsx`): pelo padrão, toda palavra que não é de
 * ligação começa com maiúscula ("Criar Conta"). Olha o texto do JSX, os atributos que aparecem (rótulo, título, dica,
 * `aria-label`…) e os textos que chegam à tela (ver `naTela`); um texto entre aspas simples fora do JSX só conta se
 * começa com maiúscula (os que começam com minúscula são chaves e classes). As mensagens das regras (`.ts`) são frases
 * e passam por `emTitulo` na tela, e os valores guardados ("A preparar") são comparados no código: ficam de fora.
 */
export function palavrasEmMinuscula(fonte, caminho) {
  if (!caminho.endsWith('.tsx')) return [];
  const arvore = ts.createSourceFile(caminho, fonte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const linhas = fonte.split('\n');
  const marcadas = linhasComMarca(linhas);
  const achados = [];
  const conferir = (inicio, texto) => {
    for (const a of minusculasDoTexto(texto)) {
      const linha = fonte.slice(0, inicio + a.posicao).split('\n').length - 1;
      if (marcadas.has(linha)) continue;
      achados.push({ palavra: a.palavra, linha: linha + 1, texto: linhas[linha].trim() });
    }
  };
  const visitar = (no) => {
    if (no.kind === ts.SyntaxKind.JsxText) conferir(no.pos, fonte.slice(no.pos, no.end));
    else if (ts.isStringLiteral(no) || ts.isNoSubstitutionTemplateLiteral(no) || ts.isTemplateHead(no) || ts.isTemplateMiddle(no) || ts.isTemplateTail(no)) {
      const noAtributo = no.parent && ts.isJsxAttribute(no.parent);
      const inicioDoTexto = ts.isTemplateHead(no) || ts.isNoSubstitutionTemplateLiteral(no) || ts.isStringLiteral(no);
      const texto = no.text;
      const pareceTela = noAtributo || !inicioDoTexto || /^\s*\p{Lu}/u.test(texto);
      if (pareceTela && /\p{L}/u.test(texto) && naTela(no, arvore)) conferir(no.getStart(arvore) + 1, texto);
    }
    ts.forEachChild(no, visitar);
  };
  visitar(arvore);
  return achados;
}

/** Roda uma conferência (`traços` ou `maiúsculas`) em todos os arquivos de tela do projeto. */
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
export const conferirTracosDoProjeto = (raiz) => conferirTelasDoProjeto(tracosComoPontuacao, raiz);
export const conferirMaiusculasDoProjeto = (raiz) => conferirTelasDoProjeto(palavrasEmMinuscula, raiz);

const ESTE_SCRIPT = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (ESTE_SCRIPT && process.argv.includes('--tracos')) {
  const achados = conferirTracosDoProjeto();
  for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.trecho}" em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} traços como pontuação em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (achados.length) process.exit(1);
} else if (ESTE_SCRIPT && process.argv.includes('--maiusculas')) {
  const achados = conferirMaiusculasDoProjeto();
  for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.palavra}" em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} palavras em minúscula fora do padrão em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (achados.length) process.exit(1);
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv.includes('--acentos')) {
  const achados = conferirAcentosDoProjeto();
  for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.palavra}" (o certo é "${a.certo}") em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} palavras sem acento em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (achados.length) process.exit(1);
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const corrigir = process.argv.includes('--corrigir');
  const achados = conferirProjeto(corrigir);
  if (!process.argv.includes('--resumo')) for (const a of achados) console.log(`${a.arquivo}:${a.linha}: "${a.palavra}" em: ${a.texto.slice(0, 160)}`);
  console.log(`${achados.length} ${corrigir ? 'palavras de ligação corrigidas' : 'palavras de ligação fora do padrão'} em ${new Set(achados.map((a) => a.arquivo)).size} arquivos.`);
  if (!corrigir && achados.length) process.exit(1);
}
