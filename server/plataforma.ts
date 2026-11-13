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
import { disponibilidadeDe, PREFIXO_DAS_MIDIAS, unidadeDeVendaDe } from '@/dominio/produtos';
import { precoDaVitrine } from '@/dominio/vitrine';
import { VITRINE_ABERTA_PADRAO } from '@/dominio/vitrine-aberta';
import { mesmaCategoria } from '@/dominio/categorias';
import { comPassosSeparados, ehReceitaNova } from '@/dominio/fichas';
import type { Pedido } from '@/dominio/pedidos';
import { insumoPeloNome, type Insumo } from '@/dominio/insumos';
import { CHAVE_DA_CAIXA_DO_BUFFET, caixaGuardada, comAtualizado, ehAcaoDeAtualizarModelo, idsNaCaixa, type AcaoDeAtualizarModelo, type AvisoDaPlataforma } from '@/dominio/caixa-de-entrada';
import {
  CHAVE_DAS_NOVIDADES_DO_REGRA3,
  comCompartilhamento,
  comNovidadeExcluida,
  comNovidade,
  diaEmSaoPaulo,
  ehDeConteudo,
  registroGuardado,
  TEXTO_DO_AVISO_DE_MODELO,
  type Compartilhamento,
  type NovidadeDoRegra3,
  type OrigemDaNovidade,
  type RegistroDoRegra3,
} from '@/dominio/novidades-do-regra3';
import { NOVIDADES_DO_SISTEMA, type NovidadeDoSistema } from '@/dominio/novidades-do-sistema';
import { emFrase } from '@/lib/titulo';
import type { ProdutoParaVer, ReceitaParaVer } from '@/dominio/modelos-para-ver';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import {
  CHAVE_DOS_EVENTOS,
  conferirDadosDoEvento,
  eventosGuardados,
  ID_DO_NATAL,
  MAXIMO_DE_EVENTOS,
  MAXIMO_DE_ITENS_NO_EVENTO,
  MENSAGEM_EVENTO_DESCONHECIDO,
  MENSAGEM_MAXIMO_DE_EVENTOS,
  MENSAGEM_MAXIMO_DE_ITENS,
  NOME_DO_NATAL,
  type EventoDosModelos,
} from '@/dominio/eventos-dos-modelos';
import { anexosPedidos, avisosDaPlataforma, avisosDoBuffet, chavesDosEnvios, comOsAnexos, enviarAviso, guardarAnexos, guardarAviso, novoAviso } from './caixa-de-entrada';
import { CHAVE_DOS_AVISOS_DA_PLATAFORMA } from '@/dominio/caixa-de-entrada';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from './chaves-dos-metodos';
import type { FonteDeDados } from './fonte-de-dados';
import { BIBLIOTECA, REGRA_3 } from './buffets';

/**
 * De onde vêm os modelos (Modelos festa salva): desde 12/11/2026 (desenho `biblioteca-modelos-analise.md`), a biblioteca
 * dos modelos, uma "loja escondida" só da plataforma, e não mais a loja Regra 3 (que passa a ser uma loja de testes comum,
 * que copia da biblioteca como as outras). É o ponto único: toda leitura e gravação do catálogo dos modelos abre este
 * buffet. A marca guardada nas cópias continua com o nome `origemNoRegra3` (o id do item na biblioteca, que nasceu com
 * os mesmos ids do catálogo do Regra 3).
 */
export const FONTE_DOS_MODELOS = BIBLIOTECA;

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
  // os Excluídos (05/11/2026): o buffet apagado de vez (à mão ou sozinho, depois do prazo)
  'apagar definitivamente',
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
const CHAVE_DA_CONFIGURACAO = 'encomendas:configuracao';
const CHAVE_DA_IDENTIDADE_VISUAL = 'encomendas:identidade-visual';
/** O conjunto de cores com que toda loja nova nasce (pedido da dona de 11/11/2026); depois, cada loja escolhe o dela. */
export const CONJUNTO_DA_LOJA_NOVA = 'preto-e-cinza';
const chaveDaImagemDaEmbalagem = (id: string) => `encomendas:embalagem-imagem:${id}`;

/**
 * Nossos modelos (09/11/2026): os produtos do Regra 3 que NÃO são do evento Natal (os ids no Regra 3). Guardada só no
 * Regra 3 e mudada só pelo administrador dele; sem ela, todo produto oferecido é do Natal (a vitrine do Regra 3 é a de Natal).
 */
export const CHAVE_FORA_DO_NATAL = 'encomendas:modelos-fora-do-natal';
/**
 * As receitas que o Regra 3 oferece em Nossos modelos › Receitas (decisão da dona de 09/11/2026: "aparecem todas as
 * receitas que o adm regra 3 colocar"): os ids no Regra 3, escolhidos pelo administrador dele. Sem a lista, nenhuma. Não
 * vale para a receita que vem com um produto (o produto sempre traz a dele).
 */
export const CHAVE_RECEITAS_OFERECIDAS = 'encomendas:modelos-receitas-oferecidas';

/** As chaves que a leitura do catálogo do Regra 3 usa. */
const CHAVES_DA_LEITURA = [
  ...CHAVES_DE_QUEM_PEDE,
  CHAVE_FORA_DO_NATAL,
  CHAVE_RECEITAS_OFERECIDAS,
  CHAVE_DOS_EVENTOS,
  ...chavesPrevistas('produtos', 'listar', []),
  ...chavesPrevistas('receitas', 'listar', []),
  ...chavesPrevistas('embalagens', 'listar', []),
  ...chavesPrevistas('insumos', 'listar', []),
];

const midiasDoProduto = (p: Produto) => [...(p.fotos ?? []), ...(p.videos ?? []), ...(p.video ? [p.video] : [])];
const arquivosDoProduto = (p: Produto) => midiasDoProduto(p).flatMap((m) => [PREFIXO_DAS_MIDIAS + m.id, ...(m.miniatura ? [PREFIXO_DAS_MIDIAS + m.miniatura] : [])]);

interface CatalogoLido {
  /**
   * Visto pela loja Regra 3 (decisão 6.3 da dona, 12/11/2026): os produtos e as receitas dela são dela, mesmo com os ids da
   * biblioteca (que nasceu como cópia deles). Só a marca `origemNoRegra3` diz que um item veio dos modelos; a regra do
   * "mesmo id" das cópias antigas não vale nela.
   */
  soComMarca?: boolean;
  produtos: Produto[];
  receitas: Receita[];
  embalagens: Embalagem[];
  insumos: Insumo[];
  /** Os ids dos produtos fora do Natal (`CHAVE_FORA_DO_NATAL`). */
  foraDoNatal: string[];
  /** Os ids das receitas oferecidas sozinhas (`CHAVE_RECEITAS_OFERECIDAS`). */
  receitasOferecidas: string[];
  /** Os eventos guardados (`CHAVE_DOS_EVENTOS`); sem a chave, `undefined` (vale o Natal de antes, `eventosDo`). */
  eventos: EventoDosModelos[] | undefined;
}

/**
 * O catálogo dos modelos como está guardado (as listas cruas, com as fotos como `{ id, tipo }`), lido em `origem` (a
 * biblioteca; a conferência da semeadura lê também o Regra 3, para comparar).
 */
export async function lerCatalogoDoRegra3(fonte: FonteDeDados, origem: string = FONTE_DOS_MODELOS): Promise<CatalogoLido> {
  const exec = fonte.abrir(origem);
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
      foraDoNatal: cru<string[]>(CHAVE_FORA_DO_NATAL) ?? [],
      receitasOferecidas: cru<string[]>(CHAVE_RECEITAS_OFERECIDAS) ?? [],
      eventos: eventosGuardados(arm.getItem(CHAVE_DOS_EVENTOS)),
    };
  });
}

export const MENSAGEM_PRODUTO_DESCONHECIDO = 'Um dos produtos escolhidos não existe mais no Festa salva. Atualize a lista e escolha novamente.';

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
  // a regra dura (09/11/2026): um produto do Regra 3 nunca entra em outro buffet sem a receita dele
  if (!escolhidos.every((p) => temAReceita(p, catalogo))) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
  const embalagens = catalogo.embalagens.filter((e) => escolhidos.some((p) => p.embalagemId === e.id));
  return {
    produtos: escolhidos,
    ...receitasIniciais(catalogo, catalogo.receitas.filter((r) => escolhidos.some((p) => p.receitaId === r.id))),
    embalagens,
    arquivos: [...escolhidos.flatMap(arquivosDoProduto), ...embalagens.map((e) => chaveDaImagemDaEmbalagem(e.id))],
  };
}

/** O produto tem a receita dele no catálogo do Regra 3 (sem ela, nunca vai para outro buffet). */
const temAReceita = (p: Produto, catalogo: CatalogoLido) => !!p.receitaId && catalogo.receitas.some((r) => r.id === p.receitaId);

