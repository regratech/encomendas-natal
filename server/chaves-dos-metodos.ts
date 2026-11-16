/**
 * Hospedagem na Vercel (16/10/2026): as chaves que cada chamada da API lê ou grava, para a fonte sem estado ler todas
 * de uma vez antes de rodar (uma ida só ao banco). Uma chave esquecida aqui não quebra nada (a chamada lê o que faltou e
 * roda de novo, mais devagar, e o log avisa), mas o projeto de testes `sem-estado` roda todos os testes da API com a
 * conferência estrita: uma chave de DADOS lida fora do previsto derruba o teste. Os ARQUIVOS (comprovantes, imagens das
 * embalagens) dependem dos dados (o id de cada pedido ou embalagem) e são lidos depois, todos juntos.
 *
 * O mapa saiu de rodar os testes da API registrando as chaves de cada método (`testes/preparar-sem-estado.ts`, com
 * `ENCOMENDAS_APRENDER_CHAVES`); um método novo nas regras entra aqui do mesmo jeito.
 */
import { CHAVE_DAS_NOTIFICACOES } from '@/dados/repositorios';
import { CHAVE_DA_CAIXA_DO_BUFFET } from '@/dominio/caixa-de-entrada';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3 } from '@/dominio/novidades-do-regra3';

const k = (...nomes: string[]) => nomes.map((n) => `encomendas:${n}`);

/**
 * Lidas ao abrir os repositórios: a marca das descrições da semente e, enquanto ela não existe, os produtos (poucos e
 * pequenos; vão sempre, para não custar outra ida ao banco).
 */
export const CHAVES_DE_QUEM_PEDE: readonly string[] = k('descricoes-semeadas', 'produtos');
/** Para conferir quem pede: a sessão da equipe (cadastro ativo) e a do cliente (conta existe). */
export const CHAVES_DA_EQUIPE: readonly string[] = k('equipe', 'entregadores');
export const CHAVES_DO_CLIENTE: readonly string[] = k('contas');

const NOTIFICACOES = CHAVE_DAS_NOTIFICACOES;
/** A caixa de entrada do buffet (09/11/2026): a encomenda nova e o produto que esgotou entram nela. */
const CAIXA = CHAVE_DA_CAIXA_DO_BUFFET;
/** As novidades do Regra 3 (central de avisos, 09/11/2026): o produto e a receita criados ou mudados entram nelas (só no Regra 3). */
const NOVIDADES = CHAVE_DAS_NOVIDADES_DO_REGRA3;

/** O cadastro com custos (insumos com preços antigos, receitas e preparos). */
const CADASTRO = k('insumos', 'precos-ingredientes', 'receitas', 'preparos');
/** A cozinha (tarefas, comandas): o cadastro, os pedidos e as tarefas. */
const COZINHA = [...CADASTRO, ...k('pedidos', 'tarefas-de-producao', 'equipe-da-cozinha')];

