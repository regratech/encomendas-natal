import { calcularReceita } from './custos';
import { calcularFicha, ehReceitaNova, type Cadastro } from './fichas';
import { criarId, tabelaDePrecosDosInsumos } from './insumos';
import {
  CATEGORIAS,
  disponibilidadeDe,
  MAXIMO_DE_FOTOS,
  modoDePrecoDe,
  TAMANHO_MAXIMO_DA_IMAGEM,
  TAMANHO_MAXIMO_DO_VIDEO,
  temPrecoDeVenda,
  temRegraDePrecoCalculado,
  TIPOS_DA_IMAGEM,
  TIPOS_DO_VIDEO,
  type Categoria,
  type Disponibilidade,
  type Midia,
  type ModoDePreco,
  type Produto,
  type Receita,
} from './produtos';

const emMB = (bytes: number) => String(Math.round(bytes / 1024 / 1024));

export const MENSAGEM_TIPO_DA_FOTO = 'Envie fotos JPG, PNG ou WEBP.';
export const MENSAGEM_TAMANHO_DA_FOTO = `Cada foto pode ter até ${emMB(TAMANHO_MAXIMO_DA_IMAGEM)} MB.`;
export const MENSAGEM_MAXIMO_DE_FOTOS = `Um produto pode ter até ${MAXIMO_DE_FOTOS} fotos.`;
export const MENSAGEM_TIPO_DO_VIDEO = 'Envie o vídeo em MP4 ou WEBM.';
export const MENSAGEM_TAMANHO_DO_VIDEO = `O vídeo pode ter até ${emMB(TAMANHO_MAXIMO_DO_VIDEO)} MB.`;
/**
 * REGRA PENDENTE: a dona ainda não definiu a fórmula do preço de venda calculado dos produtos novos (margem, impostos…).
 * Até lá, um produto novo no modo Preço Calculado mostra o custo da receita e fica Fora Da Vitrine.
 */
export const MENSAGEM_REGRA_DE_PRECO_PENDENTE =
  'A fórmula do preço de venda calculado ainda não foi definida. Para vender este produto, use o Preço Informado.';
export const MENSAGEM_PRECO_INFORMADO = 'Informe o preço de venda, maior que zero.';
/**
 * A foto é obrigatória para o produto aparecer na loja (decisão da dona): À Venda ou Esgotado Visível só com pelo menos
 * uma foto. Sem foto, o produto só pode ser guardado Fora Da Vitrine.
 */
export const MENSAGEM_SEM_FOTO = 'Para ficar À Venda ou Esgotado Visível, o produto precisa de pelo menos uma foto. Sem foto, ele só pode ficar Fora da Vitrine.';

type DadosDaFoto = Pick<Produto, 'fotos' | 'ativo' | 'disponibilidade'>;
export const semFoto = (p: Pick<Produto, 'fotos'>) => !(p.fotos && p.fotos.length > 0);
/** Produto que aparece na loja (À Venda ou Esgotado Visível) sem foto nenhuma: mostra a pendência "Sem Foto" no ADM. */
export const naVitrineSemFoto = (p: DadosDaFoto) => semFoto(p) && disponibilidadeDe(p) !== 'oculto';
/**
 * A foto está faltando para gravar este produto? Só quando ele vai aparecer na loja sem foto. CUIDADO DA MIGRAÇÃO: o
 * produto que JÁ estava na loja sem foto antes da regra (`guardado`) continua podendo ser gravado assim, para os produtos
 * de hoje não saírem de venda nem travarem a edição dos outros campos. A regra vale para o produto novo, para o que
 * sai de Fora Da Vitrine e para o que perde a última foto estando na loja.
 */
export function faltaAFoto(p: DadosDaFoto, guardado?: DadosDaFoto): boolean {
  return naVitrineSemFoto(p) && !(guardado && naVitrineSemFoto(guardado));
}

/** Tipo ("image/png") e tamanho em bytes do arquivo de um dataURL em base64; `null` se não for um. */
export function lerDataUrl(conteudo: string): { tipo: string; tamanho: number } | null {
  const achado = /^data:([\w.+-]+\/[\w.+-]+);base64,/.exec(conteudo.slice(0, 200));
  if (!achado) return null;
  const base64 = conteudo.length - achado[0].length;
  const enchimento = conteudo.endsWith('==') ? 2 : conteudo.endsWith('=') ? 1 : 0;
  return { tipo: achado[1], tamanho: Math.max(0, Math.floor((base64 * 3) / 4) - enchimento) };
}

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como foto? Devolve a mensagem do que está errado. */
export function erroDaFoto(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DA_IMAGEM.includes(tipo)) return MENSAGEM_TIPO_DA_FOTO;
  if (tamanho > TAMANHO_MAXIMO_DA_IMAGEM) return MENSAGEM_TAMANHO_DA_FOTO;
}

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como vídeo? Devolve a mensagem do que está errado. */
export function erroDoVideo(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DO_VIDEO.includes(tipo)) return MENSAGEM_TIPO_DO_VIDEO;
  if (tamanho > TAMANHO_MAXIMO_DO_VIDEO) return MENSAGEM_TAMANHO_DO_VIDEO;
}