/** As receitas escolhidas e os insumos que elas pedem, sem o estoque. */
function receitasIniciais(catalogo: CatalogoLido, receitas: Receita[]): Pick<CatalogoInicial, 'receitas' | 'insumos'> {
  return {
    receitas,
    // o estoque não vai: saldo zero e sem a data da última movimentação; nem a marca "Não uso", que o buffet novo decide
    // por si (pedido da dona de 03/11/2026)
    insumos: insumosDasReceitasEscolhidas(receitas, catalogo.insumos).map(({ ultimaMovimentacaoEm: _u, naoUso: _n, ...i }) => ({ ...i, saldo: 0 })),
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

/** Os arquivos lidos na biblioteca (o texto guardado de cada um); um arquivo que não existe mais fica de fora. */
async function lerArquivosDoRegra3(fonte: FonteDeDados, chaves: readonly string[]): Promise<Map<string, string>> {
  const arquivos = new Map<string, string>();
  if (!chaves.length) return arquivos;
  const doRegra3 = fonte.abrir(FONTE_DOS_MODELOS);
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
 * Grava os dados iniciais do buffet novo. Desde 05/11/2026 ele nasce sem produtos, receitas e embalagens; traz os que
 * quiser pelo botão "Produtos Festa salva" (`importarDoRegra3`). Os insumos são a única parte que vai para todo buffet
 * novo (pedido da dona de 05/11/2026): os ativos do Regra 3, com saldo zero, sem a última movimentação e sem a marca
 * "Não uso" (o buffet decide por si). São do buffet (sem `origemNoRegra3`): o "Excluir" dos Produtos Festa salva não os tira.
 * A loja nova nasce com a vitrine desligada (pedido da dona de 11/11/2026, ela liga depois), guardada na configuração dela:
 * a de fábrica (`VITRINE_ABERTA_PADRAO`, sem o horário automático) com a chave desligada. As lojas que já existem não mudam.
 */
export async function gravarDadosIniciais(fonte: FonteDeDados, buffetId: string) {
  // desde 12/11/2026 os insumos iniciais vêm da biblioteca dos modelos (`lerCatalogoDoRegra3` lê nela)
  if (buffetId === REGRA_3 || buffetId === BIBLIOTECA) throw new Error('O Regra 3 já tem os dados dele.');
  const { insumos } = await lerCatalogoDoRegra3(fonte);
  const insumosIniciais = insumos
    .filter((i) => i.ativo !== false)
    .map(({ ultimaMovimentacaoEm: _u, naoUso: _n, origemNoRegra3: _o, ...i }) => ({ ...i, saldo: 0 }));
  const novo = fonte.abrir(buffetId);
  await novo.precarregar([...CHAVES_DE_QUEM_PEDE, ...Object.values(CHAVES_DO_CATALOGO), CHAVE_DA_CONFIGURACAO, CHAVE_DA_IDENTIDADE_VISUAL]);
  await novo.executar(async (_repos, arm) => {
    arm.setItem(CHAVES_DO_CATALOGO.produtos, '[]');
    arm.setItem(CHAVES_DO_CATALOGO.receitas, '[]');
    arm.setItem(CHAVES_DO_CATALOGO.embalagens, '[]');
    arm.setItem(CHAVES_DO_CATALOGO.insumos, JSON.stringify(insumosIniciais));
    // a marca das descrições da semente: elas nunca entram nos produtos de outro buffet
    arm.setItem(CHAVES_DO_CATALOGO.descricoesSemeadas, 'true');
    // a vitrine desligada até a dona ligar (o resto da configuração continua o de fábrica)
    const configuracao = JSON.parse(arm.getItem(CHAVE_DA_CONFIGURACAO) ?? 'null') as Record<string, unknown> | null;
    arm.setItem(CHAVE_DA_CONFIGURACAO, JSON.stringify({ chavePix: '', whatsapp: '', ...configuracao, vitrineAberta: { ...VITRINE_ABERTA_PADRAO, ligada: false } }));
    // as cores "Preto e cinza" até a loja escolher outras (o que já estiver guardado nela fica)
    const identidade = JSON.parse(arm.getItem(CHAVE_DA_IDENTIDADE_VISUAL) ?? 'null') as Record<string, unknown> | null;
    arm.setItem(CHAVE_DA_IDENTIDADE_VISUAL, JSON.stringify({ ...identidade, conjunto: CONJUNTO_DA_LOJA_NOVA }));
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// "Produtos Festa salva" (pedido da dona de 05/11/2026): o administrador de cada buffet (menos o Regra 3) traz produtos
// do Regra 3 (com as receitas, os insumos sem saldo, as embalagens, as fotos e os vídeos) ou tira os que trouxe. O
// produto trazido guarda em `origemNoRegra3` o id dele no Regra 3; depois de trazido, é do buffet (cópia independente).

export const MENSAGEM_SO_NOS_OUTROS_BUFFETS = 'O botão "Produtos Festa salva" é para as outras lojas.';

/** Um produto do Regra 3 na janela "Produtos Festa salva". */
export interface ProdutoFestasalva {
  id: string;
  nome: string;
  categoria: string;
  /** O buffet já tem este produto (trazido do Regra 3). */
  noCardapio: boolean;
  /** O preço de venda na vitrine do Regra 3 (`null`: sem preço), pronto como a loja recebe: nada de custo. */
  preco: number | null;
}

/** As chaves que a leitura e a gravação no buffet usam (o catálogo, os pedidos e as ligações das receitas e dos insumos). */
const CHAVE_DOS_PEDIDOS = 'encomendas:pedidos';
const CHAVES_DO_BUFFET = [
  ...CHAVES_DE_QUEM_PEDE,
  ...Object.values(CHAVES_DO_CATALOGO),
  CHAVE_DOS_PEDIDOS,
  ...chavesPrevistas('produtos', 'listar', []),
  ...chavesPrevistas('receitas', 'excluir', []),
  ...chavesPrevistas('insumos', 'excluir', []),
  ...chavesPrevistas('insumos', 'usos', []),
  ...chavesPrevistas('categorias', 'criar', []),
];

type Leitura = Pick<Storage, 'getItem'>;
const lerLista = <T>(arm: Leitura, chave: string): T[] | undefined => {
  const texto = arm.getItem(chave);
  return texto === null ? undefined : (JSON.parse(texto) as T[]);
};
/** Os produtos guardados no buffet (crus, com as fotos como `{ id, tipo }`); sem lista guardada, nenhum. */
const produtosGuardados = (arm: Leitura) => lerLista<Produto>(arm, CHAVES_DO_CATALOGO.produtos) ?? [];

/*
 * De onde veio cada coisa do buffet (o id no Regra 3), ou `undefined`: é do buffet. Com a marca `origemNoRegra3`, veio do
 * botão. Sem a marca, os buffets da cópia antiga de "Novo buffet" (até 05/11/2026): o produto com o mesmo id de um
 * produto do Regra 3 e que não foi cadastrado à mão; a receita da planilha com o mesmo id e o mesmo título de uma receita
 * do Regra 3. O insumo sem a marca é sempre do buffet. Na dúvida, é do buffet (fica).
 */
function origemDoProduto(p: Produto, catalogo: CatalogoLido): string | undefined {
  if (p.origemNoRegra3 !== undefined) return p.origemNoRegra3;
  if (catalogo.soComMarca) return undefined;
  return !p.criadoNoAdm && catalogo.produtos.some((x) => x.id === p.id) ? p.id : undefined;
}
function origemDaReceita(r: Receita, catalogo: CatalogoLido): string | undefined {
  if (r.origemNoRegra3 !== undefined) return r.origemNoRegra3;
  if (catalogo.soComMarca) return undefined;
  return !ehReceitaNova(r) && catalogo.receitas.some((x) => x.id === r.id && x.titulo === r.titulo) ? r.id : undefined;
}
/** O insumo: só com a marca (sem ela, mesmo com o id e o nome de um insumo do Regra 3, pode ser do buffet: fica). */
const origemDoInsumo = (i: Insumo): string | undefined => i.origemNoRegra3;
const trazidosDoRegra3 = (produtos: Produto[], catalogo: CatalogoLido) => new Set(produtos.flatMap((p) => origemDoProduto(p, catalogo) ?? []));

/**
 * O produto que o Regra 3 oferece: o da vitrine dele (os "Fora da vitrine" nunca vão para os outros buffets) e com a
 * receita dele (a regra dura de 09/11/2026).
 */
const oferecido = (p: Produto, catalogo: CatalogoLido) => disponibilidadeDe(p) !== 'oculto' && temAReceita(p, catalogo);
const comSoOsOferecidos = (catalogo: CatalogoLido): CatalogoLido => ({ ...catalogo, produtos: catalogo.produtos.filter((p) => oferecido(p, catalogo)) });

/** A biblioteca não copia de si mesma (desde 12/11/2026 a loja Regra 3 copia, como as outras). */
function recusarRegra3(buffetId: string) {
  if (buffetId === FONTE_DOS_MODELOS) throw new Error(MENSAGEM_SO_NOS_OUTROS_BUFFETS);
}

/** O catálogo como a loja `buffetId` vê as cópias dela (na loja Regra 3, só pela marca: `soComMarca`). */
const paraOBuffet = (catalogo: CatalogoLido, buffetId: string): CatalogoLido => (buffetId === REGRA_3 ? { ...catalogo, soComMarca: true } : catalogo);

/**
 * A lista da janela: os produtos da vitrine do Regra 3, com a marca dos que o buffet já trouxe (o trazido que o Regra 3
 * tirou da vitrine depois continua na lista, para poder sair do buffet).
 */
export async function produtosFestasalva(fonte: FonteDeDados, buffetId: string): Promise<ProdutoFestasalva[]> {
  recusarRegra3(buffetId);
  const catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte), buffetId);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVES_DO_CATALOGO.produtos]);
  const trazidos = await exec.executar(async (_repos, arm) => trazidosDoRegra3(produtosGuardados(arm), catalogo));
  const { precos, preparos } = await precosDoRegra3(fonte);
  return catalogo.produtos
    .filter((p) => oferecido(p, catalogo) || trazidos.has(p.id))
    .map((p) => ({
      id: p.id,
      nome: p.nome,
      categoria: p.categoria,
      noCardapio: trazidos.has(p.id),
      // o preço da vitrine do Regra 3 (pedido da dona de 10/11/2026: o preço antes de importar; foto, não)
      preco: precoDaVitrine(p, catalogo.receitas, precos, catalogo.embalagens, { insumos: catalogo.insumos, preparos }),
    }));
}

/** A tabela de preços e os preparos da biblioteca, só para a conta do preço de venda (nada disso sai do servidor). */
async function precosDoRegra3(fonte: FonteDeDados) {
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chavesPrevistas('precos', 'obter', []), ...chavesPrevistas('preparos', 'listar', [])]);
  return exec.executar(async (repos) => ({ precos: await repos.precos.obter(), preparos: await repos.preparos.listar() }));
}

/** Um id que o buffet ainda não usa (o do Regra 3 ou, se já houver, com um número no fim). */
function idLivre(id: string, usados: Set<string>) {
  let livre = id;
  for (let n = 2; usados.has(livre); n++) livre = `${id}-${n}`;
  return livre;
}

/**
 * As receitas do Regra 3 (e os insumos delas) juntas às do buffet, sem gravar: o insumo de mesmo nome é o do buffet (com o
 * saldo e o preço dele); o novo ganha um id livre e a marca. A receita já trazida é a mesma; a nova ganha um id livre, a
 * marca e, nos componentes, os ids dos insumos do buffet. `idDaReceita`: o id no Regra 3 → o id no buffet.
 */
function juntarReceitas(catalogo: CatalogoLido, inicial: Pick<CatalogoInicial, 'receitas' | 'insumos'>, receitas: Receita[], insumos: Insumo[]) {
  const { idDoInsumo, insumosNovos } = juntarInsumos(inicial.insumos, insumos);
  // as receitas: a já trazida é a mesma; a nova ganha um id livre (e os componentes, os ids dos insumos do buffet)
  const idDaReceita = new Map<string, string>();
  const idsDasReceitas = new Set(receitas.map((r) => r.id));
  const receitasNovas: Receita[] = [];
  for (const r of inicial.receitas) {
    const jaTrazida = receitas.find((x) => origemDaReceita(x, catalogo) === r.id);
    if (jaTrazida) {
      idDaReceita.set(r.id, jaTrazida.id);
      continue;
    }
    const id = idLivre(r.id, idsDasReceitas);
    idsDasReceitas.add(id);
    idDaReceita.set(r.id, id);
    // os passos juntos num só (14/11/2026) chegam à loja um por passo
    receitasNovas.push(comPassosSeparados({ ...comInsumosDoBuffet(r, idDoInsumo), id, origemNoRegra3: r.id }));
  }
  return { idDaReceita, receitasNovas, insumosNovos };
}

