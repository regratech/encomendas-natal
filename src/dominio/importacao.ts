import { ErroDeAcesso } from './erros';
import { atualizarInsumo, chaveDoInsumo, dadosComUnidade, insumoPeloNome, lerUnidade, novoInsumo, precoPorUnidade, temFC, validarInsumo, type DadosDoInsumo, type Insumo } from './insumos';

/** Uma célula da planilha: texto (CSV) ou o valor já lido de um .xlsx. */
export type Celula = string | number | boolean | null | undefined;

/**
 * Os campos do insumo que a importação preenche, na ordem da tabela da dona. O preço é o "Preço De Compra Por Unidade"
 * (embalagem de 1 unidade). O saldo em estoque nunca vem da importação: só de movimentação.
 */
export const CAMPOS_DA_IMPORTACAO = ['codigo', 'nome', 'categoria', 'unidade', 'precoPorEmbalagem', 'fc'] as const;
export type CampoDaImportacao = (typeof CAMPOS_DA_IMPORTACAO)[number];
export const CAMPOS_OBRIGATORIOS: readonly CampoDaImportacao[] = ['nome', 'unidade'];
const NUMERICOS: readonly CampoDaImportacao[] = ['precoPorEmbalagem', 'fc'];

/** Os nomes das colunas, como na tabela da dona. */
export const ROTULOS_DA_IMPORTACAO: Record<CampoDaImportacao, string> = {
  codigo: 'Código',
  nome: 'Descrição',
  categoria: 'Categoria',
  unidade: 'Unidade',
  precoPorEmbalagem: 'Preço De Compra',
  fc: 'FC',
};

/**
 * Como ler a planilha (o formato não é presumido: a dona diz qual coluna é o quê). `colunas`: campo → índice da coluna
 * (0 = primeira). `fixos`: valor igual para todas as linhas de um campo que a planilha não traz (ex.: unidade "kg",
 * quantidade na embalagem "1"). `primeiraLinha`: índice da primeira linha de dados (1 quando a linha 0 é o cabeçalho).
 */
export interface MapeamentoDeColunas {
  colunas: Partial<Record<CampoDaImportacao, number>>;
  fixos?: Partial<Record<CampoDaImportacao, Celula>>;
  primeiraLinha?: number;
}

/**
 * Número de planilha: aceita "R$ 1.234,56", "12,5", "12.5", "1,234.56" e o número já lido. Com vírgula e ponto, o
 * último é o decimal; só pontos em grupos de três ("1.234") são milhar. `null` quando não é número.
 */
