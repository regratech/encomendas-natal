import {
  CATEGORIA_DAS_RECEITAS,
  chaveDaCategoria,
  chaveDoInsumo,
  chavesDoInsumo,
  converter,
  criarId,
  lerUnidade,
  mesmaGrandeza,
  precoPorUnidade,
  temFC,
  type Insumo,
  type Unidade,
} from './insumos';
import { noPadraoDeEscrita } from './padrao-de-escrita';

/**
 * Uma linha da planilha de insumos da dona, como foi extraída para `dados-origem/insumos-da-planilha.json` (só
 * alimentos e bebidas). `embalagem`: o item que a planilha mede em bandeja, pacote, caixa ou fardo entra por unidade
 * (`und`) com o tipo anotado.
 */
export interface ItemDaPlanilha {
  linha: number;
  codigo: string | null;
  nome: string;
  categoria: string | null;
  subcategoria: string | null;
  unidade: string | null;
  embalagem: string | null;
  fc: number | null;
}

/**
 * Categorias que são a mesma com outro nome (a regra que a dona já usou: PROTEÍNAS BOVINAS → BOVINO, com o nome
 * original guardado na subcategoria). Chave: o nome normalizado.
 */
// padrão-dos-textos: manter (a chave é o nome normalizado, sem acento de propósito)
const CATEGORIAS_UNIDAS: Record<string, string> = { 'bebidas nao alcoolicas': 'Bebidas não alc' };

/**
 * Categorias escritas errado na planilha: o cadastro mostra e guarda o nome certo (decisão da dona em 13/10/2026). Não é
 * uma união: nada vai para a subcategoria. Chave: o nome normalizado como veio.
 */
const CATEGORIAS_CORRIGIDAS: Record<string, string> = { laticineos: 'Laticínios' };
/** O nome certo da categoria (quando a planilha a escreve errado), ou ela mesma. */
export const categoriaCorrigida = (categoria: string) => CATEGORIAS_CORRIGIDAS[chaveDaCategoria(categoria)] ?? categoria;

const limpo = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Texto com letras e todo em maiúsculas (como as categorias vêm da planilha). */
const todaEmMaiusculas = (t: string) => /\p{L}/u.test(t) && t === t.toLocaleUpperCase('pt-BR');

/**
 * Itens que a planilha traz com o FC vazio e que a dona mandou registrar com FC 1 (13/10/2026): são bebidas, sem perda
 * no preparo. Só estes nove: qualquer outro item com o FC vazio continua "Sem FC" (nunca se presume 1), e o FC ZERO
 * da planilha (o "Coco in natura", um erro de digitação de valor desconhecido) também continua "Sem FC".
 */
export const BEBIDAS_COM_FC_1 = [
  'Licor de Cereja 720ml',
  'Vodka Grey Groose 750ml',
  'Gin Bulldog 750ml',
  'Xarope Monim de Cereja 720ml',
  'Suco Cramberry 1L',
  'Suco de Manga 5L',
  'Schweppes Ginger Ale 220ml',
  'Gelo Escama',
  'Iogurte Vegano de Coco',
] as const;
const CHAVES_DAS_BEBIDAS_COM_FC_1 = new Set(BEBIDAS_COM_FC_1.map((nome) => chaveDoInsumo(nome)));

/**
 * Preparos da casa ficam FORA do cadastro de insumos (decisão da dona em 13/10/2026: "vamos focar nos insumos
 * separados"): as linhas da planilha destas categorias não entram, nem as de nome começando por "18º", em qualquer
 * categoria (decisão de 13/10/2026: item "18º" é item da casa e não é registrado).
 */
const CATEGORIAS_DE_PREPAROS_DA_CASA = new Set(
  ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO'].map((c) => chaveDaCategoria(c)),
);
export function ehPreparoDaCasa(item: Pick<ItemDaPlanilha, 'nome' | 'categoria'>): boolean {
  return /^18º/.test(limpo(item.nome)) || CATEGORIAS_DE_PREPAROS_DA_CASA.has(chaveDaCategoria(limpo(item.categoria)));
}

/**
 * Um item que agora fica de fora mas já tinha entrado no cadastro por um registro anterior: por que o insumo NÃO pode
 * ser retirado. `undefined` = pode sair: foi o próprio registro que o criou (mesmo código da planilha, "Sem Preço" ou só
 * com "Preço De Base") e ninguém mexeu nele (sem movimentação, sem saldo, sem estoque mínimo, fora das receitas).
 */