/** A receita do Regra 3 com os ids dos insumos do buffet nos componentes. */
function comInsumosDoBuffet(r: Receita, idDoInsumo: Map<string, string>): Receita {
  const componentes = r.componentes?.map((c) => (c.tipo === 'insumo' ? { ...c, id: idDoInsumo.get(c.id) ?? c.id } : c));
  return { ...r, ...(componentes && { componentes }) };
}

/** Os insumos do Regra 3 (já sem o estoque) juntos aos do buffet: o de mesmo nome é o do buffet; o novo ganha um id livre e a marca. */
function juntarInsumos(doRegra3: readonly Insumo[], insumos: readonly Insumo[]) {
  const idDoInsumo = new Map<string, string>();
  const idsDosInsumos = new Set(insumos.map((i) => i.id));
  const insumosNovos: Insumo[] = [];
  for (const i of doRegra3) {
    const doBuffet = insumoPeloNome(insumos, i.nome);
    if (doBuffet) {
      idDoInsumo.set(i.id, doBuffet.id);
      continue;
    }
    const id = idLivre(i.id, idsDosInsumos);
    idsDosInsumos.add(id);
    idDoInsumo.set(i.id, id);
    insumosNovos.push({ ...i, id, origemNoRegra3: i.id });
  }
  return { idDoInsumo, insumosNovos };
}

/**
 * Traz para o buffet os produtos escolhidos da vitrine do Regra 3 que ele ainda não tem (importar de novo não duplica),
 * como a cópia do buffet novo fazia (`montarCatalogoInicial`), juntando ao que o buffet já tem. A receita já trazida (de
 * outro produto) é a mesma; a receita ou o insumo do próprio buffet com o mesmo id fica, e o trazido ganha outro id (o
 * produto passa a apontar para ele); o insumo de mesmo nome que o buffet já tem é o dele (com o saldo e o preço dele).
 * O que entra leva a marca `origemNoRegra3`. Nunca pedidos, clientes nem estoque. A leitura do que o buffet já tem e a
 * gravação são uma execução só (dois pedidos ao mesmo tempo não duplicam). Devolve quantos de cada entraram.
 */
export async function importarDoRegra3(fonte: FonteDeDados, buffetId: string, ids: readonly string[]) {
  recusarRegra3(buffetId);
  const catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte), buffetId);
  const daVitrine = comSoOsOferecidos(catalogo);
  const pedidos = [...new Set(ids)];
  const exec = fonte.abrir(buffetId);
  await exec.precarregar(CHAVES_DO_BUFFET);
  // os que o buffet ainda não tem (lidos antes, só para saber que arquivos ler no Regra 3; a gravação confere de novo): um
  // id fora da vitrine do Regra 3 recusa tudo (`MENSAGEM_PRODUTO_DESCONHECIDO`), menos o que o buffet já trouxe
  const jaTrazidos = await exec.executar(async (_repos, arm) => trazidosDoRegra3(produtosGuardados(arm), catalogo));
  const arquivos = await lerArquivosDoRegra3(fonte, montarCatalogoInicial(daVitrine, pedidos.filter((id) => !jaTrazidos.has(id))).arquivos);
  return exec.executar(async (repos, arm) => {
    const produtos = produtosGuardados(arm);
    const trazidos = trazidosDoRegra3(produtos, catalogo);
    const inicial = montarCatalogoInicial(daVitrine, pedidos.filter((id) => !trazidos.has(id)));
    const receitas = lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? [];
    const embalagens = lerLista<Embalagem>(arm, CHAVES_DO_CATALOGO.embalagens) ?? [];
    // os insumos como o buffet vê (os guardados e os que nascem das receitas dele), como ao salvar um insumo
    const insumos = await repos.insumos.listar();

    const { idDaReceita, receitasNovas, insumosNovos } = juntarReceitas(catalogo, inicial, receitas, insumos);
    const embalagensNovas = inicial.embalagens.filter((e) => !embalagens.some((x) => x.id === e.id));
    // o produto de mesmo id do próprio buffet fica; o trazido ganha outro id
    const idsDosProdutos = new Set(produtos.map((p) => p.id));
    const produtosNovos = inicial.produtos.map((p) => {
      const id = idLivre(p.id, idsDosProdutos);
      idsDosProdutos.add(id);
      return { ...p, id, origemNoRegra3: p.id, ...(p.receitaId && { receitaId: idDaReceita.get(p.receitaId) ?? p.receitaId }) };
    });
    // as categorias da vitrine do buffet (o ramo das categorias, 04/11/2026): a categoria do Regra 3 que o buffet ainda não
    // tem entra no fim da lista dele (como `categorias.criar`), antes dos produtos; a que ele já tem fica escrita como na lista
    let categorias = await repos.categorias.listar();
    for (const p of produtosNovos) {
      const daLista = categorias.find((c) => mesmaCategoria(c, p.categoria));
      if (daLista === undefined) categorias = await repos.categorias.criar(p.categoria);
      else p.categoria = daLista;
    }

    // os arquivos antes das listas que apontam para eles: só os dos produtos novos e das embalagens novas
    const aCopiar = new Set([...inicial.produtos.flatMap(arquivosDoProduto), ...embalagensNovas.map((e) => chaveDaImagemDaEmbalagem(e.id))]);
    let copiados = 0;
    for (const [chave, texto] of arquivos) {
      if (!aCopiar.has(chave)) continue;
      arm.setItem(chave, texto);
      copiados++;
    }
    if (produtosNovos.length) {
      arm.setItem(CHAVES_DO_CATALOGO.produtos, JSON.stringify([...produtos, ...produtosNovos]));
      arm.setItem(CHAVES_DO_CATALOGO.receitas, JSON.stringify([...receitas, ...receitasNovas]));
      arm.setItem(CHAVES_DO_CATALOGO.embalagens, JSON.stringify([...embalagens, ...embalagensNovas]));
      if (insumosNovos.length) arm.setItem(CHAVES_DO_CATALOGO.insumos, JSON.stringify([...insumos, ...insumosNovos]));
      // a marca das descrições da semente: elas nunca entram nos produtos de outro buffet
      arm.setItem(CHAVES_DO_CATALOGO.descricoesSemeadas, 'true');
    }
    return { produtos: produtosNovos.length, receitas: receitasNovas.length, insumos: insumosNovos.length, embalagens: embalagensNovas.length, arquivos: copiados };
  });
}

/** A encomenda ainda em aberto: nem entregue, nem cancelada, nem excluída. */
const emAberto = (p: Pedido) => !p.excluidoEm && !p.cancelamento && p.situacaoDaEntrega !== 'Entregue';

/**
 * Tira do buffet os produtos escolhidos que vieram do Regra 3 (pelo id no Regra 3; os do buffet nunca saem por aqui), com
 * as fotos e os vídeos deles, e as receitas e os insumos que vieram do Regra 3 e só eles usavam. O produto com encomenda
 * em aberto fica até ser entregue (`mantidos`: os ids no Regra 3). A receita ou o insumo que ainda tem ligação (outro
 * produto, preparo pronto, tarefa da cozinha, estoque, lista de compras) fica. Devolve quantos saíram.
 */