function erroDoArquivoNovo(m: Midia, conferir: (tipo: string, tamanho: number) => string | undefined, mensagemDoTipo: string): string | undefined {
  if (!m.conteudo) return undefined; // arquivo já guardado
  const lido = lerDataUrl(m.conteudo);
  return lido ? conferir(lido.tipo, lido.tamanho) : mensagemDoTipo;
}

/**
 * O que impede gravar este produto. Vale no navegador e no servidor (os repositórios chamam antes de gravar): nome,
 * categoria, pessoas que serve, preço informado, fotos e vídeo dentro dos limites, o preço calculado sem regra e a foto
 * obrigatória de quem aparece na loja (`guardado`: o produto como está gravado hoje, para a dispensa de `faltaAFoto`).
 */
export function errosDoProduto(p: Produto, guardado?: Produto): string[] {
  const erros: string[] = [];
  if (!p.nome?.trim()) erros.push('Informe o nome do produto.');
  if (!CATEGORIAS.includes(p.categoria)) erros.push('Escolha a categoria do produto.');
  if (p.servePessoas !== undefined && !(Number.isInteger(p.servePessoas) && p.servePessoas > 0))
    erros.push('O número de pessoas que o produto serve deve ser inteiro e maior que zero.');
  if (modoDePrecoDe(p) === 'informado') {
    if (!temPrecoDeVenda(p)) erros.push(MENSAGEM_PRECO_INFORMADO);
  } else if (!temRegraDePrecoCalculado(p) && disponibilidadeDe(p) !== 'oculto') erros.push(MENSAGEM_REGRA_DE_PRECO_PENDENTE);
  if (faltaAFoto(p, guardado)) erros.push(MENSAGEM_SEM_FOTO);
  const fotos = p.fotos ?? [];
  if (fotos.length > MAXIMO_DE_FOTOS) erros.push(MENSAGEM_MAXIMO_DE_FOTOS);
  const dasFotos = new Set(fotos.map((f) => erroDoArquivoNovo(f, erroDaFoto, MENSAGEM_TIPO_DA_FOTO)).filter((e): e is string => !!e));
  erros.push(...dasFotos);
  const doVideo = p.video && erroDoArquivoNovo(p.video, erroDoVideo, MENSAGEM_TIPO_DO_VIDEO);
  if (doVideo) erros.push(doVideo);
  return erros;
}

/** O que o ADM preenche ao cadastrar um produto à mão ("Novo Produto"). */
export interface DadosDoProdutoNovo {
  nome: string;
  categoria: Categoria;
  descricao?: string;
  fotos?: Midia[];
  video?: Midia;
  pesoOuQuantidade?: string;
  servePessoas?: number;
  disponibilidade: Disponibilidade;
  embalagemId: string;
  receitaId?: string;
  modoDePreco: ModoDePreco;
  precoInformado?: number;
}

/**
 * O produto novo, com o id tirado do nome (sem repetir os que já existem). Os campos da planilha (por pax, pesos, custo,
 * % de venda) ficam zerados: um produto cadastrado à mão não tem a conta da planilha.
 */
export function novoProduto(dados: DadosDoProdutoNovo, idsUsados: readonly string[]): Produto {
  return {
    ...dados,
    nome: dados.nome.trim(),
    id: criarId(dados.nome, idsUsados, 'produto'),
    unidade: '',
    porPax: 0,
    pesoUnitario: 0,
    pesoReceita: 0,
    custo: 0,
    percentualVenda: 0,
    criadoNoAdm: true,
  };
}

/**
 * O custo que vem da receita ligada (etapa 1): receita nova, o total da ficha técnica (e o rendimento, se houver);
 * receita da planilha, o custo total do preparo principal. `null` quando não dá para calcular.
 */
export function custoDaReceitaLigada(receita: Receita | undefined, cadastro: Cadastro): { total: number; rendimento?: Receita['rendimento'] } | null {
  if (!receita) return null;
  if (ehReceitaNova(receita)) {
    const ficha = calcularFicha(receita, cadastro);
    return ficha.total === null ? null : { total: ficha.total, rendimento: ficha.rendimento };
  }
  const principal = calcularReceita(receita, tabelaDePrecosDosInsumos(cadastro.insumos))[0];
  return principal ? { total: principal.total } : null;
}