function motivoParaManter(insumo: Insumo, codigoDaPlanilha: string, chavesDasReceitas: ReadonlySet<string>, idsComMovimentacao: ReadonlySet<string>): string | undefined {
  if (chavesDoInsumo(insumo).some((c) => chavesDasReceitas.has(c))) return 'É ingrediente de uma receita';
  if (insumo.precoDefinido === true || !(insumo.semPreco === true || insumo.precoDeBase)) return 'Tem preço digitado pela dona';
  if (idsComMovimentacao.has(insumo.id) || insumo.ultimaMovimentacaoEm) return 'Tem movimentação de estoque';
  if (insumo.saldo !== 0) return 'Tem saldo';
  if (insumo.estoqueMinimo !== undefined) return 'Tem estoque mínimo definido';
  if ((insumo.codigo ?? '') !== codigoDaPlanilha || (insumo.outrosNomes?.length ?? 0) > 0) return 'Não foi criado pelo registro da planilha';
  return undefined;
}

type Linha = { linha: number; nome: string; codigo: string };

export interface RelatorioDoRegistro {
  /** Linhas recebidas. */
  total: number;
  /** Preparos e itens da casa (pela categoria, ou pelo nome começando por "18º"): ficaram de fora do cadastro de insumos. */
  preparosDaCasa: (Linha & { categoria: string })[];
  /** Itens de fora que um registro anterior tinha criado e em que ninguém mexeu: o insumo foi retirado do cadastro. */
  removidos: Linha[];
  /** Itens de fora que já estão no cadastro e NÃO foram retirados (têm movimentação, saldo, preço da dona…), com o motivo. */
  excluidosMantidos: (Linha & { motivo: string })[];
  /** FC vazio na planilha, registrado com FC 1 por decisão da dona (`BEBIDAS_COM_FC_1`). */
  fcDaDona: Linha[];
  /** Categorias escritas errado na planilha, guardadas com o nome certo: quantos insumos mudaram nesta vez. */
  categoriasCorrigidas: { de: string; para: string; insumos: number }[];
  /** Insumos novos criados nesta vez. */
  criados: number;
  /** Já havia um insumo com esse nome (nascido das receitas): ele recebeu código, FC e categoria, e continua o mesmo. */
  unidos: (Linha & { unidadeDoInsumo: Unidade; unidadeDaPlanilha: Unidade })[];
  /** Já estavam registrados e não mudaram (rodar de novo não repete nada). */
  jaRegistrados: number;
  /** Nome repetido na planilha: vale a primeira linha; estas ficaram de fora. */
  repetidos: (Linha & { ficouALinha: number })[];
  /** Sem unidade (ou unidade desconhecida) na planilha: ficaram de fora. */
  semUnidade: Linha[];
  /** FC vazio (fora das bebidas com FC 1) ou zero na planilha: registrados "Sem FC". */
  semFC: Linha[];
  /** Sem categoria na planilha: registrados em "Sem Categoria". */
  semCategoria: Linha[];
  /** O mesmo código em mais de um item: os dois ficam, cada um com o seu código à vista. */
  codigosRepetidos: { codigo: string; nomes: string[] }[];
  /** Categorias unidas a outra de mesmo sentido (o nome original ficou na subcategoria). */
  categoriasUnidas: (Linha & { de: string; para: string })[];
  /** Insumos só das receitas (não estão na planilha): quantos estão no grupo "Itens das receitas". */
  dasReceitas: number;
  /** Quantos insumos o cadastro tem depois do registro. */
  noCadastro: number;
}

/**
 * Registra os itens da planilha de insumos no cadastro. Pode rodar quantas vezes for: nunca duplica (um insumo por
 * nome normalizado), nunca mexe em unidade, preço, saldo ou movimentações de quem já existe, e só completa o que falta
 * (código, FC, tipo de embalagem, categoria). Item novo nasce "Sem Preço", sem saldo e sem valer em conta nenhuma.
 * O item que passou a ficar de fora e que um registro anterior tinha criado é retirado, só se ninguém mexeu nele
 * (`motivoParaManter`); `idsComMovimentacao`: os insumos que têm movimentação de estoque (nunca são retirados).
 * `chavesDasReceitas`: os nomes (normalizados) dos ingredientes das receitas da planilha; o insumo sem categoria que
 * veio delas e não está na planilha vai para o grupo "Itens das receitas".
 */