export async function excluirImportados(fonte: FonteDeDados, buffetId: string, ids: readonly string[]) {
  recusarRegra3(buffetId);
  const escolhidos = new Set(ids);
  const catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte), buffetId);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar(CHAVES_DO_BUFFET);
  return exec.executar(async (repos, arm) => {
    const produtos = produtosGuardados(arm);
    const marcados = produtos.filter((p) => escolhidos.has(origemDoProduto(p, catalogo) ?? ''));
    const comEncomenda = new Set((lerLista<Pedido>(arm, CHAVE_DOS_PEDIDOS) ?? []).filter(emAberto).flatMap((p) => p.itens.map((i) => i.produtoId)));
    const mantidos = marcados.filter((p) => comEncomenda.has(p.id)).map((p) => origemDoProduto(p, catalogo)!);
    const saem = marcados.filter((p) => !comEncomenda.has(p.id));
    if (!saem.length) return { produtos: 0, receitas: 0, insumos: 0, mantidos };
    const ficam = produtos.filter((p) => !saem.includes(p));
    // as receitas trazidas que só os produtos que saem usavam, e os insumos trazidos delas (lidos antes de elas saírem)
    // (a receita que o buffet copiou sozinha em Nossos modelos fica sempre: 09/11/2026)
    const receitasQueSaem = (await repos.receitas.listar()).filter(
      (r) => origemDaReceita(r, catalogo) !== undefined && !r.copiadaSozinha && saem.some((p) => p.receitaId === r.id) && !ficam.some((p) => p.receitaId === r.id),
    );
    const candidatos = insumosDasReceitasEscolhidas(receitasQueSaem, await repos.insumos.listar()).filter((i) => origemDoInsumo(i) !== undefined);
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
    return { produtos: saem.length, receitas, insumos, mantidos };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// "Nossos modelos" (desenho de 09/11/2026): a aba do ADM de todo buffet com o catálogo do Regra 3 (Produtos, Receitas e
// Eventos › Natal). Os produtos entram por `importarDoRegra3` (sempre com a receita) e saem por `excluirImportados`, as
// mesmas do botão "Produtos Festa salva"; as receitas sozinhas, por `copiarReceitasDoRegra3`. O catálogo do Regra 3 só é
// lido; a única coisa que muda nele é a marca do Natal, e só pelo administrador do Regra 3 (`marcarNoNatal`).

export const MENSAGEM_RECEITA_DESCONHECIDA = 'Uma das receitas escolhidas não existe mais no Festa salva. Atualize a lista e escolha novamente.';

export interface ProdutoDosModelos {
  id: string;
  nome: string;
  categoria: string;
  /** Do evento Natal (o Regra 3 decide; de início, todos). */
  natal: boolean;
  /** O buffet já tem este produto (copiado do Regra 3). */
  noBuffet: boolean;
}
export interface ReceitaDosModelos {
  id: string;
  titulo: string;
  categoria: string;
  noBuffet: boolean;
  /** Só na lista do Regra 3: a receita é oferecida aos buffets. */
  oferecida?: boolean;
}
/** Um evento como a tela recebe: os produtos só os da lista (`produtos` de `NossosModelos`). */
export type EventoNaTela = Omit<EventoDosModelos, 'criadoEm'>;
export interface NossosModelos {
  /**
   * A lista da gestão (Administração geral › Modelos: a administradora da plataforma vê e arruma o que é oferecido; não
   * copia). Desde 12/11/2026 a loja Regra 3 recebe a lista das lojas (`false`), como as outras.
   */
  regra3: boolean;
  produtos: ProdutoDosModelos[];
  receitas: ReceitaDosModelos[];
  /** Os eventos (11/11/2026), na ordem em que foram criados. */
  eventos: EventoNaTela[];
}

/**
 * Os eventos do catálogo: os guardados ou, sem a chave, o Natal de antes (os produtos oferecidos menos os marcados fora
 * do Natal), que a primeira gravação (ou a primeira leitura do ADM do Regra 3) guarda como lista explícita.
 */
function eventosDo(catalogo: CatalogoLido): EventoDosModelos[] {
  if (catalogo.eventos) return catalogo.eventos;
  const fora = new Set(catalogo.foraDoNatal);
  return [{ id: ID_DO_NATAL, nome: NOME_DO_NATAL, produtos: catalogo.produtos.filter((p) => oferecido(p, catalogo) && !fora.has(p.id)).map((p) => p.id) }];
}

/**
 * O que o Regra 3 oferece, com a marca do que o buffet já tem: os produtos oferecidos (da vitrine e com a receita; o já
 * copiado que saiu da vitrine do Regra 3 continua, para poder sair do buffet), as receitas do Regra 3 e os eventos (com
 * os produtos da lista). No Regra 3, a primeira leitura grava os eventos (o Natal de antes vira a lista explícita); a
 * leitura de outra loja nunca grava nada no Regra 3.
 */
export async function nossosModelos(fonte: FonteDeDados, buffetId: string, opcoes: { gestao?: boolean; origem?: string } = {}): Promise<NossosModelos> {
  // a gestão (12/11/2026): a lista da biblioteca para a administradora da plataforma (a rota confere), nunca a de uma loja
  const regra3 = opcoes.gestao === true;
  let catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte, opcoes.origem), buffetId);
  if (regra3 && !catalogo.eventos) {
    await mudarEventos(fonte, FONTE_DOS_MODELOS, (eventos) => eventos);
    catalogo = await lerCatalogoDoRegra3(fonte);
  }
  let produtosTrazidos = new Set<string>();
  let receitasTrazidas = new Set<string>();
  if (!regra3) {
    const exec = fonte.abrir(buffetId);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVES_DO_CATALOGO.produtos, CHAVES_DO_CATALOGO.receitas]);
    await exec.executar(async (_repos, arm) => {
      produtosTrazidos = trazidosDoRegra3(produtosGuardados(arm), catalogo);
      receitasTrazidas = new Set((lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? []).flatMap((r) => origemDaReceita(r, catalogo) ?? []));
    });
  }
  const oferecidas = new Set(catalogo.receitasOferecidas);
  const eventos = eventosDo(catalogo);
  const doNatal = new Set(eventos.find((e) => e.id === ID_DO_NATAL)?.produtos ?? []);
  const produtos = catalogo.produtos
    .filter((p) => oferecido(p, catalogo) || produtosTrazidos.has(p.id))
    .map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, natal: doNatal.has(p.id), noBuffet: produtosTrazidos.has(p.id) }));
  // em cada evento, só os produtos oferecidos (o que saiu da vitrine do Regra 3 fica guardado, mas não aparece; o já
  // copiado continua, como na lista)
  const naLista = new Set(produtos.map((p) => p.id));
  return {
    regra3,
    produtos,
    // o Regra 3 vê todas, com a marca de oferecida; os outros buffets, só as oferecidas
    receitas: catalogo.receitas
      .filter((r) => regra3 || oferecidas.has(r.id))
      .map((r) => ({ id: r.id, titulo: r.titulo, categoria: r.categoria, noBuffet: receitasTrazidas.has(r.id), ...(regra3 && { oferecida: oferecidas.has(r.id) }) })),
    eventos: eventos.map(({ criadoEm: _c, ...e }) => ({ ...e, produtos: e.produtos.filter((id) => naLista.has(id)) })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Os eventos de Modelos festa salva (pedido da dona de 11/11/2026, `@/dominio/eventos-dos-modelos`): só o ADM do Regra 3
// cria, muda, exclui e põe ou tira produtos (as rotas conferem; aqui também); as outras lojas só leem (`nossosModelos`).

/**
 * Muda os eventos numa gravação do Regra 3. Sem a chave, parte do Natal de antes (`eventosDo`), que fica guardado como
 * lista explícita. `mudar` recebe os eventos e o catálogo e devolve os novos (ou lança a mensagem da recusa).
 */
async function mudarEventos<T = void>(
  fonte: FonteDeDados,
  buffetId: string,
  mudar: (eventos: EventoDosModelos[], catalogo: CatalogoLido, arm: Storage) => EventoDosModelos[] | { eventos: EventoDosModelos[]; resultado: T },
): Promise<T | undefined> {
  if (buffetId !== FONTE_DOS_MODELOS) throw new Error('Só a biblioteca dos modelos muda os eventos.');
  const lido = await lerCatalogoDoRegra3(fonte);
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar([...CHAVES_DA_LEITURA, CHAVE_DAS_NOVIDADES_DO_REGRA3]);
  return exec.executar(async (_repos, arm) => {
    // os eventos de agora (lidos dentro da gravação: dois ajustes ao mesmo tempo não se perdem)
    const catalogo = { ...lido, eventos: eventosGuardados(arm.getItem(CHAVE_DOS_EVENTOS)), foraDoNatal: lerLista<string>(arm, CHAVE_FORA_DO_NATAL) ?? [] };
    const saida = mudar(eventosDo(catalogo), catalogo, arm);
    const novos = Array.isArray(saida) ? saida : saida.eventos;
    arm.setItem(CHAVE_DOS_EVENTOS, JSON.stringify(novos));
    return Array.isArray(saida) ? undefined : saida.resultado;
  });
}

const eventoNaTela = ({ criadoEm: _c, ...e }: EventoDosModelos): EventoNaTela => e;

/** Cria um evento (sem produtos) e o registra nas novidades ("Evento novo: {nome}"). Devolve o evento. */
export async function criarEvento(fonte: FonteDeDados, buffetId: string, dados: Record<string, unknown>): Promise<EventoNaTela> {
  const evento = await mudarEventos<EventoDosModelos>(fonte, buffetId, (eventos, _catalogo, arm) => {
    if (eventos.length >= MAXIMO_DE_EVENTOS) throw new Error(MENSAGEM_MAXIMO_DE_EVENTOS);
    const novo: EventoDosModelos = { id: globalThis.crypto.randomUUID(), ...conferirDadosDoEvento(dados, eventos), produtos: [], criadoEm: new Date().toISOString() };
    registrarNovidade(arm, { tipo: 'evento-novo', item: 'evento', itemId: novo.id, nome: novo.nome });
    return { eventos: [...eventos, novo], resultado: novo };
  });
  return eventoNaTela(evento!);
}

/** Muda o nome, as datas, a descrição e o ícone de um evento (os produtos ficam). */
export async function mudarEvento(fonte: FonteDeDados, buffetId: string, id: string, dados: Record<string, unknown>): Promise<EventoNaTela> {
  const evento = await mudarEventos<EventoDosModelos>(fonte, buffetId, (eventos) => {
    const atual = eventos.find((e) => e.id === id);
    if (!atual) throw new Error(MENSAGEM_EVENTO_DESCONHECIDO);
    const { inicio: _i, fim: _f, descricao: _d, icone: _c, ...fixos } = atual;
    const novo: EventoDosModelos = { ...fixos, ...conferirDadosDoEvento(dados, eventos, id) };
    return { eventos: eventos.map((e) => (e.id === id ? novo : e)), resultado: novo };
  });
  return eventoNaTela(evento!);
}

/** Exclui um evento (o Natal também). As cópias que as lojas já fizeram ficam com elas. */
export async function excluirEvento(fonte: FonteDeDados, buffetId: string, id: string) {
  await mudarEventos(fonte, buffetId, (eventos) => {
    if (!eventos.some((e) => e.id === id)) throw new Error(MENSAGEM_EVENTO_DESCONHECIDO);
    return eventos.filter((e) => e.id !== id);
  });
}

/**
 * Põe (`dentro`) ou tira produtos de um evento. Só entram os produtos que o Regra 3 oferece (na vitrine e com a
 * receita): o que não existe recusa tudo (`MENSAGEM_PRODUTO_DESCONHECIDO`) e o que não é oferecido também
 * (`MENSAGEM_PRODUTO_FORA_DOS_MODELOS`). Tirar aceita qualquer id (o que saiu da vitrine também sai do evento).
 */
export async function mudarItensDoEvento(fonte: FonteDeDados, buffetId: string, id: string, ids: readonly string[], dentro: boolean) {
  await mudarEventos(fonte, buffetId, (eventos, catalogo) => eventosComItens(eventos, catalogo, id, ids, dentro));
}

function eventosComItens(eventos: EventoDosModelos[], catalogo: CatalogoLido, id: string, ids: readonly string[], dentro: boolean): EventoDosModelos[] {
  const evento = eventos.find((e) => e.id === id);
  if (!evento) throw new Error(MENSAGEM_EVENTO_DESCONHECIDO);
  const pedidos = [...new Set(ids)];
  if (!pedidos.length) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
  let produtos: string[];
  if (dentro) {
    for (const pid of pedidos) {
      const p = catalogo.produtos.find((x) => x.id === pid);
      if (!p) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
      if (!oferecido(p, catalogo)) throw new Error(MENSAGEM_PRODUTO_FORA_DOS_MODELOS);
    }
    produtos = [...evento.produtos, ...pedidos.filter((pid) => !evento.produtos.includes(pid))];
    if (produtos.length > MAXIMO_DE_ITENS_NO_EVENTO) throw new Error(MENSAGEM_MAXIMO_DE_ITENS);
  } else produtos = evento.produtos.filter((pid) => !pedidos.includes(pid));
  return eventos.map((e) => (e.id === id ? { ...e, produtos } : e));
}

/**
 * Traz para o buffet as receitas escolhidas do Regra 3 que ele ainda não tem, só a receita (sem produto), com os insumos
 * dela pela mesma regra da cópia dos produtos (`juntarReceitas`: o de mesmo nome é o do buffet). Uma receita que não
 * existe no Regra 3 recusa tudo. Devolve quantas receitas e quantos insumos entraram.
 */
export async function copiarReceitasDoRegra3(fonte: FonteDeDados, buffetId: string, ids: readonly string[]) {
  recusarRegra3(buffetId);
  const catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte), buffetId);
  // só as que o Regra 3 oferece (decisão da dona de 09/11/2026)
  const oferecidas = new Set(catalogo.receitasOferecidas);
  const pedidas = [...new Set(ids)].map((id) => (oferecidas.has(id) ? catalogo.receitas.find((r) => r.id === id) : undefined));
  if (pedidas.some((r) => !r)) throw new Error(MENSAGEM_RECEITA_DESCONHECIDA);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar(CHAVES_DO_BUFFET);
  return exec.executar(async (repos, arm) => {
    const receitas = lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? [];
    const insumos = await repos.insumos.listar();
    const faltam = (pedidas as Receita[]).filter((r) => !receitas.some((x) => origemDaReceita(x, catalogo) === r.id));
    const { receitasNovas, insumosNovos } = juntarReceitas(catalogo, receitasIniciais(catalogo, faltam), receitas, insumos);
    // a marca "copiada sozinha" (09/11/2026): também na que já tinha vindo com um produto, para "Excluir" o produto não a tirar
    const pedidasIds = new Set((pedidas as Receita[]).map((r) => r.id));
    const marcar = (r: Receita): Receita => (pedidasIds.has(origemDaReceita(r, catalogo) ?? '') && !r.copiadaSozinha ? { ...r, copiadaSozinha: true } : r);
    const todas = [...receitas, ...receitasNovas].map(marcar);
    if (todas.some((r, i) => r !== [...receitas, ...receitasNovas][i])) {
      arm.setItem(CHAVES_DO_CATALOGO.receitas, JSON.stringify(todas));
      if (insumosNovos.length) arm.setItem(CHAVES_DO_CATALOGO.insumos, JSON.stringify([...insumos, ...insumosNovos]));
    }
    return { receitas: receitasNovas.length, insumos: insumosNovos.length };
  });
}