/** As chaves de cada método, por grupo dos repositórios. */
const POR_GRUPO: Record<string, Record<string, readonly string[]>> = {
  compras: {
    adicionar: [...CADASTRO, ...k('lista-de-compras', 'producao-faltas')],
    adicionarFaltasDaReceita: [...CADASTRO, ...k('lista-de-compras')],
    adicionarManual: k('lista-de-compras'),
    apagarComprado: k('lista-de-compras', 'producao-faltas'),
    comprar: k('lista-de-compras'),
    definirQuantidade: k('lista-de-compras'),
    definirTotal: k('lista-de-compras'),
    gerarDoPax: [...CADASTRO, ...k('lista-de-compras')],
    desfazerCompra: k('lista-de-compras', 'producao-faltas'),
    faltas: k('producao-faltas'),
    limparComprados: k('lista-de-compras', 'producao-faltas'),
    listar: k('lista-de-compras'),
    registrarEntrada: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes')],
    remover: k('lista-de-compras', 'producao-faltas'),
    removerOrigem: k('lista-de-compras', 'producao-faltas'),
    verificarEstoque: [...CADASTRO, ...k('lista-de-compras')],
  },
  // as categorias da vitrine (04/11/2026): renomear e excluir movendo trocam o nome nos produtos e nas receitas
  categorias: {
    criar: k('categorias'),
    definirIcone: k('categorias', 'icones-das-categorias'),
    excluir: k('categorias', 'produtos', 'receitas', 'icones-das-categorias'),
    icones: k('categorias', 'icones-das-categorias'),
    listar: k('categorias'),
    mover: k('categorias'),
    renomear: k('categorias', 'produtos', 'receitas', 'icones-das-categorias'),
  },
  configuracao: {
    obter: k('configuracao', 'agenda'),
    // os destaques de "Todas" (12/11/2026) são conferidos nos produtos
    salvar: k('configuracao', 'produtos'),
  },
  contas: {
    criar: k('contas'),
    entrar: k('contas'),
    obter: k('contas'),
    salvar: k('contas'),
  },
  // as avaliações dos pedidos (12/11/2026): guardadas no próprio pedido
  avaliacoes: {
    // a chave das avaliações (13/11/2026) fica na configuração da loja
    avaliar: k('pedidos', 'configuracao'),
    daLoja: k('pedidos', 'configuracao'),
    esconder: k('pedidos'),
    listar: k('pedidos'),
    responder: k('pedidos'),
  },
  // os cupons de desconto (04/11/2026)
  cupons: {
    conferir: k('cupons'),
    listar: k('cupons'),
    salvar: k('cupons'),
  },
  contatoDoBuffet: {
    obter: k('contato-do-buffet'),
    salvar: k('contato-do-buffet'),
  },
  embalagens: {
    // excluir (16/11/2026): a embalagem que um produto da loja usa fica
    excluir: k('embalagens', 'produtos'),
    listar: k('embalagens'),
    salvar: k('embalagens'),
  },
  entregador: {
    marcarComoEntregue: [...k('entregadores', 'equipe', 'pedidos', 'configuracao'), NOTIFICACOES],
    painel: k('configuracao', 'conjuntos-de-cores', 'contato-do-buffet', 'entregadores', 'equipe', 'identidade-visual', 'pedidos'),
  },
  entregadores: {
    listar: k('entregadores', 'equipe'),
    salvar: k('entregadores', 'equipe'),
  },
  equipeDaCozinha: {
    listar: k('equipe-da-cozinha'),
    salvar: k('equipe-da-cozinha'),
  },
  estoque: {
    conferir: [...CADASTRO, ...k('movimentacoes')],
    // o Inventário (03/11/2026): as mesmas de `lancar`, que ele aplica numa passada só
    inventario: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes')],
    lancar: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes')],
    movimentacoes: k('movimentacoes'),
  },
  fornecedores: {
    garantir: k('fornecedores'),
    listar: k('fornecedores'),
  },
  frete: {
    calcular: k('frete', 'configuracao', 'agenda'),
    ligado: k('frete'),
    obter: k('frete'),
    salvar: k('frete'),
  },
  identidade: {
    obter: k('identidade-visual', 'conjuntos-de-cores'),
    removerConjunto: k('identidade-visual', 'conjuntos-de-cores'),
    salvar: k('identidade-visual', 'conjuntos-de-cores'),
    salvarConjunto: k('identidade-visual', 'conjuntos-de-cores'),
  },
  // a importação da planilha padrão (26/10/2026)
  importacao: {
    aplicarEstoque: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes')],
    aplicarInsumos: [...CADASTRO, ...k('lista-de-compras')],
    // a categoria do produto e a da receita são conferidas na lista do buffet (04/11/2026)
    aplicarProdutos: [...k('receitas', 'categorias'), CAIXA, NOVIDADES],
    aplicarReceitas: [...CADASTRO, ...k('categorias'), NOVIDADES],
  },
  insumos: {
    aplicarPrecosDeBase: [...CADASTRO, ...k('lista-de-compras', 'insumos-excluidos')],
    definirAtivo: [...CADASTRO, ...k('lista-de-compras')],
    excluir: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes', 'tarefas-de-producao', 'insumos-excluidos')],
    listar: CADASTRO,
    registrarDaPlanilha: [...CADASTRO, ...k('lista-de-compras', 'insumos-excluidos')],
    salvar: [...CADASTRO, ...k('lista-de-compras')],
    usos: [...CADASTRO, ...k('lista-de-compras', 'movimentacoes', 'tarefas-de-producao')],
  },
  notificacoes: {
    doPedido: [NOTIFICACOES],
    servico: [],
    listar: [NOTIFICACOES],
  },
  pedidos: {
    apagar: k('pedidos'),
    atribuirEntrega: k('entregadores', 'equipe', 'pedidos', 'veiculos'),
    // os cupons: cancelar devolve o uso e reabrir conta de novo (04/11/2026)
    cancelar: [...k('pedidos', 'configuracao', 'cupons'), NOTIFICACOES, CAIXA],
    criar: [...COZINHA, ...k('configuracao', 'agenda', 'cupons', 'embalagens', 'frete', 'movimentacoes', 'ultimo-numero'), CAIXA],
    // o pedido de teste (12/11/2026): o mesmo caminho de criar
    criarDeTeste: [...COZINHA, ...k('configuracao', 'agenda', 'cupons', 'embalagens', 'frete', 'movimentacoes', 'ultimo-numero'), CAIXA],
    daConta: k('pedidos'),
    excluir: k('pedidos'),
    listar: k('pedidos'),
    mudarEmLote: [...k('pedidos', 'configuracao'), NOTIFICACOES],
    obter: k('pedidos'),
    reabrir: [...k('pedidos', 'configuracao', 'cupons'), NOTIFICACOES],
    restaurar: k('pedidos'),
    salvar: [...k('pedidos', 'configuracao'), NOTIFICACOES],
  },
  planosDeEvento: {
    listar: k('planos-de-evento'),
  },
  precos: {
    definir: CADASTRO,
    obter: CADASTRO,
  },
  preparos: {
    definirAtivo: COZINHA,
    excluir: [...COZINHA, ...k('movimentacoes')],
    listar: [...COZINHA, ...k('movimentacoes')],
    produzir: [...COZINHA, ...k('movimentacoes', 'lista-de-compras')],
    salvar: CADASTRO,
  },
  produtos: {
    // a categoria do produto é conferida na lista do buffet (04/11/2026)
    criar: [...k('produtos', 'categorias'), NOVIDADES],
    listar: [...COZINHA, ...k('produtos', 'embalagens', 'movimentacoes')],
    midia: [],
    salvar: [...k('produtos', 'categorias'), CAIXA, NOVIDADES],
  },
  receitas: {
    criar: [...CADASTRO, NOVIDADES],
    // a receita em uso não sai: os produtos, os preparos prontos e as tarefas da cozinha que apontam para ela
    excluir: k('receitas', 'produtos', 'preparos', 'tarefas-de-producao'),
    listar: k('receitas'),
    salvar: [...CADASTRO, NOVIDADES],
  },
  tarefas: {
    cancelar: [...COZINHA, ...k('responsaveis-das-etapas', 'movimentacoes')],
    comecarEtapa: [...COZINHA, ...k('responsaveis-das-etapas', 'movimentacoes')],
    concluirEtapa: [...COZINHA, ...k('responsaveis-das-etapas', 'movimentacoes', 'configuracao'), NOTIFICACOES],
    liberar: [...COZINHA, ...k('responsaveis-das-etapas')],
    recolher: [...COZINHA, ...k('responsaveis-das-etapas')],
    atribuir: k('tarefas-de-producao', 'equipe-da-cozinha'),
    atribuirEtapa: [...COZINHA, ...k('responsaveis-das-etapas')],
    comandas: [...COZINHA, ...k('responsaveis-das-etapas')],
    concluir: [...COZINHA, ...k('configuracao', 'notificacoes', 'movimentacoes')],
    concluirComanda: [...COZINHA, ...k('responsaveis-das-etapas', 'movimentacoes', 'configuracao'), NOTIFICACOES],
    iniciar: [...COZINHA, ...k('movimentacoes')],
    listar: COZINHA,
    planejar: COZINHA,
  },
  usuarios: {
    entrar: k('equipe'),
    listar: k('equipe'),
    obter: k('equipe'),
    salvar: k('equipe'),
  },
  veiculos: {
    listar: k('veiculos'),
    remover: k('veiculos'),
    salvar: k('veiculos'),
  },
};

/** Os métodos que têm chaves previstas (o teste confere que todo método da API está aqui). */
export const METODOS_PREVISTOS: readonly string[] = Object.entries(POR_GRUPO).flatMap(([g, metodos]) => Object.keys(metodos).map((m) => `${g}.${m}`));

/**
 * As chaves previstas para `grupo.metodo`. Os arquivos não entram: no servidor as
 * respostas levam só o endereço deles (`/api/midia/...`); só as imagens das embalagens são lidas, para saber se existem.
 */
export function chavesPrevistas(grupo: string, metodo: string, _args: unknown[]): string[] {
  const doGrupo = Object.hasOwn(POR_GRUPO, grupo) ? POR_GRUPO[grupo] : undefined;
  return [...(doGrupo && Object.hasOwn(doGrupo, metodo) ? doGrupo[metodo] : [])];
}
