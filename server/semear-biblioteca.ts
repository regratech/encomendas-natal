/**
 * Semear a biblioteca dos modelos UMA VEZ (desenho `biblioteca-modelos-analise.md`, seção 3; decisão 6.3 da dona: a
 * biblioteca nasce como cópia de tudo): o catálogo de hoje da loja Regra 3 vai para a biblioteca COM OS MESMOS IDS, para as
 * cópias das lojas (pela marca `origemNoRegra3` ou pelo mesmo id) continuarem achando de onde vieram. A loja Regra 3 só é
 * lida (nada muda nela). Vão: produtos, receitas, insumos (saldo zero, sem a última movimentação e sem "Não uso"),
 * embalagens, fornecedores, preparos (saldo zero), os preços antigos, as categorias e os ícones, os eventos, as receitas
 * oferecidas, a marca do Natal de antes, o registro das novidades e os arquivos (fotos, vídeos e imagens das embalagens).
 * Nunca: pedidos, clientes, equipe, entregadores, cupons, configuração, estoque, movimentações nem avisos.
 *
 * Sem `executar`, só o ensaio (mostra o que iria). Com a biblioteca já semeada (produtos, receitas ou insumos gravados),
 * recusa (rodar duas vezes não duplica nada). O script de verdade fica em `_trabalho/` (com a cópia de segurança antes).
 */
