import { normalizarNome, type TabelaDePrecos } from './custos';
import { ErroDeAcesso } from './erros';
import type { Receita } from './produtos';

/** Unidades aceitas no estoque, nos insumos e nos componentes das receitas novas. */
export const UNIDADES = ['g', 'kg', 'ml', 'L', 'und'] as const;
export type Unidade = (typeof UNIDADES)[number];
export type Grandeza = 'massa' | 'volume' | 'unidade';

/** Conversão pedida entre grandezas diferentes (massa, volume, unidade) ou unidade desconhecida: nunca é presumida. */
export class ErroDeUnidade extends ErroDeAcesso {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDeUnidade';
  }
}

/** Grandeza e quanto vale na unidade-base da grandeza (g, ml, und). */
const TABELA: Record<Unidade, { grandeza: Grandeza; fator: number }> = {
  g: { grandeza: 'massa', fator: 1 },
  kg: { grandeza: 'massa', fator: 1000 },
  ml: { grandeza: 'volume', fator: 1 },
  L: { grandeza: 'volume', fator: 1000 },
  und: { grandeza: 'unidade', fator: 1 },
};
/** A unidade em que o preço das receitas é guardado (`TabelaDePrecos`): por kg, por L ou por unidade. */
const UNIDADE_DO_PRECO: Record<Grandeza, Unidade> = { massa: 'kg', volume: 'L', unidade: 'und' };

const ESCRITAS: Record<string, Unidade> = {
  g: 'g',
  gr: 'g',
  grama: 'g',
  gramas: 'g',
  kg: 'kg',
  quilo: 'kg',
  quilos: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  ml: 'ml',
  mililitro: 'ml',
  mililitros: 'ml',
  l: 'L',
  lt: 'L',
  litro: 'L',
  litros: 'L',
  und: 'und',
  un: 'und',
  unid: 'und',
  unidade: 'und',
  unidades: 'und',
};

/** A unidade escrita de qualquer jeito ("KG", "Unid.", "litros"); `null` quando não é uma unidade conhecida. */
export function lerUnidade(texto: unknown): Unidade | null {
  if (typeof texto !== 'string') return null;
  return ESCRITAS[normalizarNome(texto).replace(/\.$/, '')] ?? null;
}

export const ehUnidade = (u: unknown): u is Unidade => typeof u === 'string' && (UNIDADES as readonly string[]).includes(u);

function exigirUnidade(u: string): Unidade {
  const lida = ehUnidade(u) ? u : lerUnidade(u);
  if (!lida) throw new ErroDeUnidade(`Unidade desconhecida: "${u}".`);
  return lida;
}

export const grandezaDe = (u: string): Grandeza => TABELA[exigirUnidade(u)].grandeza;

/** As duas unidades medem a mesma grandeza (dá para converter)? Unidade desconhecida nunca converte. */
export function mesmaGrandeza(a: string, b: string): boolean {
  const ua = ehUnidade(a) ? a : lerUnidade(a);
  const ub = ehUnidade(b) ? b : lerUnidade(b);
  return ua !== null && ub !== null && TABELA[ua].grandeza === TABELA[ub].grandeza;
}

/** Converte só dentro da mesma grandeza (g ↔ kg, ml ↔ L, und ↔ und); entre grandezas é erro, nunca um palpite. */
export function converter(quantidade: number, de: string, para: string): number {
  const a = exigirUnidade(de);
  const b = exigirUnidade(para);
  if (a === b) return quantidade;
  if (TABELA[a].grandeza !== TABELA[b].grandeza) throw new ErroDeUnidade(`Não dá para converter ${a} em ${b}: são medidas diferentes.`);
  return (quantidade * TABELA[a].fator) / TABELA[b].fator;
}

export const ALERTAS = ['atingir', 'abaixo'] as const;
/** Quando o estoque mínimo avisa: ao atingir o mínimo (saldo ≤ mínimo) ou só ao ficar abaixo dele (saldo < mínimo). */
export type AlertaQuando = (typeof ALERTAS)[number];