export function registrarItensDaPlanilha(
  insumos: readonly Insumo[],
  itens: readonly ItemDaPlanilha[],
  chavesDasReceitas: ReadonlySet<string> = new Set(),
  idsComMovimentacao: ReadonlySet<string> = new Set(),
): { insumos: Insumo[]; relatorio: RelatorioDoRegistro; mudou: boolean } {
  const lista = [...insumos];
  /** Posições (em `lista`) dos insumos a retirar no fim. */
  const aRetirar = new Set<number>();
  /** Nomes que a planilha também traz numa linha que ENTRA: o insumo é dela, não do item de fora com o mesmo nome. */
  const chavesQueEntram = new Set(itens.filter((i) => !ehPreparoDaCasa(i) && lerUnidade(i.unidade)).map((i) => chaveDoInsumo(limpo(i.nome))));
  const porChave = new Map<string, number>();
  lista.forEach((i, indice) => chavesDoInsumo(i).forEach((chave) => porChave.has(chave) || porChave.set(chave, indice)));
  const ids = lista.map((i) => i.id);
  const relatorio: RelatorioDoRegistro = {
    total: itens.length,
    preparosDaCasa: [],
    removidos: [],
    excluidosMantidos: [],
    fcDaDona: [],
    categoriasCorrigidas: [],
    criados: 0,
    unidos: [],
    jaRegistrados: 0,
    repetidos: [],
    semUnidade: [],
    semFC: [],
    semCategoria: [],
    codigosRepetidos: [],
    categoriasUnidas: [],
    dasReceitas: 0,
    noCadastro: 0,
  };
  const vistas = new Map<string, number>(); // nome normalizado → linha que ficou
  const porCodigo = new Map<string, string[]>();
  let mudou = false;

  for (const item of itens) {
    // o nome no padrão de escrita da dona (só muda maiúscula/minúscula: a chave, e o insumo achado, são os mesmos)
    const nome = noPadraoDeEscrita(limpo(item.nome));
    const chave = chaveDoInsumo(nome);
    const codigo = limpo(item.codigo);
    const linha: Linha = { linha: item.linha, nome, codigo };
    if (!chave) continue;
    if (ehPreparoDaCasa(item)) {
      relatorio.preparosDaCasa.push({ ...linha, categoria: limpo(item.categoria) });
      // já estava no cadastro (um registro anterior o criou, quando a regra ainda o deixava entrar)?
      const posicao = porChave.get(chave);
      const guardado = posicao !== undefined && !aRetirar.has(posicao) ? lista[posicao] : undefined;
      if (posicao !== undefined && guardado && chaveDoInsumo(guardado.nome) === chave && !chavesQueEntram.has(chave)) {
        const motivo = motivoParaManter(guardado, codigo, chavesDasReceitas, idsComMovimentacao);
        if (motivo) relatorio.excluidosMantidos.push({ ...linha, motivo });
        else {
          aRetirar.add(posicao);
          relatorio.removidos.push(linha);
          mudou = true;
        }
      }
      continue;
    }
    const primeira = vistas.get(chave);
    if (primeira !== undefined) {
      relatorio.repetidos.push({ ...linha, ficouALinha: primeira });
      continue;
    }
    const unidade = lerUnidade(item.unidade);
    if (!unidade) {
      relatorio.semUnidade.push(linha);
      continue;
    }
    vistas.set(chave, item.linha);
    if (codigo) porCodigo.set(codigo, [...(porCodigo.get(codigo) ?? []), nome]);

    const fcVazio = item.fc === null || item.fc === undefined;
    const fcDaDona = fcVazio && CHAVES_DAS_BEBIDAS_COM_FC_1.has(chave);
    const fc = fcDaDona ? 1 : typeof item.fc === 'number' && Number.isFinite(item.fc) && item.fc > 0 ? item.fc : undefined;
    if (fcDaDona) relatorio.fcDaDona.push(linha);
    if (fc === undefined) relatorio.semFC.push(linha);
    const original = limpo(item.categoria);
    const unida = CATEGORIAS_UNIDAS[chaveDaCategoria(original)];
    const categoria = noPadraoDeEscrita(categoriaCorrigida(unida ?? original));
    const subcategoria = noPadraoDeEscrita(limpo(item.subcategoria) || (unida ? original : ''));
    if (unida) relatorio.categoriasUnidas.push({ ...linha, de: original, para: unida });
    if (!categoria) relatorio.semCategoria.push(linha);
    const tipoDeEmbalagem = limpo(item.embalagem);

    const indice = porChave.get(chave);
    if (indice === undefined) {
      const id = criarId(nome, ids, 'insumo');
      ids.push(id);
      porChave.set(chave, lista.length);
      lista.push({
        id,
        ...(codigo ? { codigo } : {}),
        nome,
        categoria,
        ...(subcategoria ? { subcategoria } : {}),
        unidade,
        ...(fc !== undefined ? { fc } : {}),
        ...(tipoDeEmbalagem ? { tipoDeEmbalagem } : {}),
        precoPorEmbalagem: 0,
        quantidadeNaEmbalagem: 1,
        semPreco: true,
        alertaQuando: 'atingir',
        precoDefinido: false,
        saldo: 0,
      });
      relatorio.criados++;
      mudou = true;
      continue;
    }
    // já existe (das receitas, ou de um registro anterior): só completa o que falta
    const atual = lista[indice];
    const semGrupo = !atual.categoria.trim() || chaveDaCategoria(atual.categoria) === chaveDaCategoria(CATEGORIA_DAS_RECEITAS);
    const completo: Insumo = {
      ...atual,
      ...(!atual.codigo && codigo ? { codigo } : {}),
      ...(!temFC(atual) && fc !== undefined ? { fc } : {}),
      ...(!atual.tipoDeEmbalagem && tipoDeEmbalagem ? { tipoDeEmbalagem } : {}),
      ...(semGrupo && categoria ? { categoria } : {}),
      ...(semGrupo && !atual.subcategoria && subcategoria ? { subcategoria } : {}),
    };
    if (JSON.stringify(completo) === JSON.stringify(atual)) relatorio.jaRegistrados++;
    else {
      lista[indice] = completo;
      relatorio.unidos.push({ ...linha, unidadeDoInsumo: atual.unidade, unidadeDaPlanilha: unidade });
      mudou = true;
    }
  }

  // o que veio só das receitas e ainda está sem grupo
  lista.forEach((i, indice) => {
    if (!i.categoria.trim() && !i.codigo && chavesDoInsumo(i).some((c) => chavesDasReceitas.has(c))) {
      lista[indice] = { ...i, categoria: CATEGORIA_DAS_RECEITAS };
      mudou = true;
    }
  });
  // categoria escrita errado em quem já estava guardado: passa a ter o nome certo; e a categoria ou subcategoria toda em
  // maiúsculas (guardada como veio da planilha, antes do padrão de escrita) passa ao padrão, para não repetir o grupo
  const corrigidas = new Map<string, { de: string; para: string; insumos: number }>();
  lista.forEach((i, indice) => {
    if (aRetirar.has(indice)) return;
    const corrigida = categoriaCorrigida(i.categoria);
    const certa = corrigida !== i.categoria || todaEmMaiusculas(i.categoria) ? noPadraoDeEscrita(corrigida) : i.categoria;
    const subcategoria = i.subcategoria && todaEmMaiusculas(i.subcategoria) ? noPadraoDeEscrita(i.subcategoria) : i.subcategoria;
    if (certa === i.categoria && subcategoria === i.subcategoria) return;
    if (certa !== i.categoria) {
      const conta = corrigidas.get(i.categoria) ?? { de: i.categoria, para: certa, insumos: 0 };
      corrigidas.set(i.categoria, { ...conta, insumos: conta.insumos + 1 });
    }
    lista[indice] = { ...i, categoria: certa, ...(subcategoria !== i.subcategoria && { subcategoria }) };
    mudou = true;
  });
  relatorio.categoriasCorrigidas = [...corrigidas.values()];
  const final = aRetirar.size ? lista.filter((_, indice) => !aRetirar.has(indice)) : lista;
  relatorio.codigosRepetidos = [...porCodigo].filter(([, nomes]) => nomes.length > 1).map(([codigo, nomes]) => ({ codigo, nomes }));
  relatorio.dasReceitas = final.filter((i) => chaveDaCategoria(i.categoria) === chaveDaCategoria(CATEGORIA_DAS_RECEITAS)).length;
  relatorio.noCadastro = final.length;
  return { insumos: final, relatorio, mudou };
}

