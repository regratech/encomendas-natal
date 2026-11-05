/**
 * Vários buffets, fase F4 (28/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`): a aba
 * "Outros buffets" do ADM do Regra 3, só para a administradora da plataforma (pedido da dona de 27/10/2026). Aqui ficam
 * as peças que as rotas `/api/plataforma/*` (em `app.ts`) usam:
 *
 *  - a conferência do subdomínio de um buffet novo (formato, nomes reservados);
 *  - o registro de auditoria `acessos_da_plataforma` (quem, quando, qual buffet, o quê);
 *  - o cookie da ENTRADA num buffet: "Entrar no buffet" vale só para a aba onde a dona clicou (`ens_plat_<vaga>`), assinado
 *    pelo servidor. Ele só diz qual buffet a aba quer ver; quem decide é o servidor, em todo pedido: a sessão de
 *    administrador do Regra 3 DESTA aba precisa valer, ser do mesmo usuário do cookie e esse usuário precisa estar em
 *    `administradores_da_plataforma`. Nenhum buffet é aceito de um cabeçalho ou campo mandado pela tela;
 *  - os dados iniciais de um buffet novo: o catálogo vazio (a semente do Regra 3 nunca aparece nos outros buffets);
 *  - "Produtos Festa salva" (05/11/2026): o buffet traz do Regra 3 os produtos que escolher, com as fotos e os vídeos, as
 *    receitas que eles usam, os insumos que essas receitas pedem (com saldo zero) e as embalagens deles, ou tira os que
 *    trouxe. Nunca pedidos, clientes nem estoque.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NOMES_DO_SISTEMA } from '@/dominio/endereco-da-loja';
import type { Embalagem, Produto, Receita } from '@/dominio/produtos';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { insumoPeloNome, type Insumo } from '@/dominio/insumos';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from './chaves-dos-metodos';
import type { FonteDeDados } from './fonte-de-dados';
import { REGRA_3 } from './buffets';

// ---------------------------------------------------------------------------------------------------------------------
// O subdomínio de um buffet novo

/** Nomes que nenhum buffet pode usar (os do plano; `regra3` desde 04/11/2026, o endereço do Regra 3 com barra). */
export const SUBDOMINIOS_RESERVADOS: readonly string[] = ['www', 'api', 'admin', 'entrar', 'regra3', ...NOMES_DO_SISTEMA];
const FORMATO_DO_SUBDOMINIO = /^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/;

export const MENSAGEM_SUBDOMINIO_FORMATO = 'Use de 3 a 40 letras minúsculas, números ou hífen, sem hífen no começo nem no fim.';
export const MENSAGEM_SUBDOMINIO_RESERVADO = 'Este endereço é reservado.';
export const MENSAGEM_SUBDOMINIO_EM_USO = 'Este endereço já está em uso.';