export interface Insumo {
  id: string;
  nome: string;
  /** Texto livre. Os insumos criados a partir das receitas da planilha nascem sem categoria (`''`). */
  categoria: string;
  subcategoria?: string;
  unidade: Unidade;
  /** "Peso Por Embalagem Em Gramas": só informativo (REGRA PENDENTE: não converte unidade em peso). */
  pesoPorEmbalagemG?: number;
  precoPorEmbalagem: number;
  /** Quanto vem na embalagem, na unidade do insumo. */
  quantidadeNaEmbalagem: number;
  estoqueMinimo?: number;
  alertaQuando: AlertaQuando;
  /**
   * O preço foi editado ou importado pela dona. Só então ele entra na conta das receitas; sem isso (insumo nascido da
   * planilha), cada receita continua com o preço que tem na própria linha.
   */
  precoDefinido?: boolean;
  /** Nomes antigos (normalizados) pelos quais as receitas ainda o chamam; preenchido sozinho ao renomear. */
  outrosNomes?: string[];
  /** Saldo na unidade do insumo. Só muda por movimentação (`estoque.lancar`); salvar o insumo nunca mexe nele. */
  saldo: number;
  /** Data da última movimentação; ausente = nunca movimentado. */
  ultimaMovimentacaoEm?: string;
}

/** O que a dona preenche no cadastro (o saldo não é campo editável). */
export type DadosDoInsumo = Omit<Insumo, 'id' | 'saldo' | 'ultimaMovimentacaoEm' | 'outrosNomes'> & { id?: string };

export const chaveDoInsumo = (nome: string) => normalizarNome(nome);
/** Todos os nomes (normalizados) que apontam para o insumo. */
export const chavesDoInsumo = (i: Pick<Insumo, 'nome' | 'outrosNomes'>): string[] => [...new Set([chaveDoInsumo(i.nome), ...(i.outrosNomes ?? [])])];

export function insumoPeloNome<T extends Pick<Insumo, 'nome' | 'outrosNomes'>>(insumos: readonly T[], nome: string): T | undefined {
  const chave = chaveDoInsumo(nome);
  return insumos.find((i) => chaveDoInsumo(i.nome) === chave) ?? insumos.find((i) => chavesDoInsumo(i).includes(chave));
}

type Preco = Pick<Insumo, 'unidade' | 'precoPorEmbalagem' | 'quantidadeNaEmbalagem'>;

/** Preço de 1 unidade do insumo (1 g, 1 kg, 1 ml, 1 L ou 1 und, conforme a unidade dele). */
export const precoPorUnidade = (i: Preco): number => (i.quantidadeNaEmbalagem > 0 ? i.precoPorEmbalagem / i.quantidadeNaEmbalagem : 0);

/** Custo proporcional: preço da embalagem ÷ quantidade na embalagem × quantidade usada (R$ 20 / 1000 g → 100 g = R$ 2,00). */
export function custoProporcional(i: Preco, quantidade: number, unidade: string = i.unidade): number {
  return precoPorUnidade(i) * converter(quantidade, unidade, i.unidade);
}

/** Preço como as receitas da planilha guardam: por kg, por L ou por unidade. */
export function precoBase(i: Preco): number {
  const naBase = converter(i.quantidadeNaEmbalagem, i.unidade, UNIDADE_DO_PRECO[grandezaDe(i.unidade)]);
  return naBase > 0 ? i.precoPorEmbalagem / naBase : 0;
}

/** O preço da embalagem que dá `base` (por kg, L ou und) sem mexer na unidade nem na quantidade da embalagem. */
export function precoDaEmbalagemPeloPrecoBase(i: Pick<Insumo, 'unidade' | 'quantidadeNaEmbalagem'>, base: number): number {
  return base * converter(i.quantidadeNaEmbalagem, i.unidade, UNIDADE_DO_PRECO[grandezaDe(i.unidade)]);
}

/**
 * A tabela de preços das receitas (`calcularReceita`, `custoDoProduto`, `origemDoCusto`): só os insumos com preço
 * definido pela dona, pelo nome normalizado (e pelos nomes antigos). Os demais ficam de fora: a linha da receita usa o
 * preço da planilha, e nenhum custo muda sozinho.
 */