/**
 * Oferece ou deixa de oferecer uma receita do Regra 3 aos buffets (só o Regra 3: a rota confere o administrador dele). A
 * receita que passa a ser oferecida entra nas novidades do Regra 3 ("Receita oferecida"; deixar de oferecer não entra).
 */
export const marcarReceitaOferecida = (fonte: FonteDeDados, buffetId: string, id: string, oferecida: boolean) => marcarReceitasOferecidas(fonte, buffetId, [id], oferecida);

/**
 * Várias receitas de uma vez ("Oferecer todas" e "Tirar todas", proposta 10e), numa gravação só, pela mesma regra de
 * `marcarReceitaOferecida` (cada receita que passa a ser oferecida entra nas novidades). Uma que não existe recusa tudo.
 */
export async function marcarReceitasOferecidas(fonte: FonteDeDados, buffetId: string, ids: readonly string[], oferecida: boolean) {
  if (buffetId !== FONTE_DOS_MODELOS) throw new Error('Só a biblioteca dos modelos escolhe as receitas oferecidas.');
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar([...CHAVES_DA_LEITURA, CHAVE_DAS_NOVIDADES_DO_REGRA3]);
  await exec.executar(async (repos, arm) => {
    const receitas = lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? (await repos.receitas.listar());
    const pedidas = [...new Set(ids)].map((id) => receitas.find((r) => r.id === id));
    if (!pedidas.length || pedidas.some((r) => !r)) throw new Error(MENSAGEM_RECEITA_DESCONHECIDA);
    const lista = new Set(lerLista<string>(arm, CHAVE_RECEITAS_OFERECIDAS) ?? []);
    const novas = (pedidas as Receita[]).filter((r) => oferecida && !lista.has(r.id));
    for (const r of pedidas as Receita[]) {
      if (oferecida) lista.add(r.id);
      else lista.delete(r.id);
    }
    arm.setItem(CHAVE_RECEITAS_OFERECIDAS, JSON.stringify([...lista]));
    for (const r of novas) registrarNovidade(arm, { tipo: 'receita-oferecida', item: 'receita', itemId: r.id, nome: r.titulo });
  });
}

/**
 * Põe ou tira um produto do Regra 3 do evento Natal (só o Regra 3: a rota confere o administrador dele). A mudança entra
 * nas novidades do Regra 3 ("Natal: {nome} entrou" / "saiu").
 */
export async function marcarNoNatal(fonte: FonteDeDados, buffetId: string, id: string, natal: boolean) {
  if (buffetId !== FONTE_DOS_MODELOS) throw new Error('Só a biblioteca dos modelos marca o Natal.');
  // desde 11/11/2026 o Natal é um evento (`mudarItensDoEvento`): a marca põe e tira o produto da lista dele
  await mudarEventos(fonte, buffetId, (eventos, catalogo, arm) => {
    const produto = catalogo.produtos.find((p) => p.id === id);
    if (!produto) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
    const mudou = natal !== (eventos.find((e) => e.id === ID_DO_NATAL)?.produtos.includes(id) ?? false);
    const novos = eventosComItens(eventos, catalogo, ID_DO_NATAL, [id], natal);
    if (mudou) registrarNovidade(arm, { tipo: natal ? 'natal-entrou' : 'natal-saiu', item: 'produto', itemId: id, nome: produto.nome });
    return novos;
  });
}

/**
 * Uma mudança nas novidades do Regra 3 (dentro de uma execução do Regra 3, na mesma gravação). O registro nunca faz a
 * marca falhar: um erro nele só é avisado no log.
 */
function registrarNovidade(arm: Storage, mudanca: Pick<NovidadeDoRegra3, 'tipo' | 'item' | 'itemId' | 'nome'>) {
  try {
    arm.setItem(CHAVE_DAS_NOVIDADES_DO_REGRA3, JSON.stringify(comNovidade(registroGuardado(arm.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)), mudanca, new Date().toISOString())));
  } catch (erro) {
    console.warn('Novidades do Regra 3: a mudança não entrou no registro.', erro instanceof Error ? erro.message : erro);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// "Avisar os buffets" e "Atualizar com a versão do Festa salva" (desenho de 09/11/2026, item 4). Mudar um produto ou uma
// receita no Regra 3 nunca mexe nas cópias dos outros buffets sozinho. O ADM do Regra 3 avisa (`avisarOsBuffets`): vai
// um aviso "Festa salva" só aos buffets que têm a cópia daquele item. Cada buffet escolhe: "Atualizar com a versão do
// Regra 3" (`atualizarComORegra3`) troca a cópia dele pela versão atual do Regra 3, numa gravação só; quem não clica
// fica com a dele. O Regra 3 só é lido (a única coisa que entra nele é o aviso).

/** O tipo do aviso automático (no lugar do 'aviso' escrito à mão). */
export const TIPO_DO_AVISO_DE_MODELO = 'modelo-atualizado';
export { TEXTO_DO_AVISO_DE_MODELO };
/** O recado opcional do ADM do Regra 3, que vai no fim do texto. */
export const MAXIMO_DO_RECADO = 500;
export const MENSAGEM_AVISO_SEM_ATUALIZACAO = 'Este aviso não tem o que atualizar na sua loja.';
export const MENSAGEM_SEM_A_COPIA = `Este item não está mais na sua loja. Para ter a versão do Festa salva, copie de novo em "${NOME_DOS_MODELOS}".`;

type ItemDoAviso = AcaoDeAtualizarModelo['item'];

/** O item do Regra 3 que o aviso nomeia (o produto sempre com a receita dele: a regra dura). */
function itemDoRegra3(catalogo: CatalogoLido, item: ItemDoAviso, id: string): { nome: string; produto?: Produto; receita: Receita } {
  if (item === 'produto') {
    const produto = catalogo.produtos.find((p) => p.id === id);
    const receita = produto && catalogo.receitas.find((r) => r.id === produto.receitaId);
    if (!produto || !receita) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
    return { nome: produto.nome, produto, receita };
  }
  const receita = catalogo.receitas.find((r) => r.id === id);
  if (!receita) throw new Error(MENSAGEM_RECEITA_DESCONHECIDA);
  return { nome: receita.titulo, receita };
}

/**
 * De onde veio a receita do buffet, para avisar e atualizar: como `origemDaReceita`, mas a cópia antiga sem a marca (a
 * da planilha, com o id de uma receita do Regra 3) vale mesmo com outro título (o Regra 3 pode ter renomeado a dele).
 */
function origemParaAtualizar(r: Receita, catalogo: CatalogoLido): string | undefined {
  if (r.origemNoRegra3 !== undefined) return r.origemNoRegra3;
  if (catalogo.soComMarca) return undefined;
  return !ehReceitaNova(r) && catalogo.receitas.some((x) => x.id === r.id) ? r.id : undefined;
}

/** O buffet tem a cópia deste item do Regra 3 (pela origem, como o "Já está no seu buffet")? */
function temACopia(arm: Leitura, catalogo: CatalogoLido, item: ItemDoAviso, id: string) {
  if (item === 'produto') return produtosGuardados(arm).some((p) => origemDoProduto(p, catalogo) === id);
  return (lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? []).some((r) => origemParaAtualizar(r, catalogo) === id);
}

/**
 * Os buffets (entre `buffets`, menos o Regra 3) que têm a cópia do item agora. Os buffets são lidos ao mesmo tempo; um que
 * não se deixa ler fica de fora (`avisar` registra) e não impede os outros.
 */
async function buffetsComACopia(
  fonte: FonteDeDados,
  catalogo: CatalogoLido,
  buffets: readonly string[],
  item: ItemDoAviso,
  id: string,
  avisar: (mensagem: string) => void,
): Promise<Set<string>> {
  const lidos = await Promise.all(
    [...new Set(buffets)]
      // a loja Regra 3 recebe como as outras (decisão 6.4 da dona, 12/11/2026); a biblioteca, nunca
      .filter((buffetId) => buffetId !== FONTE_DOS_MODELOS)
      .map(async (buffetId) => {
        try {
          const exec = fonte.abrir(buffetId);
          await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVES_DO_CATALOGO.produtos, CHAVES_DO_CATALOGO.receitas]);
          return (await exec.executar(async (_repos, arm) => temACopia(arm, paraOBuffet(catalogo, buffetId), item, id))) ? buffetId : undefined;
        } catch (erro) {
          avisar(`Avisar os buffets: o buffet ${buffetId} ficou de fora (não foi possível ler): ${erro instanceof Error ? erro.message : String(erro)}`);
          return undefined;
        }
      }),
  );
  return new Set(lidos.filter((b): b is string => b !== undefined));
}

/**
 * O ADM do Regra 3 avisa a mudança de um produto ou de uma receita: o aviso vai só aos buffets (entre `buffets`, menos o
 * Regra 3; a rota passa só os ativos) que têm a cópia do item agora; sem nenhum, nada é enviado. Os buffets são lidos ao
 * mesmo tempo; um que não se deixa ler fica de fora (`avisar` registra) e não impede os outros. Devolve a quantos foi.
 */