/** Um preço de base da pesquisa de mercado, como chega nos arquivos `dados-origem/precos/*.json`. */
export interface PrecoDeBaseDoArquivo {
  codigo?: string | null;
  nome: string;
  /** R$ por 1 `unidade`. */
  preco: number;
  unidade: string;
  fonte: string;
  /** Data da pesquisa (AAAA-MM-DD). */
  data: string;
}

type Entrada = { nome: string; codigo: string };

/**
 * Um arquivo de preços de base como o servidor leu: o nome do arquivo, a rodada da pesquisa (o arquivo pode trazer
 * `{ "rodada": 2, "precos": [...] }`; cada entrada também pode trazer a sua `rodada`) e as entradas.
 */
export interface ArquivoDePrecos {
  arquivo: string;
  rodada?: number;
  precos: readonly (PrecoDeBaseDoArquivo & { rodada?: number })[];
}

/** Como achar o insumo de uma entrada de preço: pelo nome (normalizado) ou, sem ele, pelo código quando só um insumo o tem. */
function localizadorDePrecos(lista: readonly Insumo[]) {
  const porChave = new Map<string, number>();
  const porCodigo = new Map<string, number[]>();
  lista.forEach((i, indice) => {
    chavesDoInsumo(i).forEach((chave) => porChave.has(chave) || porChave.set(chave, indice));
    if (i.codigo) porCodigo.set(i.codigo, [...(porCodigo.get(i.codigo) ?? []), indice]);
  });
  return (entrada: Entrada): { indice: number; peloNome: boolean } | undefined => {
    const doNome = entrada.nome ? porChave.get(chaveDoInsumo(entrada.nome)) : undefined;
    if (doNome !== undefined) return { indice: doNome, peloNome: true };
    const doCodigo = entrada.codigo ? (porCodigo.get(entrada.codigo) ?? []) : [];
    return doCodigo.length === 1 ? { indice: doCodigo[0], peloNome: false } : undefined;
  };
}