export function tabelaDePrecosDosInsumos(insumos: readonly Insumo[]): TabelaDePrecos {
  const tabela: TabelaDePrecos = {};
  for (const i of insumos) if (i.precoDefinido) for (const chave of chavesDoInsumo(i)) tabela[chave] = precoBase(i);
  return tabela;
}

const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Os erros do cadastro (vazio = pode salvar). `existentes`: o cadastro atual, para recusar nome repetido. */
export function validarInsumo(dados: Partial<DadosDoInsumo>, existentes: readonly Pick<Insumo, 'id' | 'nome' | 'outrosNomes'>[] = []): string[] {
  const erros: string[] = [];
  const nome = (dados.nome ?? '').trim();
  if (!nome) erros.push('Informe o nome.');
  if (!(dados.categoria ?? '').trim()) erros.push('Informe a categoria.');
  if (!ehUnidade(dados.unidade)) erros.push('Informe a unidade (g, kg, ml, L ou und).');
  if (!numero(dados.precoPorEmbalagem)) erros.push('Informe o preço por embalagem.');
  else if (dados.precoPorEmbalagem < 0) erros.push('O preço por embalagem não pode ser negativo.');
  if (!numero(dados.quantidadeNaEmbalagem)) erros.push('Informe a quantidade na embalagem.');
  else if (!(dados.quantidadeNaEmbalagem > 0)) erros.push('A quantidade na embalagem precisa ser maior que zero.');
  if (dados.pesoPorEmbalagemG !== undefined && !(numero(dados.pesoPorEmbalagemG) && dados.pesoPorEmbalagemG >= 0))
    erros.push('O peso por embalagem não pode ser negativo.');
  if (dados.estoqueMinimo !== undefined && !(numero(dados.estoqueMinimo) && dados.estoqueMinimo >= 0)) erros.push('O estoque mínimo não pode ser negativo.');
  if (dados.alertaQuando !== undefined && !(ALERTAS as readonly string[]).includes(dados.alertaQuando)) erros.push('Escolha quando o alerta do estoque mínimo aparece.');
  if (nome) {
    const chave = chaveDoInsumo(nome);
    if (existentes.some((e) => e.id !== dados.id && chavesDoInsumo(e).includes(chave))) erros.push('Já existe um insumo com esse nome.');
  }
  return erros;
}