/** O que há de errado com o formato do subdomínio (sem olhar se está livre); `undefined`: serve. */
export function erroDoSubdominio(nome: string): string | undefined {
  if (!FORMATO_DO_SUBDOMINIO.test(nome)) return MENSAGEM_SUBDOMINIO_FORMATO;
  if (SUBDOMINIOS_RESERVADOS.includes(nome)) return MENSAGEM_SUBDOMINIO_RESERVADO;
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// O registro dos acessos (auditoria)

// padrão-dos-textos: manter (o valor guardado no banco, sem acento)
export const ACOES_DA_PLATAFORMA = [
  'entrar',
  'sair',
  'criar',
  'suspender',
  'reativar',
  'excluir',
  // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
  'desfazer exclusao',
  // a ficha do buffet (28/10/2026)
  'renomear buffet',
  'editar administrador',
  'redefinir senha do administrador',
  'desativar administrador',
  'reativar administrador',
  'adicionar administrador',
  // o link por e-mail para o administrador criar a própria senha (29/10/2026)
  'enviar link de senha ao administrador',
] as const;
export type AcaoDaPlataforma = (typeof ACOES_DA_PLATAFORMA)[number];

export interface AcessoDaPlataforma {
  usuarioId: string;
  email: string;
  buffetId: string;
  acao: AcaoDaPlataforma;
  detalhes?: Record<string, unknown>;
}

/** Onde fica o registro (na memória: o computador sem banco e os testes; no banco: `acessos_da_plataforma`). */
export interface RegistroDaPlataforma {
  registrar(acesso: AcessoDaPlataforma): Promise<void>;
}

export function criarRegistroDaPlataformaNaMemoria(agora: () => number = Date.now): RegistroDaPlataforma & { todos(): (AcessoDaPlataforma & { em: string })[] } {
  const lista: (AcessoDaPlataforma & { em: string })[] = [];
  return {
    async registrar(a) {
      lista.push({ ...a, em: new Date(agora()).toISOString() });
    },
    todos: () => lista.map((a) => ({ ...a })),
  };
}

export function criarRegistroDaPlataformaSupabase(cliente: SupabaseClient): RegistroDaPlataforma {
  return {
    async registrar(a) {
      const { error } = await cliente
        .from('acessos_da_plataforma')
        .insert({ usuario_id: a.usuarioId, email: a.email, buffet_id: a.buffetId, acao: a.acao, detalhes: a.detalhes ?? null });
      if (error) throw new Error(`Registro do acesso da plataforma: ${error.message}`);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// A entrada da administradora num buffet, por aba

/** O cookie da entrada nesta aba (curto: o navegador manda todos em cada pedido). */
export const cookieDaEntrada = (aba: string) => `ens_plat_${aba}`;
/** Quanto a entrada vale no máximo (a sessão de administrador também precisa valer; ela dura 12 horas). */
export const DURACAO_DA_ENTRADA = 12 * 60 * 60 * 1000;

export interface EntradaAssinada {
  /** O usuário (Auth) da administradora que entrou. */
  usuarioId: string;
  /** O buffet onde ela entrou. */
  buffetId: string;
  /** A vaga da aba (o cookie de outra aba nunca vale nesta). */
  aba: string;
  /** Até quando vale (ms). */
  ate: number;
  /**
   * Pelo endereço com barra (04/11/2026): a sessão do Supabase da administradora no Regra 3 (`session_id`) e quando
   * ela entrou (segundos). O servidor confere as duas a cada pedido (`sessoes.aindaVale`). Sem elas: a troca de antes.
   */
  sessaoId?: string;
  entrouEm?: number;
}

const assinatura = (segredo: Uint8Array, dados: string) => createHmac('sha256', segredo).update(`plataforma:${dados}`).digest('base64url');

export function assinarEntrada(segredo: Uint8Array, e: EntradaAssinada): string {
  const campos: unknown[] = [e.usuarioId, e.buffetId, e.aba, e.ate];
  if (e.sessaoId !== undefined && e.entrouEm !== undefined) campos.push(e.sessaoId, e.entrouEm);
  const dados = Buffer.from(JSON.stringify(campos), 'utf8').toString('base64url');
  return `${dados}.${assinatura(segredo, dados)}`;
}

/** O cookie lido e conferido (assinatura e validade); `undefined`: não vale. */
export function lerEntrada(segredo: Uint8Array, valor: string | undefined, agora: number): EntradaAssinada | undefined {
  if (!valor || valor.length > 500) return undefined;
  const ponto = valor.lastIndexOf('.');
  if (ponto <= 0) return undefined;
  const dados = valor.slice(0, ponto);
  const recebida = Buffer.from(valor.slice(ponto + 1));
  const esperada = Buffer.from(assinatura(segredo, dados));
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return undefined;
  try {
    const lidos = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')) as unknown;
    // 4 campos (a troca de antes) ou 6 (pelo endereço com barra, com a sessão)
    if (!Array.isArray(lidos) || (lidos.length !== 4 && lidos.length !== 6)) return undefined;
    const [usuarioId, buffetId, aba, ate, sessaoId, entrouEm] = lidos as unknown[];
    if (typeof usuarioId !== 'string' || typeof buffetId !== 'string' || typeof aba !== 'string' || typeof ate !== 'number') return undefined;
    if (ate <= agora) return undefined;
    if (lidos.length === 4) return { usuarioId, buffetId, aba, ate };
    if (typeof sessaoId !== 'string' || !sessaoId || typeof entrouEm !== 'number') return undefined;
    return { usuarioId, buffetId, aba, ate, sessaoId, entrouEm };
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Os dados iniciais de um buffet novo

/** As chaves do catálogo que o buffet novo ganha (sem elas, os repositórios mostrariam a semente do Regra 3). */
export const CHAVES_DO_CATALOGO = {
  produtos: 'encomendas:produtos',
  receitas: 'encomendas:receitas',
  embalagens: 'encomendas:embalagens',
  insumos: 'encomendas:insumos',
  descricoesSemeadas: 'encomendas:descricoes-semeadas',
} as const;
const chaveDaImagemDaEmbalagem = (id: string) => `encomendas:embalagem-imagem:${id}`;

/** As chaves que a leitura do catálogo do Regra 3 usa. */
const CHAVES_DA_LEITURA = [
  ...CHAVES_DE_QUEM_PEDE,
  ...chavesPrevistas('produtos', 'listar', []),
  ...chavesPrevistas('receitas', 'listar', []),
  ...chavesPrevistas('embalagens', 'listar', []),
  ...chavesPrevistas('insumos', 'listar', []),
];

const midiasDoProduto = (p: Produto) => [...(p.fotos ?? []), ...(p.videos ?? []), ...(p.video ? [p.video] : [])];
const arquivosDoProduto = (p: Produto) => midiasDoProduto(p).flatMap((m) => [PREFIXO_DAS_MIDIAS + m.id, ...(m.miniatura ? [PREFIXO_DAS_MIDIAS + m.miniatura] : [])]);

interface CatalogoLido {
  produtos: Produto[];
  receitas: Receita[];
  embalagens: Embalagem[];
  insumos: Insumo[];
}

/** O catálogo do Regra 3 como está guardado (as listas cruas, com as fotos como `{ id, tipo }`). */
async function lerCatalogoDoRegra3(fonte: FonteDeDados): Promise<CatalogoLido> {
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar(CHAVES_DA_LEITURA);
  return exec.executar(async (repos, arm) => {
    const cru = <T>(chave: string): T | undefined => {
      const texto = arm.getItem(chave);
      return texto === null ? undefined : (JSON.parse(texto) as T);
    };
    return {
      // sem nada guardado, o que os repositórios mostram (a semente do Regra 3)
      produtos: cru<Produto[]>(CHAVES_DO_CATALOGO.produtos) ?? (await repos.produtos.listar()),
      receitas: cru<Receita[]>(CHAVES_DO_CATALOGO.receitas) ?? (await repos.receitas.listar()),
      embalagens: cru<Embalagem[]>(CHAVES_DO_CATALOGO.embalagens) ?? (await repos.embalagens.listar()).map(({ imagem: _imagem, ...e }) => e),
      // os insumos como os repositórios mostram (os guardados e os que nascem das receitas)
      insumos: await repos.insumos.listar(),
    };
  });
}

export const MENSAGEM_PRODUTO_DESCONHECIDO = 'Um dos produtos escolhidos não existe mais no Regra 3. Atualize a lista e escolha de novo.';

/** O que vai para o buffet ("Produtos Festa salva"). */
export interface CatalogoInicial {
  produtos: Produto[];
  receitas: Receita[];
  insumos: Insumo[];
  embalagens: Embalagem[];
  /** As chaves dos arquivos (fotos, vídeos, imagens das embalagens) a copiar. */
  arquivos: string[];
}

/** Os produtos escolhidos do Regra 3 e tudo de que eles precisam (sem saldo, sem pedidos, sem clientes). */
export function montarCatalogoInicial(catalogo: CatalogoLido, ids: readonly string[]): CatalogoInicial {
  const produtos = ids.map((id) => catalogo.produtos.find((p) => p.id === id));
  if (produtos.some((p) => !p)) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
  const escolhidos = produtos as Produto[];
  const receitas = catalogo.receitas.filter((r) => escolhidos.some((p) => p.receitaId === r.id));
  const insumos = insumosDasReceitasEscolhidas(receitas, catalogo.insumos);
  const embalagens = catalogo.embalagens.filter((e) => escolhidos.some((p) => p.embalagemId === e.id));
  return {
    produtos: escolhidos,
    receitas,
    // o estoque não vai: saldo zero e sem a data da última movimentação; nem a marca "Não uso", que o buffet novo decide
    // por si (pedido da dona de 03/11/2026)
    insumos: insumos.map(({ ultimaMovimentacaoEm: _u, naoUso: _n, ...i }) => ({ ...i, saldo: 0 })),
    embalagens,
    arquivos: [...escolhidos.flatMap(arquivosDoProduto), ...embalagens.map((e) => chaveDaImagemDaEmbalagem(e.id))],
  };
}

/** Os insumos das receitas: os das linhas da planilha (pelo nome, como as contas fazem) e os componentes das receitas novas. */
function insumosDasReceitasEscolhidas(receitas: readonly Receita[], todos: readonly Insumo[]): Insumo[] {
  const insumos = new Map<string, Insumo>();
  const catalogo = { insumos: todos };
  for (const r of receitas) {
    r.blocos.forEach((b, i) =>
      b.ingredientes.forEach((l, j) => {
        const alvo = b.ligacoes?.[j] ?? null;
        if (alvo !== null && alvo !== i && r.blocos[alvo] !== undefined) return; // a linha usa outro preparo da receita
        const insumo = insumoPeloNome(catalogo.insumos, l[0]);
        if (insumo) insumos.set(insumo.id, insumo);
      }),
    );
    for (const c of r.componentes ?? []) {
      const insumo = c.tipo === 'insumo' ? catalogo.insumos.find((i) => i.id === c.id) : undefined;
      if (insumo) insumos.set(insumo.id, insumo);
    }
  }
  return [...insumos.values()];
}

/** Os arquivos lidos no Regra 3 (o texto guardado de cada um); um arquivo que não existe mais fica de fora. */
async function lerArquivosDoRegra3(fonte: FonteDeDados, chaves: readonly string[]): Promise<Map<string, string>> {
  const arquivos = new Map<string, string>();
  if (!chaves.length) return arquivos;
  const doRegra3 = fonte.abrir(REGRA_3);
  await doRegra3.precarregar([...CHAVES_DE_QUEM_PEDE, ...chaves]);
  await doRegra3.executar(async (_repos, arm) => {
    for (const chave of chaves) {
      const texto = arm.getItem(chave);
      if (texto !== null) arquivos.set(chave, texto);
    }
  });
  return arquivos;
}

/**
 * Grava os dados iniciais do buffet novo: o catálogo vazio. Desde 05/11/2026 o buffet novo nasce sem produtos, receitas
 * e insumos copiados; ele traz os que quiser pelo botão "Produtos Festa salva" (`importarDoRegra3`).
 */
export async function gravarDadosIniciais(fonte: FonteDeDados, buffetId: string) {
  if (buffetId === REGRA_3) throw new Error('O Regra 3 já tem os dados dele.');
  const novo = fonte.abrir(buffetId);
  await novo.precarregar([...CHAVES_DE_QUEM_PEDE, ...Object.values(CHAVES_DO_CATALOGO)]);
  await novo.executar(async (_repos, arm) => {
    arm.setItem(CHAVES_DO_CATALOGO.produtos, '[]');
    arm.setItem(CHAVES_DO_CATALOGO.receitas, '[]');
    arm.setItem(CHAVES_DO_CATALOGO.embalagens, '[]');
    // a marca das descrições da semente: elas nunca entram nos produtos de outro buffet
    arm.setItem(CHAVES_DO_CATALOGO.descricoesSemeadas, 'true');
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// "Produtos Festa salva" (pedido da dona de 05/11/2026): o administrador de cada buffet (menos o Regra 3) traz produtos
// do Regra 3 (com as receitas, os insumos sem saldo, as embalagens, as fotos e os vídeos) ou tira os que trouxe. O
// produto trazido guarda em `origemNoRegra3` o id dele no Regra 3; depois de trazido, é do buffet (cópia independente).

export const MENSAGEM_SO_NOS_OUTROS_BUFFETS = 'O botão "Produtos Festa salva" é para os outros buffets.';

/** Um produto do Regra 3 na janela "Produtos Festa salva". */
export interface ProdutoFestasalva {
  id: string;
  nome: string;
  categoria: string;
  /** O buffet já tem este produto (trazido do Regra 3). */
  noCardapio: boolean;
}

/** As chaves que a leitura e a gravação no buffet usam (o catálogo e as ligações das receitas e dos insumos). */
const CHAVES_DO_BUFFET = [
  ...CHAVES_DE_QUEM_PEDE,
  ...Object.values(CHAVES_DO_CATALOGO),
  ...chavesPrevistas('produtos', 'listar', []),
  ...chavesPrevistas('receitas', 'excluir', []),
  ...chavesPrevistas('insumos', 'excluir', []),
  ...chavesPrevistas('insumos', 'usos', []),
];

type Leitura = Pick<Storage, 'getItem'>;
const lerLista = <T>(arm: Leitura, chave: string): T[] | undefined => {
  const texto = arm.getItem(chave);
  return texto === null ? undefined : (JSON.parse(texto) as T[]);
};
/** Os produtos guardados no buffet (crus, com as fotos como `{ id, tipo }`); sem lista guardada, nenhum. */
const produtosGuardados = (arm: Leitura) => lerLista<Produto>(arm, CHAVES_DO_CATALOGO.produtos) ?? [];
/** Os ids no Regra 3 dos produtos que o buffet já trouxe. */
const trazidosDoRegra3 = (arm: Leitura) => new Set(produtosGuardados(arm).flatMap((p) => (p.origemNoRegra3 ? [p.origemNoRegra3] : [])));

function recusarRegra3(buffetId: string) {
  if (buffetId === REGRA_3) throw new Error(MENSAGEM_SO_NOS_OUTROS_BUFFETS);
}

/** A lista da janela: os produtos do Regra 3, com a marca dos que o buffet já trouxe. */
export async function produtosFestasalva(fonte: FonteDeDados, buffetId: string): Promise<ProdutoFestasalva[]> {
  recusarRegra3(buffetId);
  const { produtos } = await lerCatalogoDoRegra3(fonte);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVES_DO_CATALOGO.produtos]);
  const trazidos = await exec.executar(async (_repos, arm) => trazidosDoRegra3(arm));
  return produtos.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, noCardapio: trazidos.has(p.id) }));
}

/** Um id que o buffet ainda não usa (o do Regra 3 ou, se já houver, com um número no fim). */
function idLivre(id: string, usados: Set<string>) {
  let livre = id;
  for (let n = 2; usados.has(livre); n++) livre = `${id}-${n}`;
  return livre;
}

/**
 * Traz para o buffet os produtos escolhidos do Regra 3 que ele ainda não tem (importar de novo não duplica), como a cópia
 * do buffet novo fazia (`montarCatalogoInicial`), juntando ao que o buffet já tem: a receita e a embalagem que ele já tem
 * (de outro produto trazido) ficam como estão; o insumo de mesmo nome também (com o saldo e o preço dele). Nunca
 * pedidos, clientes nem estoque. Devolve quantos de cada entraram.
 */
export async function importarDoRegra3(fonte: FonteDeDados, buffetId: string, ids: readonly string[]) {
  recusarRegra3(buffetId);
  const catalogo = await lerCatalogoDoRegra3(fonte);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar(CHAVES_DO_BUFFET);
  const trazidos = await exec.executar(async (_repos, arm) => trazidosDoRegra3(arm));
  // um id que não existe mais no Regra 3 recusa tudo (`MENSAGEM_PRODUTO_DESCONHECIDO`)
  const inicial = montarCatalogoInicial(catalogo, [...new Set(ids)].filter((id) => !trazidos.has(id)));
  const arquivos = await lerArquivosDoRegra3(fonte, inicial.arquivos);
  return exec.executar(async (repos, arm) => {
    const produtos = produtosGuardados(arm);
    const receitas = lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? [];
    const embalagens = lerLista<Embalagem>(arm, CHAVES_DO_CATALOGO.embalagens) ?? [];
    // os insumos como o buffet vê (os guardados e os que nascem das receitas dele), como ao salvar um insumo
    const insumos = await repos.insumos.listar();
    const receitasNovas = inicial.receitas.filter((r) => !receitas.some((x) => x.id === r.id));
    const embalagensNovas = inicial.embalagens.filter((e) => !embalagens.some((x) => x.id === e.id));
    const insumosNovos = inicial.insumos.filter((i) => !insumos.some((x) => x.id === i.id) && !insumoPeloNome(insumos, i.nome));
    // o produto de mesmo id criado pelo próprio buffet fica; o trazido ganha outro id
    const usados = new Set(produtos.map((p) => p.id));
    const produtosNovos = inicial.produtos.map((p) => {
      const id = idLivre(p.id, usados);
      usados.add(id);
      return { ...p, id, origemNoRegra3: p.id };
    });
    // os arquivos antes das listas que apontam para eles; a imagem da embalagem que o buffet já tem fica a dele
    const imagensQueFicam = new Set(embalagens.map((e) => chaveDaImagemDaEmbalagem(e.id)));
    let copiados = 0;
    for (const [chave, texto] of arquivos) {
      if (imagensQueFicam.has(chave)) continue;
      arm.setItem(chave, texto);
      copiados++;
    }
    arm.setItem(CHAVES_DO_CATALOGO.produtos, JSON.stringify([...produtos, ...produtosNovos]));
    arm.setItem(CHAVES_DO_CATALOGO.receitas, JSON.stringify([...receitas, ...receitasNovas]));
    arm.setItem(CHAVES_DO_CATALOGO.embalagens, JSON.stringify([...embalagens, ...embalagensNovas]));
    if (insumosNovos.length) arm.setItem(CHAVES_DO_CATALOGO.insumos, JSON.stringify([...insumos, ...insumosNovos]));
    // a marca das descrições da semente: elas nunca entram nos produtos de outro buffet
    arm.setItem(CHAVES_DO_CATALOGO.descricoesSemeadas, 'true');
    return { produtos: produtosNovos.length, receitas: receitasNovas.length, insumos: insumosNovos.length, embalagens: embalagensNovas.length, arquivos: copiados };
  });
}

/**
 * Tira do buffet os produtos escolhidos que vieram do Regra 3 (pelo id no Regra 3; os criados pelo buffet nunca saem por
 * aqui), com as fotos e os vídeos deles, e as receitas e os insumos que só eles usavam. A receita ou o insumo que ainda
 * tem ligação (outro produto, preparo pronto, tarefa da cozinha, estoque, lista de compras) fica. Devolve quantos saíram.
 */
export async function excluirImportados(fonte: FonteDeDados, buffetId: string, ids: readonly string[]) {
  recusarRegra3(buffetId);
  const escolhidos = new Set(ids);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar(CHAVES_DO_BUFFET);
  return exec.executar(async (repos, arm) => {
    const produtos = produtosGuardados(arm);
    const saem = produtos.filter((p) => p.origemNoRegra3 !== undefined && escolhidos.has(p.origemNoRegra3));
    if (!saem.length) return { produtos: 0, receitas: 0, insumos: 0 };
    const ficam = produtos.filter((p) => !saem.includes(p));
    // as receitas que só os produtos que saem usavam, e os insumos delas (lidos antes de elas saírem)
    const receitasQueSaem = (await repos.receitas.listar()).filter((r) => saem.some((p) => p.receitaId === r.id) && !ficam.some((p) => p.receitaId === r.id));
    const candidatos = insumosDasReceitasEscolhidas(receitasQueSaem, await repos.insumos.listar());
    // os produtos e os arquivos deles (um arquivo que outro produto ainda usa fica)
    const arquivosQueFicam = new Set(ficam.flatMap(arquivosDoProduto));
    for (const chave of saem.flatMap(arquivosDoProduto)) if (!arquivosQueFicam.has(chave)) arm.removeItem(chave);
    arm.setItem(CHAVES_DO_CATALOGO.produtos, JSON.stringify(ficam));
    // a receita ainda em uso (preparo pronto, tarefa da cozinha) é recusada pelos repositórios e fica
    let receitas = 0;
    for (const r of receitasQueSaem) {
      try {
        await repos.receitas.excluir(r.id);
        receitas++;
      } catch {
        // em uso: fica
      }
    }
    // os insumos: só os que ficaram sem ligação nenhuma (`usosDoInsumo`: receitas, estoque, cozinha, lista de compras)
    let insumos = 0;
    for (const i of candidatos) {
      try {
        if ((await repos.insumos.usos(i.id)).length) continue;
        await repos.insumos.excluir(i.id);
        insumos++;
      } catch {
        // o insumo que só nascia da receita que saiu já não existe
      }
    }
    return { produtos: saem.length, receitas, insumos };
  });
}