export async function avisarOsBuffets(
  fonte: FonteDeDados,
  buffets: readonly string[],
  pedido: { item: ItemDoAviso; id: string; recado?: string },
  avisar: (mensagem: string) => void = (m) => console.warn(m),
) {
  const catalogo = await lerCatalogoDoRegra3(fonte);
  const { nome } = itemDoRegra3(catalogo, pedido.item, pedido.id);
  const comCopia = await buffetsComACopia(fonte, catalogo, buffets, pedido.item, pedido.id, avisar);
  const para = [...new Set(buffets)].filter((b) => comCopia.has(b));
  if (!para.length) return { buffets: 0 };
  const recado = (pedido.recado ?? '').trim().slice(0, MAXIMO_DO_RECADO);
  const acao: AcaoDeAtualizarModelo = { tipo: 'atualizar-modelo', item: pedido.item, id: pedido.id, nome };
  await enviarAviso(fonte, {
    tipo: TIPO_DO_AVISO_DE_MODELO,
    titulo: pedido.item === 'produto' ? `Produto atualizado no Festa salva: ${emFrase(nome)}` : `Receita atualizada no Festa salva: ${emFrase(nome)}`,
    texto: recado ? `${TEXTO_DO_AVISO_DE_MODELO}\n\n${recado}` : TEXTO_DO_AVISO_DE_MODELO,
    para,
    acao: { ...acao },
  });
  return { buffets: para.length };
}

/**
 * As receitas do Regra 3 dentro das do buffet: a cópia que o buffet já tem (pela origem) recebe o conteúdo do Regra 3 e
 * fica com o id dela e a marca "copiada sozinha"; a que falta entra como na cópia. Os insumos pela regra de sempre
 * (`juntarInsumos`: o de mesmo nome é o do buffet, com o saldo e o preço dele; o novo entra com saldo zero e a marca).
 */
function receitasAtualizadas(catalogo: CatalogoLido, doRegra3: Receita[], receitas: Receita[], insumos: Insumo[], copiaDoProduto?: string) {
  const { idDoInsumo, insumosNovos } = juntarInsumos(receitasIniciais(catalogo, doRegra3).insumos, insumos);
  const lista = [...receitas];
  const idDaReceita = new Map<string, string>();
  const usados = new Set(receitas.map((r) => r.id));
  for (const r of doRegra3) {
    const { copiadaSozinha: _c, origemNoRegra3: _o, ...conteudo } = comInsumosDoBuffet(r, idDoInsumo);
    // a receita ligada ao produto, sem a marca e com o id da do Regra 3, é a cópia (a cópia antiga de "Novo buffet")
    const ligada = copiaDoProduto === r.id && !catalogo.soComMarca ? lista.findIndex((x) => x.id === r.id && x.origemNoRegra3 === undefined) : -1;
    const i = ligada >= 0 ? ligada : lista.findIndex((x) => origemParaAtualizar(x, catalogo) === r.id);
    if (i >= 0) {
      const copia = lista[i];
      lista[i] = { ...conteudo, id: copia.id, origemNoRegra3: r.id, ...(copia.copiadaSozinha && { copiadaSozinha: true }) };
      idDaReceita.set(r.id, copia.id);
      continue;
    }
    const id = idLivre(r.id, usados);
    usados.add(id);
    lista.push({ ...conteudo, id, origemNoRegra3: r.id });
    idDaReceita.set(r.id, id);
  }
  return { receitas: lista, insumosNovos, idDaReceita };
}

/**
 * O que a cópia do produto no buffet mantém ao atualizar (escolha nossa, para a dona conferir): o preço de venda dele
 * (o modo, o preço digitado, o % de venda e a unidade em que vende), a vitrine (à venda, esgotado, fora da vitrine) e a
 * categoria em que ele organizou a vitrine. O resto vem do Regra 3.
 */
const MANTIDOS_DO_BUFFET = ['categoria', 'disponibilidade', 'ativo', 'modoDePreco', 'precoInformado', 'percentualVenda', 'unidadeDeVenda'] as const satisfies readonly (keyof Produto)[];

function produtoAtualizado(doRegra3: Produto, copia: Produto, receitaId: string): Produto {
  const mantidos = new Set<string>(MANTIDOS_DO_BUFFET);
  const conteudo = Object.fromEntries(Object.entries(doRegra3).filter(([k]) => !mantidos.has(k) && k !== 'id' && k !== 'origemNoRegra3'));
  const doBuffet = Object.fromEntries(MANTIDOS_DO_BUFFET.flatMap((k) => (copia[k] === undefined ? [] : [[k, copia[k]]])));
  return { ...conteudo, ...doBuffet, id: copia.id, origemNoRegra3: doRegra3.id, receitaId } as Produto;
}

/**
 * "Atualizar com a versão do Festa salva": o buffet troca a cópia dele do item do aviso pela versão atual do Regra 3. O
 * servidor confere que o aviso é para este buffet e tem o que atualizar (`MENSAGEM_AVISO_SEM_ATUALIZACAO`) e que o buffet
 * ainda tem a cópia (`MENSAGEM_SEM_A_COPIA`). Produto: os campos do Regra 3 (menos `MANTIDOS_DO_BUFFET`), a receita dele
 * (e os insumos, com saldo zero os novos), a embalagem que faltar, as fotos e os vídeos (os antigos saem, se nenhum outro
 * produto usa). Receita: a receita e os itens dela. Tudo numa gravação só, com a marca de "Atualizado" (e lido) no aviso.
 * Aplicar de novo só torna a copiar a versão do Regra 3 (nada se repete).
 */