const texto = (t: string | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Só os campos do cadastro, limpos (campo opcional vazio não é guardado). */
function camposDoCadastro(d: DadosDoInsumo) {
  const subcategoria = texto(d.subcategoria);
  return {
    nome: texto(d.nome),
    categoria: texto(d.categoria),
    ...(subcategoria ? { subcategoria } : {}),
    unidade: d.unidade,
    ...(d.pesoPorEmbalagemG !== undefined ? { pesoPorEmbalagemG: d.pesoPorEmbalagemG } : {}),
    precoPorEmbalagem: d.precoPorEmbalagem,
    quantidadeNaEmbalagem: d.quantidadeNaEmbalagem,
    ...(d.estoqueMinimo !== undefined ? { estoqueMinimo: d.estoqueMinimo } : {}),
    alertaQuando: d.alertaQuando ?? 'atingir',
  };
}

/** Um insumo novo do cadastro (ou da importação): nasce sem saldo e com o preço definido. */
export function novoInsumo(dados: DadosDoInsumo, idsUsados: readonly string[]): Insumo {
  return { id: criarId(dados.nome, idsUsados, 'insumo'), ...camposDoCadastro(dados), precoDefinido: true, saldo: 0 };
}

export const MENSAGEM_UNIDADE_COM_MOVIMENTACAO = 'Este insumo já tem movimentações no estoque: a unidade só pode mudar dentro da mesma medida (g e kg, ou ml e L).';

/**
 * O insumo guardado com os dados novos do cadastro. O saldo não vem do cadastro: fica o guardado (convertido, se a
 * unidade mudou dentro da mesma grandeza; mudar de grandeza com movimentações é recusado). Ao renomear, o nome antigo
 * continua apontando para ele (as receitas não perdem a ligação). O preço passa a valer nas receitas (`precoDefinido`)
 * quando muda, ou quando `dados.precoDefinido` vem verdadeiro; depois de definido, não volta atrás.
 */
export function atualizarInsumo(atual: Insumo, dados: DadosDoInsumo): Insumo {
  const campos = camposDoCadastro(dados);
  const mesma = mesmaGrandeza(atual.unidade, campos.unidade);
  if (!mesma && atual.ultimaMovimentacaoEm !== undefined) throw new ErroDeAcesso(MENSAGEM_UNIDADE_COM_MOVIMENTACAO);
  const mudouOPreco = Math.abs(precoBaseSeguro(atual) - precoBaseSeguro(campos)) > 1e-9 || !mesma;
  const outrosNomes = [...new Set([...(atual.outrosNomes ?? []), chaveDoInsumo(atual.nome)])].filter((n) => n !== chaveDoInsumo(campos.nome));
  return {
    id: atual.id,
    ...campos,
    precoDefinido: atual.precoDefinido === true || dados.precoDefinido === true || mudouOPreco,
    ...(outrosNomes.length ? { outrosNomes } : {}),
    saldo: mesma ? converter(atual.saldo, atual.unidade, campos.unidade) : 0,
    ...(atual.ultimaMovimentacaoEm !== undefined ? { ultimaMovimentacaoEm: atual.ultimaMovimentacaoEm } : {}),
  };
}
const precoBaseSeguro = (i: Preco) => (ehUnidade(i.unidade) ? precoBase(i) : 0);

export type SituacaoDoEstoque ='Normal' | 'Baixo' | 'Zerado';
type Saldo = Pick<Insumo, 'saldo' | 'estoqueMinimo' | 'alertaQuando'>;

/** Folga das contas com quantidades quebradas. */
const FOLGA = 1e-9;

/** Zerado (saldo zero), Baixo (atingiu ou ficou abaixo do mínimo, conforme `alertaQuando`) ou Normal. */
export function situacaoDoEstoque(i: Saldo): SituacaoDoEstoque {
  if (!(i.saldo > FOLGA)) return 'Zerado';
  if (i.estoqueMinimo === undefined) return 'Normal';
  const baixo = i.alertaQuando === 'abaixo' ? i.saldo < i.estoqueMinimo - FOLGA : i.saldo <= i.estoqueMinimo + FOLGA;
  return baixo ? 'Baixo' : 'Normal';
}

export type MotivoDoAlerta = 'zerado' | 'minimo';

/**
 * O insumo pede compra? `'zerado'` (o saldo zerou), `'minimo'` (atingiu ou ficou abaixo do mínimo) ou `null`.
 * REGRA PENDENTE: insumo sem estoque mínimo e que nunca teve movimentação (todos os que nasceram das receitas) não
 * avisa: o saldo dele ainda não "zerou", só nunca foi informado. Sem isso a lista de compras nasceria com tudo.
 */
export function alertaDoInsumo(i: Saldo & Pick<Insumo, 'ultimaMovimentacaoEm'>): MotivoDoAlerta | null {
  const situacao = situacaoDoEstoque(i);
  if (situacao === 'Normal') return null;
  if (situacao === 'Baixo') return 'minimo';
  return i.estoqueMinimo !== undefined || i.ultimaMovimentacaoEm !== undefined ? 'zerado' : null;
}

/**
 * Quanto falta para o saldo voltar ao mínimo (0 sem mínimo, ou com o saldo exatamente no mínimo).
 * REGRA PENDENTE: quanto sugerir comprar num alerta; por ora a lista leva só o que falta para o mínimo e a dona edita.
 */
export const faltaParaOMinimo = (i: Pick<Insumo, 'saldo' | 'estoqueMinimo'>): number => Math.max(0, (i.estoqueMinimo ?? 0) - i.saldo);

/** Categorias em uso, em ordem alfabética (para os filtros). */
export function categoriasDosInsumos(insumos: readonly Pick<Insumo, 'categoria'>[]): string[] {
  return [...new Set(insumos.map((i) => i.categoria.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Identificador a partir do nome (sem acento, minúsculo, com hífens), sem repetir os que já existem. */
export function criarId(nome: string, usados: readonly string[], padrao = 'item'): string {
  const base =
    normalizarNome(nome)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || padrao;
  if (!usados.includes(base)) return base;
  for (let n = 2; ; n++) if (!usados.includes(`${base}-${n}`)) return `${base}-${n}`;
}

/** A unidade do insumo que nasce de uma linha de receita: a embalagem é de 1 kg, 1 L ou 1 und ao preço da linha. */
function unidadeDaLinha(unidade: string): Unidade {
  const lida = lerUnidade(unidade);
  return lida ? UNIDADE_DO_PRECO[TABELA[lida].grandeza] : 'kg';
}

/**
 * Um insumo para cada ingrediente das receitas que não é ligação a outro preparo (pelo nome normalizado), com o preço
 * da planilha (embalagem de 1 kg / 1 L / 1 und ao preço da linha) e `precoDefinido` falso: existe para o estoque e para
 * a dona editar, mas não muda custo nenhum sozinho. `jaExistem`: insumos do cadastro, que não se repetem.
 * REGRA PENDENTE: o mesmo ingrediente aparece com preços diferentes em receitas diferentes (ex.: farinha de trigo a
 * 4,90, 5,00, 5,50 e 5,80); o insumo nasce com o da primeira linha encontrada. Enquanto o preço não for definido, cada
 * receita segue com o seu.
 */
export function insumosDasReceitas(receitas: readonly Receita[], jaExistem: readonly Pick<Insumo, 'id' | 'nome' | 'outrosNomes'>[] = []): Insumo[] {
  const chaves = new Set(jaExistem.flatMap(chavesDoInsumo));
  const ids = jaExistem.map((i) => i.id);
  const novos: Insumo[] = [];
  for (const r of receitas)
    r.blocos.forEach((b, i) =>
      b.ingredientes.forEach((l, j) => {
        const alvo = b.ligacoes?.[j] ?? null;
        if (alvo !== null && alvo !== i && r.blocos[alvo] !== undefined) return; // a linha usa outro preparo da receita
        const chave = chaveDoInsumo(l[0]);
        if (!chave || chaves.has(chave)) return;
        chaves.add(chave);
        const id = criarId(l[0], ids, 'insumo');
        ids.push(id);
        novos.push({
          id,
          nome: l[0].replace(/\s+/g, ' ').trim(),
          categoria: '',
          unidade: unidadeDaLinha(l[2]),
          precoPorEmbalagem: l[5] ?? 0,
          quantidadeNaEmbalagem: 1,
          alertaQuando: 'atingir',
          precoDefinido: false,
          saldo: 0,
        });
      }),
    );
  return novos;
}

/**
 * Os preços que a dona já tinha editado nas receitas (tabela antiga, nome normalizado → preço por kg/L/und) passam para
 * os insumos, com `precoDefinido` verdadeiro; nome que não está em insumo nenhum vira um insumo novo.
 */
export function aplicarPrecosAntigos(insumos: readonly Insumo[], antigos: TabelaDePrecos): Insumo[] {
  const lista = [...insumos];
  for (const [nome, preco] of Object.entries(antigos)) {
    if (!numero(preco)) continue;
    const atual = insumoPeloNome(lista, nome);
    if (atual) lista[lista.indexOf(atual)] = { ...atual, precoPorEmbalagem: precoDaEmbalagemPeloPrecoBase(atual, preco), precoDefinido: true };
    else
      lista.push({
        id: criarId(nome, lista.map((i) => i.id), 'insumo'),
        nome,
        categoria: '',
        unidade: 'kg',
        precoPorEmbalagem: preco,
        quantidadeNaEmbalagem: 1,
        alertaQuando: 'atingir',
        precoDefinido: true,
        saldo: 0,
      });
  }
  return lista;
}