const rodadaDe = (p: { rodada?: number }, arquivo: { rodada?: number }) =>
  typeof p.rodada === 'number' && Number.isFinite(p.rodada) ? p.rodada : typeof arquivo.rodada === 'number' && Number.isFinite(arquivo.rodada) ? arquivo.rodada : 1;
/** Compara duas ordens de preferência (a maior vence), posição por posição. */
const compararOrdem = (a: readonly (number | string)[], b: readonly (number | string)[]) => {
  for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return a[n] > b[n] ? 1 : -1;
  return 0;
};

/**
 * Quando mais de uma entrada de preço (no mesmo arquivo ou em arquivos diferentes) cai no mesmo insumo, só UMA vale, e
 * sempre a mesma: assim o preço não vai e volta a cada vez que o servidor liga. A ordem de preferência é:
 *   1. a entrada achada pelo nome vale mais que a achada só pelo código;
 *   2. a rodada mais nova da pesquisa (`rodada` na entrada ou no arquivo; sem ela, rodada 1);
 *   3. a pesquisa mais nova (`data`, AAAA-MM-DD);
 *   4. o arquivo que vem depois na ordem alfabética; 5. a entrada que vem depois no arquivo.
 * Só disputam as entradas válidas cuja unidade converte para a do insumo. Devolve, por arquivo, as entradas que
 * continuam (as vencedoras e as que não disputaram nada) e as que perderam (`substituidos`).
 */
export function escolherPrecosDeBase(insumos: readonly Insumo[], arquivos: readonly ArquivoDePrecos[]): { arquivo: string; precos: PrecoDeBaseDoArquivo[]; substituidos: Entrada[] }[] {
  const achar = localizadorDePrecos(insumos);
  const melhor = new Map<number, { onde: string; ordem: (number | string)[] }>();
  const disputam = new Set<string>();
  arquivos.forEach((arquivo, a) =>
    arquivo.precos.forEach((p, e) => {
      const unidade = lerUnidade(p?.unidade);
      if (!(typeof p?.preco === 'number' && Number.isFinite(p.preco) && p.preco > 0) || !unidade) return;
      const achado = achar({ nome: limpo(p.nome), codigo: limpo(p.codigo) });
      if (!achado || !mesmaGrandeza(unidade, insumos[achado.indice].unidade)) return;
      const onde = `${a}:${e}`;
      disputam.add(onde);
      const ordem = [achado.peloNome ? 1 : 0, rodadaDe(p, arquivo), limpo(p.data), a, e];
      const atual = melhor.get(achado.indice);
      if (!atual || compararOrdem(ordem, atual.ordem) > 0) melhor.set(achado.indice, { onde, ordem });
    }),
  );
  const vencedoras = new Set([...melhor.values()].map((m) => m.onde));
  return arquivos.map((arquivo, a) => {
    const precos: PrecoDeBaseDoArquivo[] = [];
    const substituidos: Entrada[] = [];
    arquivo.precos.forEach((p, e) => {
      const onde = `${a}:${e}`;
      if (disputam.has(onde) && !vencedoras.has(onde)) substituidos.push({ nome: limpo(p.nome), codigo: limpo(p.codigo) });
      else precos.push(p);
    });
    return { arquivo: arquivo.arquivo, precos, substituidos };
  });
}