export async function atualizarComORegra3(fonte: FonteDeDados, buffetId: string, avisoId: string) {
  recusarRegra3(buffetId);
  const avisos = await avisosDoBuffet(fonte, buffetId);
  const aviso = avisos.find((a) => a.id === avisoId);
  if (!aviso?.para?.includes(buffetId) || !ehAcaoDeAtualizarModelo(aviso.acao)) throw new Error(MENSAGEM_AVISO_SEM_ATUALIZACAO);
  const { item, id } = aviso.acao;
  const catalogo = paraOBuffet(await lerCatalogoDoRegra3(fonte), buffetId);
  const { produto: doRegra3, receita: receitaDoRegra3 } = itemDoRegra3(catalogo, item, id);
  const embalagemDoRegra3 = doRegra3 && catalogo.embalagens.find((e) => e.id === doRegra3.embalagemId);
  const arquivos = await lerArquivosDoRegra3(fonte, doRegra3 ? [...arquivosDoProduto(doRegra3), ...(embalagemDoRegra3 ? [chaveDaImagemDaEmbalagem(embalagemDoRegra3.id)] : [])] : []);
  const exec = fonte.abrir(buffetId);
  await exec.precarregar([...CHAVES_DO_BUFFET, CHAVE_DA_CAIXA_DO_BUFFET]);
  await exec.executar(async (repos, arm) => {
    if (!temACopia(arm, catalogo, item, id)) throw new Error(MENSAGEM_SEM_A_COPIA);
    const receitas = lerLista<Receita>(arm, CHAVES_DO_CATALOGO.receitas) ?? [];
    const insumos = await repos.insumos.listar();
    const produtos = produtosGuardados(arm);
    const copia = doRegra3 && produtos.find((p) => origemDoProduto(p, catalogo) === id);
    const atualizadas = receitasAtualizadas(catalogo, [receitaDoRegra3], receitas, insumos, copia?.receitaId);

    if (doRegra3 && copia) {
      const novo = produtoAtualizado(doRegra3, copia, atualizadas.idDaReceita.get(receitaDoRegra3.id)!);
      const lista = produtos.map((p) => (p === copia ? novo : p));
      // a embalagem do Regra 3 que o buffet ainda não tem entra (com a imagem)
      const embalagens = lerLista<Embalagem>(arm, CHAVES_DO_CATALOGO.embalagens) ?? [];
      const embalagemNova = embalagemDoRegra3 && !embalagens.some((e) => e.id === embalagemDoRegra3.id) ? embalagemDoRegra3 : undefined;
      // os arquivos antes das listas que apontam para eles, só os que o buffet ainda não tem (enviar de novo um arquivo que
      // já está lá o apagaria se a gravação perdesse um conflito); os da cópia antiga saem se nenhum outro produto usa
      const jaTem = new Set(produtos.flatMap(arquivosDoProduto));
      const aCopiar = new Set([...arquivosDoProduto(novo).filter((c) => !jaTem.has(c)), ...(embalagemNova ? [chaveDaImagemDaEmbalagem(embalagemNova.id)] : [])]);
      for (const [chave, texto] of arquivos) if (aCopiar.has(chave)) arm.setItem(chave, texto);
      const emUso = new Set(lista.flatMap(arquivosDoProduto));
      for (const chave of arquivosDoProduto(copia)) if (!emUso.has(chave)) arm.removeItem(chave);
      arm.setItem(CHAVES_DO_CATALOGO.produtos, JSON.stringify(lista));
      if (embalagemNova) arm.setItem(CHAVES_DO_CATALOGO.embalagens, JSON.stringify([...embalagens, embalagemNova]));
      // a marca das descrições da semente: elas nunca entram nos produtos de outro buffet
      arm.setItem(CHAVES_DO_CATALOGO.descricoesSemeadas, 'true');
    }
    arm.setItem(CHAVES_DO_CATALOGO.receitas, JSON.stringify(atualizadas.receitas));
    if (atualizadas.insumosNovos.length) arm.setItem(CHAVES_DO_CATALOGO.insumos, JSON.stringify([...insumos, ...atualizadas.insumosNovos]));
    const caixa = caixaGuardada(arm.getItem(CHAVE_DA_CAIXA_DO_BUFFET));
    arm.setItem(CHAVE_DA_CAIXA_DO_BUFFET, JSON.stringify(comAtualizado(caixa, avisoId, idsNaCaixa(avisos, caixa))));
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// A central de avisos do Regra 3 (desenho `2026-11-09-central-de-avisos`). O ADM do Regra 3 vê as novidades dele (o
// registro, `@/dominio/novidades-do-regra3`) e as do sistema (`@/dominio/novidades-do-sistema`) e escolhe o que vai, para
// quais buffets e com qual mensagem ("Compartilhar"). O aviso vai com a lista dos buffets (`para`; os buffets nunca veem a
// lista). O produto ou a receita vão com a ação do item: o buffet que não tem copia ali mesmo (`copiarDoAviso`, as regras
// de Nossos modelos: o produto sempre com a receita) e o que já tem atualiza (`atualizarComORegra3`). Nada entra num buffet
// sem o clique dele. A receita compartilhada passa a ser oferecida (decisão da dona).

export const MENSAGEM_SEM_DESTINATARIOS = 'Escolha pelo menos uma loja.';
export const MENSAGEM_NOVIDADE_DESCONHECIDA = 'Esta novidade não está mais na lista. Atualize a página.';
export const MENSAGEM_AVISO_SEM_MODELO = 'Este aviso não tem o que copiar para a sua loja.';
/** Proposta 10a: com "Todos", as lojas que já receberam ficam de fora; todas já receberam. */
export const MENSAGEM_JA_RECEBERAM = 'Todas as lojas já receberam este aviso. Para mandar de novo, escolha as lojas uma a uma.';
/** Proposta 10d: o produto que não aparece em Nossos modelos (fora da vitrine do Regra 3 ou sem receita) não é compartilhado. */
export const MENSAGEM_PRODUTO_FORA_DOS_MODELOS = `Este produto não está em "${NOME_DOS_MODELOS}": está fora da vitrine ou sem receita. Para compartilhar, coloque-o na vitrine e vincule uma receita.`;
/** O tipo do aviso de uma entrada das novidades do Regra 3 e o de uma novidade do sistema. */
export const TIPO_DA_NOVIDADE = 'novidade';
export const TIPO_DA_NOVIDADE_DO_SISTEMA = 'novidade-do-sistema';

/** Um buffet que pode receber (ativo e fora de exclusão; a rota passa a lista). */
export interface Destinatario {
  id: string;
  nome: string;
}

export interface NovidadesParaATela {
  entradas: NovidadeDoRegra3[];
  sistema: (NovidadeDoSistema & { compartilhado?: Compartilhamento })[];
}

/** O que se compartilha: uma entrada, uma novidade do sistema ou um produto ou uma receita de Nossos modelos ("Avisar os buffets"). */
export type OrigemDoCompartilhar = OrigemDaNovidade | { tipo: 'modelo'; item: ItemDoAviso; id: string };

const CHAVES_DAS_NOVIDADES = [...CHAVES_DE_QUEM_PEDE, CHAVE_DAS_NOVIDADES_DO_REGRA3];

/** As lojas de uma marca de compartilhado (a marca antiga, sem a lista: as do aviso dela). */
const recebidosDe = (marca: Compartilhamento | undefined, avisos: readonly AvisoDaPlataforma[]): string[] =>
  !marca ? [] : (marca.para ?? avisos.find((a) => a.id === marca.avisoId)?.para ?? []);

/**
 * Proposta 10a (10/11/2026): as lojas que já receberam o que vai ser compartilhado, para não mandar de novo sem querer.
 *  - a novidade do sistema e a entrada do registro: as lojas da marca dela;
 *  - a entrada de conteúdo (produto ou receita novos ou alterados) também conta o "Avisar os buffets" do mesmo item
 *    mandado depois da última mudança da entrada;
 *  - o "Avisar os buffets" (Nossos modelos) conta, no mesmo dia (de São Paulo) e depois da última mudança do item, os
 *    outros "Avisar os buffets" e as entradas de conteúdo do item compartilhadas.
 */
function jaReceberam(registro: RegistroDoRegra3, avisos: readonly AvisoDaPlataforma[], origem: OrigemDoCompartilhar, agora: string): Set<string> {
  const lojas = new Set<string>();
  const somar = (ids: readonly string[]) => ids.forEach((id) => lojas.add(id));
  const avisosDoModelo = (item: ItemDoAviso, id: string, desde: string) =>
    avisos.filter((a) => a.tipo === TIPO_DO_AVISO_DE_MODELO && ehAcaoDeAtualizarModelo(a.acao) && a.acao.item === item && a.acao.id === id && a.em >= desde);
  if (origem.tipo === 'sistema') somar(recebidosDe(registro.sistema[origem.id], avisos));
  else if (origem.tipo === 'registro') {
    const entrada = registro.entradas.find((e) => e.id === origem.id);
    if (!entrada) return lojas;
    somar(recebidosDe(entrada.compartilhado, avisos));
    if (ehDeConteudo(entrada.tipo) && entrada.item !== 'evento') avisosDoModelo(entrada.item, entrada.itemId, entrada.em).forEach((a) => somar(a.para ?? []));
  } else {
    const hoje = diaEmSaoPaulo(agora);
    const doItem = registro.entradas.filter((e) => e.item === origem.item && e.itemId === origem.id && ehDeConteudo(e.tipo));
    const ultimaMudanca = doItem.reduce((maior, e) => (e.em > maior ? e.em : maior), '');
    avisosDoModelo(origem.item, origem.id, ultimaMudanca)
      .filter((a) => diaEmSaoPaulo(a.em) === hoje)
      .forEach((a) => somar(a.para ?? []));
    doItem
      .filter((e) => e.compartilhado && e.compartilhado.em >= ultimaMudanca && diaEmSaoPaulo(e.compartilhado.em) === hoje)
      .forEach((e) => somar(recebidosDe(e.compartilhado, avisos)));
  }
  return lojas;
}

/** O item (produto ou receita) do que vai ser compartilhado; a entrada que não existe mais: `MENSAGEM_NOVIDADE_DESCONHECIDA`. */
function itemDaOrigem(registro: RegistroDoRegra3, origem: OrigemDoCompartilhar): { item: ItemDoAviso; id: string } | undefined {
  if (origem.tipo === 'sistema') {
    if (!NOVIDADES_DO_SISTEMA.some((n) => n.id === origem.id)) throw new Error(MENSAGEM_NOVIDADE_DESCONHECIDA);
    return undefined;
  }
  if (origem.tipo === 'modelo') return { item: origem.item, id: origem.id };
  const entrada = registro.entradas.find((e) => e.id === origem.id);
  if (!entrada) throw new Error(MENSAGEM_NOVIDADE_DESCONHECIDA);
  // o evento novo (11/11/2026) vai só como aviso: a loja vê o evento em Modelos festa salva
  if (entrada.item === 'evento') return undefined;
  return { item: entrada.item, id: entrada.itemId };
}

/**
 * O item que vai num aviso (proposta 10d): o produto precisa estar em Nossos modelos (na vitrine do Regra 3 e com a
 * receita, `oferecido`), senão `MENSAGEM_PRODUTO_FORA_DOS_MODELOS` (antes, o sem receita dizia "não existe mais").
 */
function itemParaCompartilhar(catalogo: CatalogoLido, item: ItemDoAviso, id: string) {
  if (item === 'produto') {
    const produto = catalogo.produtos.find((p) => p.id === id);
    if (produto && !oferecido(produto, catalogo)) throw new Error(MENSAGEM_PRODUTO_FORA_DOS_MODELOS);
  }
  return itemDoRegra3(catalogo, item, id);
}

async function registroDoRegra3(fonte: FonteDeDados) {
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar(CHAVES_DAS_NOVIDADES);
  return exec.executar(async (_repos, arm) => registroGuardado(arm.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)));
}

/**
 * A aba "Novidades do Regra 3": as entradas do registro e as novidades do sistema, com a marca de compartilhada. As que
 * a administradora excluiu (11/11/2026) não vêm (no registro, a entrada continua, para os avisos de "Atualizar").
 */
export async function lerNovidadesDoRegra3(fonte: FonteDeDados): Promise<NovidadesParaATela> {
  const registro = await registroDoRegra3(fonte);
  const excluidas = new Set(registro.excluidas ?? []);
  return {
    entradas: registro.entradas.filter((e) => !excluidas.has(e.id)),
    sistema: NOVIDADES_DO_SISTEMA.filter((n) => !excluidas.has(n.id)).map((n) => ({ ...n, ...(registro.sistema[n.id] && { compartilhado: registro.sistema[n.id] }) })),
  };
}

/**
 * "Excluir" uma novidade da lista (11/11/2026), do sistema ou do registro: fica só a marca no registro do Regra 3 (nada
 * é apagado) e ela sai da lista da administradora. Um id que não é de nenhuma: `MENSAGEM_NOVIDADE_DESCONHECIDA`.
 */
export async function excluirNovidade(fonte: FonteDeDados, id: string) {
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar(CHAVES_DAS_NOVIDADES);
  await exec.executar(async (_repos, arm) => {
    const registro = registroGuardado(arm.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3));
    if (!NOVIDADES_DO_SISTEMA.some((n) => n.id === id) && !registro.entradas.some((e) => e.id === id)) throw new Error(MENSAGEM_NOVIDADE_DESCONHECIDA);
    arm.setItem(CHAVE_DAS_NOVIDADES_DO_REGRA3, JSON.stringify(comNovidadeExcluida(registro, id)));
  });
}

/**
 * Os buffets da janela "Compartilhar" (os ativos, menos o Regra 3). Com a origem, cada um diz se já recebeu
 * (`jaRecebeu`, proposta 10a) e o produto fora de Nossos modelos recusa já aqui (proposta 10d: a janela diz por quê).
 * Com o item de Nossos modelos ("Avisar os buffets"), cada um diz também se tem a cópia (`temCopia`, para já vir marcado).
 */
export async function destinatarios(
  fonte: FonteDeDados,
  ativos: readonly Destinatario[],
  origem?: OrigemDoCompartilhar,
  avisar: (mensagem: string) => void = (m) => console.warn(m),
): Promise<(Destinatario & { temCopia?: boolean; jaRecebeu?: boolean })[]> {
  // a loja Regra 3 recebe como as outras (decisão 6.4 da dona, 12/11/2026)
  const lista = ativos.filter((b) => b.id !== FONTE_DOS_MODELOS).map(({ id, nome }) => ({ id, nome }));
  if (!origem) return lista;
  const registro = await registroDoRegra3(fonte);
  const item = itemDaOrigem(registro, origem);
  const ja = jaReceberam(registro, await avisosDaPlataforma(fonte), origem, new Date().toISOString());
  const comJa = lista.map((b) => ({ ...b, jaRecebeu: ja.has(b.id) }));
  if (!item) return comJa;
  const catalogo = await lerCatalogoDoRegra3(fonte);
  itemParaCompartilhar(catalogo, item.item, item.id);
  if (origem.tipo !== 'modelo') return comJa;
  const comCopia = await buffetsComACopia(fonte, catalogo, lista.map((b) => b.id), item.item, item.id, avisar);
  return comJa.map((b) => ({ ...b, temCopia: comCopia.has(b.id) }));
}

/**
 * "Compartilhar": o aviso vai aos buffets escolhidos (`'todos'`: todos os ativos agora; os ids que não estão entre os
 * ativos ficam de fora; nenhum: `MENSAGEM_SEM_DESTINATARIOS`), com o título e o texto da janela. A entrada ou a novidade do
 * sistema fica marcada ("Compartilhado em … com … buffets"); a receita passa a ser oferecida, na mesma gravação do aviso.
 * Devolve o aviso e a quantos foi.
 */
export async function compartilharNovidade(
  fonte: FonteDeDados,
  ativos: readonly Destinatario[],
  pedido: { origem: OrigemDoCompartilhar; para: 'todos' | readonly string[]; titulo: string; texto: string; anexos?: unknown },
): Promise<{ aviso: AvisoDaPlataforma; buffets: number }> {
  const podem = new Set(ativos.map((b) => b.id).filter((id) => id !== FONTE_DOS_MODELOS));
  const { origem } = pedido;
  const registroLido = await registroDoRegra3(fonte);
  const item = itemDaOrigem(registroLido, origem);
  const tipo = origem.tipo === 'sistema' ? TIPO_DA_NOVIDADE_DO_SISTEMA : origem.tipo === 'registro' ? TIPO_DA_NOVIDADE : TIPO_DO_AVISO_DE_MODELO;
  const acao: AcaoDeAtualizarModelo | undefined = item && { tipo: 'atualizar-modelo', ...item, nome: itemParaCompartilhar(await lerCatalogoDoRegra3(fonte), item.item, item.id).nome };
  // proposta 10a: com "Todos", quem já recebeu fica de fora; a loja escolhida uma a uma recebe (de propósito)
  const avisosLidos = await avisosDaPlataforma(fonte);
  const ja = jaReceberam(registroLido, avisosLidos, origem, new Date().toISOString());
  const para = pedido.para === 'todos' ? [...podem].filter((id) => !ja.has(id)) : [...new Set(pedido.para)].filter((id) => podem.has(id));
  if (!para.length) throw new Error(pedido.para === 'todos' && podem.size ? MENSAGEM_JA_RECEBERAM : MENSAGEM_SEM_DESTINATARIOS);
  // os anexos (11/11/2026): conferidos antes de tudo; os arquivos entram na mesma gravação do aviso
  const anexosDaTela = anexosPedidos(pedido.anexos);
  const aviso = novoAviso({
    tipo,
    titulo: pedido.titulo,
    texto: pedido.texto,
    para,
    ...(pedido.para === 'todos' && { paraTodos: true }),
    ...(acao && { acao: { ...acao } }),
  });
  const anterior = origem.tipo === 'sistema' ? registroLido.sistema[origem.id] : origem.tipo === 'registro' ? registroLido.entradas.find((e) => e.id === origem.id)?.compartilhado : undefined;
  const todasAsLojas = [...new Set([...recebidosDe(anterior, avisosLidos), ...para])];
  const marca: Compartilhamento = { em: aviso.em, buffets: todasAsLojas.length, avisoId: aviso.id, para: todasAsLojas };
  // desde 12/11/2026 as marcas ficam na biblioteca e o aviso no Regra 3 (onde ficam os avisos da plataforma e os anexos
  // enviados): três gravações, nesta ordem. 1. A receita passa a ser oferecida (nunca sai um aviso de uma receita que não
  // está oferecida); 2. o aviso (os anexos são conferidos aqui: uma recusa para tudo, só a receita fica oferecida);
  // 3. a entrada (ou a novidade do sistema) fica marcada como compartilhada.
  const naBiblioteca = async (mudar: (arm: Storage) => void) => {
    const marcas = fonte.abrir(FONTE_DOS_MODELOS);
    await marcas.precarregar([...CHAVES_DAS_NOVIDADES, CHAVE_RECEITAS_OFERECIDAS]);
    await marcas.executar(async (_repos, arm) => mudar(arm));
  };
  if (item?.item === 'receita')
    await naBiblioteca((arm) => {
      const oferecidas = lerLista<string>(arm, CHAVE_RECEITAS_OFERECIDAS) ?? [];
      if (!oferecidas.includes(item.id)) arm.setItem(CHAVE_RECEITAS_OFERECIDAS, JSON.stringify([...oferecidas, item.id]));
    });
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVE_DOS_AVISOS_DA_PLATAFORMA, ...chavesDosEnvios(anexosDaTela)]);
  const gravado = await exec.executar(async (_repos, arm) => {
    const comAnexos = comOsAnexos(aviso, guardarAnexos(arm, anexosDaTela));
    guardarAviso(arm, comAnexos);
    return comAnexos;
  });
  if (origem.tipo !== 'modelo')
    await naBiblioteca((arm) => {
      const registro = registroGuardado(arm.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3));
      arm.setItem(CHAVE_DAS_NOVIDADES_DO_REGRA3, JSON.stringify(comCompartilhamento(registro, origem, marca)));
    });
  return { aviso: gravado, buffets: para.length };
}