import type { Insumo } from '@/dominio/insumos';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3 } from '@/dominio/novidades-do-regra3';
import { CHAVE_DOS_EVENTOS } from '@/dominio/eventos-dos-modelos';
import { BIBLIOTECA, REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from './chaves-dos-metodos';
import type { FonteDeDados } from './fonte-de-dados';
import { CHAVE_FORA_DO_NATAL, CHAVE_RECEITAS_OFERECIDAS, nossosModelos, type NossosModelos } from './plataforma';

/** As chaves copiadas como estão gravadas (sem a chave gravada, nada vai: vale o mesmo padrão dos dois lados). */
export const CHAVES_COPIADAS_COMO_ESTAO = [
  'encomendas:fornecedores',
  'encomendas:precos-ingredientes',
  'encomendas:insumos-excluidos',
  'encomendas:categorias',
  'encomendas:icones-das-categorias',
  'encomendas:descricoes-semeadas',
  CHAVE_DOS_EVENTOS,
  CHAVE_FORA_DO_NATAL,
  CHAVE_RECEITAS_OFERECIDAS,
  CHAVE_DAS_NOVIDADES_DO_REGRA3,
] as const;
/** As listas gravadas sempre (como os repositórios mostram, para os ids ficarem fixos mesmo onde valia a semente). */
const PRODUTOS = 'encomendas:produtos';
const RECEITAS = 'encomendas:receitas';
const EMBALAGENS = 'encomendas:embalagens';
const INSUMOS = 'encomendas:insumos';
const PREPAROS = 'encomendas:preparos';
/** Com uma destas gravada, a biblioteca já foi semeada: recusa. */
export const CHAVES_DE_JA_SEMEADA = [PRODUTOS, RECEITAS, INSUMOS] as const;
export const MENSAGEM_BIBLIOTECA_JA_SEMEADA = 'A biblioteca já tem produtos, receitas ou insumos gravados: nada foi copiado.';

const CHAVES_DA_LEITURA = [
  ...CHAVES_DE_QUEM_PEDE,
  PRODUTOS,
  RECEITAS,
  EMBALAGENS,
  INSUMOS,
  PREPAROS,
  ...CHAVES_COPIADAS_COMO_ESTAO,
  ...chavesPrevistas('produtos', 'listar', []),
  ...chavesPrevistas('receitas', 'listar', []),
  ...chavesPrevistas('embalagens', 'listar', []),
  ...chavesPrevistas('insumos', 'listar', []),
];

const arquivosDoProduto = (p: Produto) =>
  [...(p.fotos ?? []), ...(p.videos ?? []), ...(p.video ? [p.video] : [])].flatMap((m) => [PREFIXO_DAS_MIDIAS + m.id, ...(m.miniatura ? [PREFIXO_DAS_MIDIAS + m.miniatura] : [])]);
const chaveDaImagem = (id: string) => `encomendas:embalagem-imagem:${id}`;

export interface RelatorioDaSemeadura {
  executado: boolean;
  /** Quantos de cada lista (e quantos arquivos) vão (ou foram). */
  contagens: Record<string, number>;
  /** As chaves copiadas como estão que existem no Regra 3. */
  copiadasComoEstao: string[];
  /** Os arquivos que deviam ir e não existem no Regra 3 (ficam de fora; conferir à mão). */
  arquivosQueFaltam: string[];
}

/** O que vai para a biblioteca: as chaves com os textos (as listas já sem estoque) e os arquivos. */
async function lerDoRegra3(fonte: FonteDeDados) {
  const exec = fonte.abrir(REGRA_3);
  exec.rotulo = 'semear-biblioteca';
  await exec.precarregar(CHAVES_DA_LEITURA);
  const lido = await exec.executar(async (repos, arm) => {
    const cru = <T>(chave: string): T | undefined => {
      const texto = arm.getItem(chave);
      return texto === null ? undefined : (JSON.parse(texto) as T);
    };
    const produtos = cru<Produto[]>(PRODUTOS) ?? (await repos.produtos.listar());
    const embalagens = cru<Embalagem[]>(EMBALAGENS) ?? (await repos.embalagens.listar()).map(({ imagem: _i, ...e }) => e);
    const chaves = new Map<string, string>([
      [PRODUTOS, JSON.stringify(produtos)],
      [RECEITAS, JSON.stringify(cru(RECEITAS) ?? (await repos.receitas.listar()))],
      [EMBALAGENS, JSON.stringify(embalagens)],
      // os insumos como o Regra 3 vê (os guardados e os nascidos das receitas), sem o estoque e sem "Não uso"
      [INSUMOS, JSON.stringify((await repos.insumos.listar()).map(({ ultimaMovimentacaoEm: _u, naoUso: _n, ...i }: Insumo) => ({ ...i, saldo: 0 })))],
    ]);
    const preparos = cru<Record<string, unknown>[]>(PREPAROS);
    if (preparos) chaves.set(PREPAROS, JSON.stringify(preparos.map((p) => ('saldo' in p ? { ...p, saldo: 0 } : p))));
    const copiadas: string[] = [];
    for (const chave of CHAVES_COPIADAS_COMO_ESTAO) {
      const texto = arm.getItem(chave);
      if (texto === null) continue;
      chaves.set(chave, texto);
      copiadas.push(chave);
    }
    const arquivos = [...produtos.flatMap(arquivosDoProduto), ...embalagens.map((e) => chaveDaImagem(e.id))];
    return { chaves, copiadas, arquivos, contagens: { produtos: produtos.length, receitas: (JSON.parse(chaves.get(RECEITAS)!) as unknown[]).length, embalagens: embalagens.length, insumos: (JSON.parse(chaves.get(INSUMOS)!) as unknown[]).length, preparos: preparos?.length ?? 0 } };
  });
  // os arquivos (as imagens das embalagens só existem para algumas): lidos à parte
  const deArquivos = fonte.abrir(REGRA_3);
  await deArquivos.precarregar([...CHAVES_DE_QUEM_PEDE, ...lido.arquivos]);
  const arquivos = await deArquivos.executar(async (_repos, arm) => {
    const achados = new Map<string, string>();
    for (const chave of lido.arquivos) {
      const texto = arm.getItem(chave);
      if (texto !== null) achados.set(chave, texto);
    }
    return achados;
  });
  return { ...lido, arquivosAchados: arquivos };
}

export async function semearBiblioteca(fonte: FonteDeDados, { executar = false }: { executar?: boolean } = {}): Promise<RelatorioDaSemeadura> {
  const biblioteca = fonte.abrir(BIBLIOTECA);
  await biblioteca.precarregar([...CHAVES_DE_QUEM_PEDE, ...CHAVES_DE_JA_SEMEADA]);
  const jaSemeada = await biblioteca.executar(async (_repos, arm) => CHAVES_DE_JA_SEMEADA.some((c) => arm.getItem(c) !== null));
  if (jaSemeada) throw new Error(MENSAGEM_BIBLIOTECA_JA_SEMEADA);
  const lido = await lerDoRegra3(fonte);
  // só as imagens das embalagens que existem; as fotos e os vídeos dos produtos que faltam são avisados
  const arquivosQueFaltam = lido.arquivos.filter((c) => c.startsWith(PREFIXO_DAS_MIDIAS) && !lido.arquivosAchados.has(c));
  const relatorio: RelatorioDaSemeadura = {
    executado: false,
    contagens: { ...lido.contagens, arquivos: lido.arquivosAchados.size },
    copiadasComoEstao: lido.copiadas,
    arquivosQueFaltam,
  };
  if (!executar) return relatorio;
  const gravar = fonte.abrir(BIBLIOTECA);
  gravar.rotulo = 'semear-biblioteca';
  await gravar.precarregar([...CHAVES_DE_QUEM_PEDE, ...lido.chaves.keys(), ...lido.arquivosAchados.keys()]);
  await gravar.executar(async (_repos, arm) => {
    // de novo dentro da gravação: dois ensaios ao mesmo tempo não semeiam duas vezes
    if (CHAVES_DE_JA_SEMEADA.some((c) => arm.getItem(c) !== null)) throw new Error(MENSAGEM_BIBLIOTECA_JA_SEMEADA);
    // os arquivos antes das listas que apontam para eles
    for (const [chave, texto] of lido.arquivosAchados) arm.setItem(chave, texto);
    for (const [chave, texto] of lido.chaves) arm.setItem(chave, texto);
  });
  return { ...relatorio, executado: true };
}

/**
 * A conferência: a lista de Modelos festa salva de uma loja de verdade, lida com a fonte de antes (o Regra 3) e com a de
 * agora (a biblioteca). Iguais: as lojas não sentem a troca.
 */
export async function conferirModelosDaLoja(fonte: FonteDeDados, lojaId: string): Promise<{ antes: NossosModelos; depois: NossosModelos; iguais: boolean }> {
  const antes = await nossosModelos(fonte, lojaId, { origem: REGRA_3 });
  const depois = await nossosModelos(fonte, lojaId);
  return { antes, depois, iguais: JSON.stringify(antes) === JSON.stringify(depois) };
}