export interface RelatorioDosPrecosDeBase {
  /** Entradas recebidas. */
  total: number;
  /** Itens que ganharam (ou trocaram) o preço de base nesta vez. */
  aplicados: (Entrada & { preco: number; unidade: Unidade })[];
  /** Já estavam com este mesmo preço de base (rodar de novo não muda nada). */
  iguais: number;
  /** O item já tem preço da dona (digitado, importado ou das receitas dela): o preço de base não entra. */
  mantidos: Entrada[];
  /** Nenhum insumo com esse nome (nem com esse código, sozinho). */
  semInsumo: Entrada[];
  /** A unidade do preço é de outra medida que a do insumo (kg e und, por exemplo): não dá para converter. */
  unidadeDiferente: (Entrada & { unidadeDoPreco: string; unidadeDoInsumo: Unidade })[];
  /** Sem nome, sem preço maior que zero ou com unidade desconhecida. */
  invalidos: Entrada[];
}

/**
 * Aplica os preços de base da pesquisa de mercado. Só entra em item "Sem Preço" ou que já está com "Preço De Base"
 * (atualiza a base): um preço da dona NUNCA é trocado. O preço de base não liga `precoDefinido`: enquanto a dona não
 * digitar ou confirmar, as receitas da planilha continuam com o preço que têm na própria linha. Pode rodar quantas
 * vezes for. O insumo é achado pelo nome (normalizado); sem o nome, pelo código, quando só um insumo tem esse código.
 */
export function aplicarPrecosDeBase(insumos: readonly Insumo[], precos: readonly PrecoDeBaseDoArquivo[]): { insumos: Insumo[]; relatorio: RelatorioDosPrecosDeBase; mudou: boolean } {
  const lista = [...insumos];
  const achar = localizadorDePrecos(lista);
  const relatorio: RelatorioDosPrecosDeBase = { total: precos.length, aplicados: [], iguais: 0, mantidos: [], semInsumo: [], unidadeDiferente: [], invalidos: [] };
  let mudou = false;

  for (const p of precos) {
    const entrada: Entrada = { nome: limpo(p?.nome), codigo: limpo(p?.codigo) };
    const unidadeDoPreco = lerUnidade(p?.unidade);
    if (!(typeof p?.preco === 'number' && Number.isFinite(p.preco) && p.preco > 0) || !unidadeDoPreco || (!entrada.nome && !entrada.codigo)) {
      relatorio.invalidos.push(entrada);
      continue;
    }
    const indice = achar(entrada)?.indice;
    if (indice === undefined) {
      relatorio.semInsumo.push(entrada);
      continue;
    }
    const atual = lista[indice];
    if (atual.precoDefinido === true || !(atual.semPreco === true || atual.precoDeBase)) {
      relatorio.mantidos.push(entrada);
      continue;
    }
    if (!mesmaGrandeza(unidadeDoPreco, atual.unidade)) {
      relatorio.unidadeDiferente.push({ ...entrada, unidadeDoPreco, unidadeDoInsumo: atual.unidade });
      continue;
    }
    // o preço por 1 unidade do insumo (R$ 6,98 por kg, num insumo em g, são R$ 0,00698 por g)
    const preco = p.preco * converter(1, atual.unidade, unidadeDoPreco);
    const origem = { fonte: limpo(p.fonte), data: limpo(p.data) };
    const igual = !atual.semPreco && Math.abs(precoPorUnidade(atual) - preco) < 1e-9 && atual.precoDeBase?.fonte === origem.fonte && atual.precoDeBase?.data === origem.data;
    if (igual) {
      relatorio.iguais++;
      continue;
    }
    const { semPreco: _semPreco, ...resto } = atual;
    lista[indice] = { ...resto, precoPorEmbalagem: preco, quantidadeNaEmbalagem: 1, precoDeBase: origem, precoDefinido: false };
    relatorio.aplicados.push({ ...entrada, preco, unidade: atual.unidade });
    mudou = true;
  }
  return { insumos: lista, relatorio, mudou };
}
