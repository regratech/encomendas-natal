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
const CATEGORIAS_UNIDAS: Record<string, string> = { 'bebidas nao alcoolicas': 'BEBIDAS NÃO ALC' };

const limpo = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

/**
 * Preparos da casa ficam FORA do cadastro de insumos (decisão da dona em 13/10/2026: "vamos focar nos insumos
 * separados"): as linhas da planilha destas categorias, e as sem categoria cujo nome começa com "18º -", não entram.
 */
const CATEGORIAS_DE_PREPAROS_DA_CASA = new Set(
  ['PURÊS', 'MOLHOS, CREMES E CALDOS', 'QUICHES / TORTAS', 'ACOMPANHAMENTOS', 'GRÃOS COZIDOS', 'ENTRADAS', 'ANTEPASTOS', 'ESPUMAS', 'RECHEIOS', '18º MICRO'].map((c) => chaveDaCategoria(c)),
);
export function ehPreparoDaCasa(item: Pick<ItemDaPlanilha, 'nome' | 'categoria'>): boolean {
  const categoria = limpo(item.categoria);
  return categoria ? CATEGORIAS_DE_PREPAROS_DA_CASA.has(chaveDaCategoria(categoria)) : /^18º\s*-/.test(limpo(item.nome));
}

type Linha = { linha: number; nome: string; codigo: string };

export interface RelatorioDoRegistro {
  /** Linhas recebidas. */
  total: number;
  /** Preparos da casa (pela categoria): ficaram de fora do cadastro de insumos. */
  preparosDaCasa: (Linha & { categoria: string })[];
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
  /** FC vazio ou zero na planilha: registrados "Sem FC". */
  semFC: Linha[];
  /** Sem categoria na planilha: registrados em "Sem Categoria". */
  semCategoria: Linha[];
  /** O mesmo código em mais de um item: os dois ficam, cada um com o seu código à vista. */
  codigosRepetidos: { codigo: string; nomes: string[] }[];
  /** Categorias unidas a outra de mesmo sentido (o nome original ficou na subcategoria). */
  categoriasUnidas: (Linha & { de: string; para: string })[];
  /** Insumos só das receitas (não estão na planilha): quantos estão no grupo "Itens Das Receitas". */
  dasReceitas: number;
  /** Quantos insumos o cadastro tem depois do registro. */
  noCadastro: number;
}

/**
 * Registra os itens da planilha de insumos no cadastro. Pode rodar quantas vezes for: nunca duplica (um insumo por
 * nome normalizado), nunca mexe em unidade, preço, saldo ou movimentações de quem já existe, e só completa o que falta
 * (código, FC, tipo de embalagem, categoria). Item novo nasce "Sem Preço", sem saldo e sem valer em conta nenhuma.
 * `chavesDasReceitas`: os nomes (normalizados) dos ingredientes das receitas da planilha; o insumo sem categoria que
 * veio delas e não está na planilha vai para o grupo "Itens Das Receitas".
 */
export function registrarItensDaPlanilha(
  insumos: readonly Insumo[],
  itens: readonly ItemDaPlanilha[],
  chavesDasReceitas: ReadonlySet<string> = new Set(),
): { insumos: Insumo[]; relatorio: RelatorioDoRegistro; mudou: boolean } {
  const lista = [...insumos];
  const porChave = new Map<string, number>();
  lista.forEach((i, indice) => chavesDoInsumo(i).forEach((chave) => porChave.has(chave) || porChave.set(chave, indice)));
  const ids = lista.map((i) => i.id);
  const relatorio: RelatorioDoRegistro = {
    total: itens.length,
    preparosDaCasa: [],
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
    const nome = limpo(item.nome);
    const chave = chaveDoInsumo(nome);
    const codigo = limpo(item.codigo);
    const linha: Linha = { linha: item.linha, nome, codigo };
    if (!chave) continue;
    if (ehPreparoDaCasa(item)) {
      relatorio.preparosDaCasa.push({ ...linha, categoria: limpo(item.categoria) });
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

    const fc = typeof item.fc === 'number' && Number.isFinite(item.fc) && item.fc > 0 ? item.fc : undefined;
    if (fc === undefined) relatorio.semFC.push(linha);
    const original = limpo(item.categoria);
    const unida = CATEGORIAS_UNIDAS[chaveDaCategoria(original)];
    const categoria = unida ?? original;
    const subcategoria = limpo(item.subcategoria) || (unida ? original : '');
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
  relatorio.codigosRepetidos = [...porCodigo].filter(([, nomes]) => nomes.length > 1).map(([codigo, nomes]) => ({ codigo, nomes }));
  relatorio.dasReceitas = lista.filter((i) => chaveDaCategoria(i.categoria) === chaveDaCategoria(CATEGORIA_DAS_RECEITAS)).length;
  relatorio.noCadastro = lista.length;
  return { insumos: lista, relatorio, mudou };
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
  const porChave = new Map<string, number>();
  const porCodigo = new Map<string, number[]>();
  lista.forEach((i, indice) => {
    chavesDoInsumo(i).forEach((chave) => porChave.has(chave) || porChave.set(chave, indice));
    if (i.codigo) porCodigo.set(i.codigo, [...(porCodigo.get(i.codigo) ?? []), indice]);
  });
  const relatorio: RelatorioDosPrecosDeBase = { total: precos.length, aplicados: [], iguais: 0, mantidos: [], semInsumo: [], unidadeDiferente: [], invalidos: [] };
  let mudou = false;

  for (const p of precos) {
    const entrada: Entrada = { nome: limpo(p?.nome), codigo: limpo(p?.codigo) };
    const unidadeDoPreco = lerUnidade(p?.unidade);
    if (!(typeof p?.preco === 'number' && Number.isFinite(p.preco) && p.preco > 0) || !unidadeDoPreco || (!entrada.nome && !entrada.codigo)) {
      relatorio.invalidos.push(entrada);
      continue;
    }
    const doCodigo = entrada.codigo ? (porCodigo.get(entrada.codigo) ?? []) : [];
    const indice = (entrada.nome ? porChave.get(chaveDoInsumo(entrada.nome)) : undefined) ?? (doCodigo.length === 1 ? doCodigo[0] : undefined);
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