/**
 * "Copiar para o meu buffet" no aviso: o servidor confere que o aviso é para este buffet e traz um item
 * (`MENSAGEM_AVISO_SEM_MODELO`) e copia pelas regras de Nossos modelos (o produto com a receita, `importarDoRegra3`; a
 * receita sozinha, `copiarReceitasDoRegra3`). O que o buffet já tem não duplica.
 */
export async function copiarDoAviso(fonte: FonteDeDados, buffetId: string, avisoId: string) {
  recusarRegra3(buffetId);
  const aviso = (await avisosDoBuffet(fonte, buffetId)).find((a) => a.id === avisoId);
  if (!aviso?.para?.includes(buffetId) || !ehAcaoDeAtualizarModelo(aviso.acao)) throw new Error(MENSAGEM_AVISO_SEM_MODELO);
  if (aviso.acao.item === 'produto') await importarDoRegra3(fonte, buffetId, [aviso.acao.id]);
  else await copiarReceitasDoRegra3(fonte, buffetId, [aviso.acao.id]);
}

/** Os enviados como o Regra 3 vê: com os nomes dos buffets de destino (os que não existem mais ficam de fora). */
export function comDestinatarios(avisos: readonly AvisoDaPlataforma[], buffets: readonly Destinatario[]) {
  const nomes = new Map(buffets.map((b) => [b.id, b.nome]));
  return avisos.map((a) => (a.para ? { ...a, destinatarios: a.para.flatMap((id) => nomes.get(id) ?? []) } : a));
}

// ---------------------------------------------------------------------------------------------------------------------
// Abrir produtos e receitas ao clicar (pedido da dona de 11/11/2026): a loja vê, só para ler, o produto e a receita do
// Festa salva que ainda não copiou, inteiros. Só o que o Regra 3 oferece (o produto da vitrine dele com a receita; a receita
// marcada "Oferecer"); nunca custo, preço de compra, margem nem embalagem do Regra 3. As fotos e os vídeos saem por uma
// rota própria, só os do produto pedido.

function paraVerDaReceita(r: Receita, catalogo: CatalogoLido, preparos: readonly { id: string; nome: string }[]): ReceitaParaVer {
  const base: ReceitaParaVer = {
    id: r.id,
    titulo: r.titulo,
    categoria: r.categoria,
    ...(r.descricao?.trim() && { descricao: r.descricao }),
    ...(r.rendimento && { rendimento: { quantidade: r.rendimento.quantidade, unidade: r.rendimento.unidade } }),
  };
  if (ehReceitaNova(r)) {
    const nomeDo = (tipo: 'insumo' | 'preparo', id: string) =>
      tipo === 'insumo' ? (catalogo.insumos.find((i) => i.id === id)?.nome ?? 'Insumo') : (preparos.find((p) => p.id === id)?.nome ?? 'Preparo pronto');
    return {
      ...base,
      ingredientes: (r.componentes ?? []).map((c) => ({ nome: nomeDo(c.tipo, c.id), quantidade: c.quantidade, unidade: c.unidade, ...(c.descricao?.trim() && { descricao: c.descricao }) })),
      passos: r.passos ?? [],
    };
  }
  return {
    ...base,
    preparos: r.blocos.map((b) => ({
      nome: b.nome,
      meta: Object.entries(b.meta ?? {})
        .filter(([, valor]) => typeof valor === 'string' && valor.trim())
        .map(([nome, valor]) => ({ nome, valor })),
      ingredientes: b.ingredientes.map(([nome, quantidade, unidade]) => ({ nome, quantidade, unidade })),
      passos: b.passos ?? [],
      observacoes: b.observacoes ?? [],
    })),
  };
}

/** O produto do Festa salva inteiro, só para ler (só o oferecido; os outros recusam com `MENSAGEM_PRODUTO_DESCONHECIDO`). */
export async function produtoParaVer(fonte: FonteDeDados, buffetId: string, id: string): Promise<ProdutoParaVer> {
  recusarRegra3(buffetId);
  const catalogo = await lerCatalogoDoRegra3(fonte);
  const p = catalogo.produtos.find((x) => x.id === id);
  if (!p || !oferecido(p, catalogo)) throw new Error(MENSAGEM_PRODUTO_DESCONHECIDO);
  const { precos, preparos } = await precosDoRegra3(fonte);
  const receita = catalogo.receitas.find((r) => r.id === p.receitaId);
  const arquivo = (m: { id: string; tipo: string }) => ({ id: m.id, tipo: m.tipo });
  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    ...(p.descricao?.trim() && { descricao: p.descricao }),
    ...(p.pesoOuQuantidade?.trim() && { pesoOuQuantidade: p.pesoOuQuantidade }),
    ...(p.servePessoas !== undefined && { servePessoas: p.servePessoas }),
    unidadeDeVenda: unidadeDeVendaDe(p),
    preco: precoDaVitrine(p, catalogo.receitas, precos, catalogo.embalagens, { insumos: catalogo.insumos, preparos }),
    fotos: (p.fotos ?? []).map(arquivo),
    videos: [...(p.videos ?? []), ...(p.video ? [p.video] : [])].map(arquivo),
    ...(p.videoExterno && { videoExterno: p.videoExterno }),
    ...(receita && { receita: paraVerDaReceita(receita, catalogo, preparos) }),
  };
}

/** A receita do Festa salva inteira, só para ler (só a oferecida; as outras recusam com `MENSAGEM_RECEITA_DESCONHECIDA`). */
export async function receitaParaVer(fonte: FonteDeDados, buffetId: string, id: string): Promise<ReceitaParaVer> {
  recusarRegra3(buffetId);
  const catalogo = await lerCatalogoDoRegra3(fonte);
  const r = catalogo.receitasOferecidas.includes(id) ? catalogo.receitas.find((x) => x.id === id) : undefined;
  if (!r) throw new Error(MENSAGEM_RECEITA_DESCONHECIDA);
  return paraVerDaReceita(r, catalogo, (await precosDoRegra3(fonte)).preparos);
}

/**
 * A chave de uma foto ou de um vídeo do produto do Festa salva, só se o produto é oferecido e o arquivo é dele (a foto,
 * a miniatura ou o vídeo); fora disso, `undefined`. `texto`: o arquivo guardado (na fonte com Storage, a rota manda o
 * endereço assinado e não lê).
 */
export async function arquivoDoModelo(fonte: FonteDeDados, produtoId: string, midiaId: string): Promise<{ chave: string; ler(): Promise<string | null> } | undefined> {
  const catalogo = await lerCatalogoDoRegra3(fonte);
  const p = catalogo.produtos.find((x) => x.id === produtoId);
  if (!p || !oferecido(p, catalogo)) return undefined;
  const ids = new Set(midiasDoProduto(p).flatMap((m) => [m.id, ...(m.miniatura ? [m.miniatura] : [])]));
  if (!ids.has(midiaId)) return undefined;
  const chave = PREFIXO_DAS_MIDIAS + midiaId;
  return { chave, ler: async () => (await lerArquivosDoRegra3(fonte, [chave])).get(chave) ?? null };
}