export function lerNumeroDaPlanilha(celula: Celula): number | null {
  if (typeof celula === 'number') return Number.isFinite(celula) ? celula : null;
  if (typeof celula !== 'string') return null;
  let t = celula.replace(/r\$/i, '').replace(/[\s ]/g, '');
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const virgula = t.lastIndexOf(',');
  const ponto = t.lastIndexOf('.');
  if (virgula >= 0 && ponto >= 0) t = virgula > ponto ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', '');
  else if (virgula >= 0) t = t.indexOf(',') === virgula ? t.replace(',', '.') : t.replaceAll(',', '');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replaceAll('.', '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const vazia = (c: Celula) => c === null || c === undefined || (typeof c === 'string' && c.trim() === '');
const comoTexto = (c: Celula) => (vazia(c) ? '' : String(c).replace(/\s+/g, ' ').trim());

export type AcaoDaImportacao = 'criar' | 'atualizar' | 'rejeitar';

export interface LinhaDaPrevia {
  /** Número da linha na planilha, contando da 1 (como a dona vê no arquivo). */
  linha: number;
  acao: AcaoDaImportacao;
  /** Por que a linha foi rejeitada (vazio nas outras). */
  erros: string[];
  /** O nome lido, mesmo nas rejeitadas (quando há). */
  nome: string;
  /** O insumo como ficará (criar/atualizar). */
  dados?: DadosDoInsumo;
  /** `atualizar`: o insumo do cadastro com o mesmo nome e os campos que mudam. */
  existente?: { id: string; nome: string };
  mudancas?: CampoDaImportacao[];
}

export interface PreviaDaImportacao {
  linhas: LinhaDaPrevia[];
  criar: number;
  atualizar: number;
  rejeitar: number;
}

/**
 * A prévia da importação: nada é gravado. Cada linha com dados vira `criar` (insumo novo), `atualizar` (já existe um
 * com esse nome no cadastro; só atualiza se a dona marcar a linha) ou `rejeitar` (com os erros da linha: obrigatório
 * faltando, unidade desconhecida, número inválido, nome repetido no arquivo). Linhas totalmente vazias são puladas.
 */
export function previaDaImportacao(linhas: readonly (readonly Celula[])[], mapeamento: MapeamentoDeColunas, existentes: readonly Insumo[]): PreviaDaImportacao {
  const valor = (linha: readonly Celula[], campo: CampoDaImportacao): Celula => {
    const coluna = mapeamento.colunas[campo];
    const lida = coluna === undefined ? undefined : linha[coluna];
    return vazia(lida) ? mapeamento.fixos?.[campo] : lida;
  };
  const vistas = new Map<string, number>(); // nome normalizado → linha em que apareceu primeiro
  const previa: LinhaDaPrevia[] = [];

  linhas.forEach((celulas, indice) => {
    if (indice < (mapeamento.primeiraLinha ?? 0)) return;
    const mapeadas = Object.values(mapeamento.colunas).filter((c): c is number => c !== undefined);
    if (mapeadas.every((c) => vazia(celulas[c]))) return; // linha em branco
    const linha = indice + 1;
    const erros: string[] = [];
    const nome = comoTexto(valor(celulas, 'nome'));
    const existente = nome ? insumoPeloNome(existentes, nome) : undefined;

    // o que a linha traz; campo vazio numa atualização mantém o que está no cadastro
    const lidos: Partial<DadosDoInsumo> = {};
    for (const campo of CAMPOS_DA_IMPORTACAO) {
      const celula = valor(celulas, campo);
      if (vazia(celula)) continue;
      if (campo === 'unidade') {
        const unidade = lerUnidade(comoTexto(celula));
        if (unidade) lidos.unidade = unidade;
        else erros.push(`Unidade desconhecida: "${comoTexto(celula)}" (use g, kg, ml, L ou und).`);
      } else if (NUMERICOS.includes(campo)) {
        const n = lerNumeroDaPlanilha(celula);
        if (n === null) erros.push(`${ROTULOS_DA_IMPORTACAO[campo]}: "${comoTexto(celula)}" não é um número.`);
        else (lidos as Record<string, unknown>)[campo] = n;
      } else (lidos as Record<string, unknown>)[campo] = comoTexto(celula);
    }

    const comPreco = lidos.precoPorEmbalagem !== undefined;
    // o preço lido é por 1 unidade; sem preço na linha, o item novo nasce "Sem Preço" e o existente fica com o que tem
    // (se a unidade mudar dentro da mesma medida, o preço dele acompanha)
    const base: Partial<DadosDoInsumo> = existente
      ? lidos.unidade && !comPreco
        ? dadosComUnidade(existente, lidos.unidade)
        : { ...existente }
      : { categoria: '', alertaQuando: 'atingir', quantidadeNaEmbalagem: 1, ...(comPreco ? {} : { precoPorEmbalagem: 0, semPreco: true }) };
    // numa atualização, o preço só passa a valer nas receitas se a linha o trouxe (sem ele, fica o que o cadastro tem)
    const doExistente = existente ? { id: existente.id, nome: existente.nome, precoDefinido: existente.precoDefinido === true || comPreco } : {};
    const dados = { ...base, ...lidos, ...(comPreco ? { quantidadeNaEmbalagem: 1 } : {}), ...doExistente } as DadosDoInsumo;
    if (!erros.length) erros.push(...validarInsumo(dados, existentes));
    const chave = chaveDoInsumo(nome);
    const primeira = chave ? vistas.get(chave) : undefined;
    if (primeira !== undefined) erros.push(`Nome repetido no arquivo (já está na linha ${primeira}).`);
    else if (chave) vistas.set(chave, linha);

    if (erros.length) previa.push({ linha, acao: 'rejeitar', erros, nome });
    else if (existente) {
      const mudancas = CAMPOS_DA_IMPORTACAO.filter(
        (c) =>
          c !== 'nome' &&
          lidos[c] !== undefined &&
          (c === 'precoPorEmbalagem' ? existente.semPreco === true || Math.abs((lidos[c] as number) - precoPorUnidade(existente)) > 1e-9 : lidos[c] !== existente[c]),
      );
      previa.push({ linha, acao: 'atualizar', erros: [], nome, dados, existente: { id: existente.id, nome: existente.nome }, mudancas });
    } else previa.push({ linha, acao: 'criar', erros: [], nome, dados });
  });

  const conta = (acao: AcaoDaImportacao) => previa.filter((l) => l.acao === acao).length;
  return { linhas: previa, criar: conta('criar'), atualizar: conta('atualizar'), rejeitar: conta('rejeitar') };
}

export interface RelatorioDaImportacao {
  criados: { linha: number; nome: string }[];
  atualizados: { linha: number; nome: string }[];
  rejeitados: { linha: number; nome: string; motivos: string[] }[];
}

export const MOTIVO_NAO_MARCADO = 'Já existe no cadastro e não foi marcado para atualizar.';

/**
 * Aplica a prévia ao cadastro (quem grava é o repositório): cria os novos, atualiza só os existentes cujas linhas a
 * dona marcou (`linhasParaAtualizar`) e devolve o cadastro novo com o relatório de criados, atualizados e rejeitados.
 * Os insumos criados com preço, e os atualizados cuja linha trouxe o preço, ficam com o preço definido (é da dona e
 * passa a valer nas receitas); criar sem preço deixa o item "Sem Preço", e atualizar só outros campos (código,
 * categoria, FC) não muda custo nenhum.
 */
export function aplicarImportacao(
  previa: PreviaDaImportacao,
  existentes: readonly Insumo[],
  linhasParaAtualizar: readonly number[] = [],
): { insumos: Insumo[]; relatorio: RelatorioDaImportacao } {
  const insumos = [...existentes];
  const relatorio: RelatorioDaImportacao = { criados: [], atualizados: [], rejeitados: [] };
  for (const l of previa.linhas) {
    if (l.acao === 'rejeitar' || !l.dados) relatorio.rejeitados.push({ linha: l.linha, nome: l.nome, motivos: l.erros });
    else if (l.acao === 'criar') {
      const novo = novoInsumo(l.dados, insumos.map((i) => i.id));
      insumos.push(novo);
      relatorio.criados.push({ linha: l.linha, nome: novo.nome });
    } else if (!linhasParaAtualizar.includes(l.linha)) relatorio.rejeitados.push({ linha: l.linha, nome: l.nome, motivos: [MOTIVO_NAO_MARCADO] });
    else {
      const indice = insumos.findIndex((i) => i.id === l.existente?.id);
      try {
        if (indice < 0) throw new ErroDeAcesso('O insumo não está mais no cadastro.');
        // a importação é o caminho do código e do FC (a tela não os edita)
        const codigo = (l.dados.codigo ?? '').trim();
        insumos[indice] = { ...atualizarInsumo(insumos[indice], l.dados), ...(codigo ? { codigo } : {}), ...(temFC(l.dados) ? { fc: l.dados.fc } : {}) };
        relatorio.atualizados.push({ linha: l.linha, nome: insumos[indice].nome });
      } catch (erro) {
        if (!(erro instanceof ErroDeAcesso)) throw erro;
        relatorio.rejeitados.push({ linha: l.linha, nome: l.nome, motivos: [erro.message] });
      }
    }
  }
  return { insumos, relatorio };
}

/**
 * Lê um CSV em linhas e colunas de texto. Separador `;` ou `,` (ou tabulação), descoberto pela primeira linha quando
 * não é informado (se houver `;` fora de aspas, é ele: é o que o Excel em português grava, e a vírgula fica para os
 * decimais). Aspas duplas protegem separadores e quebras de linha; `""` dentro de aspas é uma aspa. Os números ficam
 * como texto ("12,50"): quem os lê é `lerNumeroDaPlanilha`.
 */
export function lerCsv(texto: string, separador?: string): string[][] {
  const conteudo = texto.replace(/^﻿/, '');
  const sep = separador ?? descobrirSeparador(conteudo);
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let entreAspas = false;
  const fecharCampo = () => {
    linha.push(campo);
    campo = '';
  };
  const fecharLinha = () => {
    fecharCampo();
    if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
    linha = [];
  };
  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo[i];
    if (entreAspas) {
      if (c !== '"') campo += c;
      else if (conteudo[i + 1] === '"') {
        campo += '"';
        i++;
      } else entreAspas = false;
    } else if (c === '"' && campo.trim() === '') {
      campo = '';
      entreAspas = true;
    } else if (c === sep) fecharCampo();
    else if (c === '\n') fecharLinha();
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || linha.length) fecharLinha();
  return linhas;
}

function descobrirSeparador(conteudo: string): string {
  const conta: Record<string, number> = { ';': 0, '\t': 0, ',': 0 };
  let entreAspas = false;
  for (const c of conteudo) {
    if (c === '"') entreAspas = !entreAspas;
    else if (!entreAspas && c === '\n') break;
    else if (!entreAspas && c in conta) conta[c]++;
  }
  return conta[';'] > 0 ? ';' : conta['\t'] > 0 ? '\t' : ',';
}
