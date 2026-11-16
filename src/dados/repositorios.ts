import { resumoDaSenha } from '@/autenticacao/senha';
import { normalizarNome, type TabelaDePrecos } from '@/dominio/custos';
import {
  adicionarNaLista,
  chaveDoIngrediente,
  apagarComprado,
  desfazerCompra,
  limparComprados,
  partesApagadas,
  marcarComoComprado,
  migrarFaltas,
  migrarLista,
  porFalta,
  tirarFalta,
  tirarFaltasDoItem,
  tirarItem,
  tirarOrigem,
  adicionarManual,
  aguardandoEntrada,
  chaveDaEntrada,
  definirQuantidade,
  definirTotal,
  esperaEntrada,
  marcarEntrada,
  ORIGEM_ESTOQUE,
  origemDaProducao,
  origemDaReceita,
  origemDoPax,
  tipoDaOrigem,
  tirarAutomaticosDoItem,
  verificarEstoqueNaLista,
  verificarInsumoNaLista,
  type FaltasDaProducao,
  type ItemDaLista,
  type OrigemDaCompra,
} from '@/dominio/compras';
import { enderecoDoTextoAntigo, ENDERECO_VAZIO, formatarEndereco, type DadosPessoais, type Endereco } from '@/dominio/contas';
import { ErroDeAcesso } from '@/dominio/erros';
import { linkDoFornecedorConferido, MENSAGEM_LINK_DO_FORNECEDOR } from '@/dominio/biblioteca';
import { avaliacoesLigadasDe } from '@/dominio/avaliacoes';
import { criarRepositoriosDeAvaliacoes, type RepositoriosDeAvaliacoes } from './repositorios-avaliacoes';
import {
  aplicarMovimentacao,
  MENSAGEM_CONTADO_IGUAL,
  MENSAGEM_SEM_RESPONSAVEL,
  MENSAGEM_PREPARO_EM_USO,
  saldoPelasMovimentacoes,
  usosDoPreparo,
  validarPreparo,
  type AlvoDoEstoque,
  type DadosDoPreparo,
  type Movimentacao,
  type NovaMovimentacao,
  type Preparo,
  type PreparoComCusto,
} from '@/dominio/estoque';
import { comPassosSeparados, comPassosLimpos, custoDoPreparo, ehReceitaNova, faltasDaReceita, mensagemDaReceitaEmUso, usosDaReceita, validarCategoriaDaReceita, validarReceita, type Cadastro, type FaltaDaReceita } from '@/dominio/fichas';
import { listaComOEvento, type PlanoDeEvento } from '@/dominio/evento';
import { chaveDaLinhaDoInventario, movimentacaoDoInventario, type LinhaDoInventario } from '@/dominio/inventario';
import {
  chaveDaBaixaDaProducao,
  custoMedio,
  demandaDosPreparos,
  ondeOPreparoEUsado,
  origemDaProducaoDoPreparo,
  planejarProducao,
  rendimentoDoPreparo,
  resumoDoPreparo,
  type DadosDaProducao,
} from '@/dominio/preparos';
import {
  aplicarPrecosDeBase,
  registrarItensDaPlanilha,
  type ItemDaPlanilha,
  type PrecoDeBaseDoArquivo,
  type RelatorioDoRegistro,
  type RelatorioDosPrecosDeBase,
} from '@/dominio/insumos-da-planilha';
import {
  aplicarPrecosAntigos,
  atualizarInsumo,
  chaveDoInsumo,
  chavesDoInsumo,
  comAvisoAtual,
  converter,
  criarId,
  insumoAtivo,
  insumoPeloNome,
  insumosDasReceitas,
  mesmaGrandeza,
  insumoSemUso,
  novoInsumo,
  precoPorUnidade,
  semOsNaoUsados,
  tabelaDePrecosDosInsumos,
  validarInsumo,
  MENSAGEM_INSUMO_EM_USO,
  MENSAGEM_UNIDADE_COM_MOVIMENTACAO,
  usosDoInsumo,
  type DadosDoInsumo,
  type Insumo,
  type Unidade,
} from '@/dominio/insumos';
import {
  MAXIMO_DAS_OBSERVACOES,
  MENSAGEM_AGUARDANDO_CONFIRMACAO,
  MENSAGEM_OBSERVACAO_LONGA,
  MENSAGEM_PEDIDO_CANCELADO,
  MENSAGEM_PEDIDO_NAO_ENCONTRADO,
  MENSAGEM_RETIRADA_SEM_ENTREGADOR,
  cancelarPedido,
  ehRetirada,
  mudarSituacao,
  observacoesLimpas,
  prontoPelaProducao,
  reabrirPedido,
  podeMudarEntrega,
  PRIMEIRO_NUMERO_DE_PEDIDO,
  proximoNumeroDoPedido,
  situacaoValida,
  totais,
  type MudancaEmLote,
  type NovoPedido,
  type Pedido,
  type ResultadoDaMudanca,
  type SituacaoDaEntrega,
} from '@/dominio/pedidos';
import { errosDoHorario, errosDoResponsavel } from '@/dominio/recebimento';
import { errosDoHorarioDeFuncionamento, errosDoResponsavelPelaRetirada, horarioConfigurado, horarioDaRetiradaValido, MENSAGEM_HORARIO_INDISPONIVEL, type HorarioDeFuncionamento } from '@/dominio/retirada';
import {
  configuracaoDoFreteLida,
  configuracaoDoFreteParaGuardar,
  enderecoCompletoParaOFrete,
  errosDaConfiguracaoDoFrete,
  regraDoPedido,
  valorDoFrete,
  type ConfiguracaoDoFrete,
  type ConfiguracaoDoFreteGuardada,
  type FreteDoPedido,
  type MedidorDeDistancia,
} from '@/dominio/frete';
import { errosDoProduto, lerDataUrl, novoProduto, type DadosDoProdutoNovo } from '@/dominio/cadastro-de-produto';
import {
  CATEGORIAS_DE_FABRICA,
  criar as criarCategoria,
  excluirMovendo,
  mesmaCategoria,
  mover as moverCategoria,
  renomear as renomearCategoria,
  type DirecaoDaCategoria,
} from '@/dominio/categorias';
import { definirIcone, iconeDe, iconesValidos, type IconesDasCategorias } from '@/dominio/icones-das-categorias';
import { acharCupom, aplicarCupom, cupomDoPedido, cupomParaGuardar, MENSAGEM_CUPOM_ESGOTADO, type Cupom, type CupomDoPedido } from '@/dominio/cupons';
import { caixaGuardada, CHAVE_DA_CAIXA_DO_BUFFET, comItemNovo, type ItemDoBuffet } from '@/dominio/caixa-de-entrada';
import { camposQueMudaram, CHAVE_DAS_NOVIDADES_DO_REGRA3, comNovidade, registroGuardado } from '@/dominio/novidades-do-regra3';
import { disponibilidadeDe, estaAVenda, PREFIXO_DAS_MIDIAS, videosDoProduto, type Embalagem, type Fornecedor, type Midia, type Produto, type Receita } from '@/dominio/produtos';
import type { TarefaDeProducao } from '@/dominio/tarefas';
import type { Veiculo } from '@/dominio/veiculos';
import { enderecoDaApi } from './base-da-api';
import { CHAVES_DA_COZINHA, criarRepositoriosDaCozinha, type RepositoriosDaCozinha } from './repositorios-cozinha';
import { criarRepositoriosDeEntregas, type AtribuirEntrega, type RepositoriosDeEntregas } from './repositorios-entregas';
import { criarRepositoriosDeImportacao, nomesQueSairam, type RepositoriosDeImportacao } from './repositorios-importacao';
import {
  CONJUNTO_PADRAO,
  conjuntosPropriosValidos,
  errosDaIdentidade,
  fraseDaVitrineLimpa,
  errosDoConjuntoProprio,
  MENSAGEM_CONJUNTO_NAO_ENCONTRADO,
  resolverConjunto,
  type ConjuntoProprio,
  type IdentidadeVisual,
  type NovaIdentidadeVisual,
} from '@/dominio/identidade-visual';
import { bannerValido, errosDoBanner, ID_DA_CAPA, type MidiaDoBanner } from '@/dominio/banner-da-vitrine';
import { errosDoContatoPublico, errosDoModoDaVitrine, lerContatoPublico, type ContatoPublico, type ModoDaVitrine } from '@/dominio/vitrine-publica';
import { errosDaVitrineAberta, MENSAGEM_VITRINE_FECHADA, situacaoDaVitrine, type VitrineAberta } from '@/dominio/vitrine-aberta';
import { destaquesDe, destaquesGuardaveis, errosDeComoMostrarTodas, type ComoMostrarTodas } from '@/dominio/todas-na-vitrine';
import { enviadorDesligado, maisNovaPrimeiro, MOTIVO_SEM_SERVICO, NOTIFICACOES_POR_EMAIL_LIGADAS, registrarNotificacoes, tentarEnviar, type EnviadorDeEmail, type Notificacao } from '@/dominio/notificacoes';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA, RECEITAS } from './semente';
import { comDescricoesDaSemente } from './semente/descricoes';

/**
 * O endereço de retirada como o cliente lê: as linhas do endereço e, se houver, o ponto de referência. Só o ponto de
 * referência, sem endereço, não liga a retirada.
 */
function textoDaRetirada(e: Endereco): string {
  const endereco = formatarEndereco(e);
  const referencia = e.referencia?.trim();
  return endereco && referencia ? `${endereco}\nPonto de referência: ${referencia}` : endereco;
}

export interface Conta {
  id: string;
  nome: string;
  sobrenome: string;
  email: string;
  resumoDaSenha: string;
  dados?: DadosPessoais;
  endereco?: Endereco;
}
export interface Configuracao {
  chavePix: string;
  whatsapp: string;
  /**
   * O "Nome do buffet" do Pagamento (14/10/2026): só uma informação de pagamento, o nome de quem recebe o PIX (decisão
   * da dona de 09/11/2026); nunca é o nome mostrado do buffet. Sem o campo, não configurado.
   */
  nomeDoBuffet?: string;
  /**
   * O nome oficial do buffet (09/11/2026): o do cadastro, que o servidor põe na leitura (e nunca grava). É o nome que
   * as telas mostram. Sem o servidor, não vem.
   */
  nomeOficial?: string;
  /**
   * O endereço de retirada como texto pronto para mostrar. Vazio = retirada no local desligada. Ao ler, sempre vem
   * preenchido: o texto de `retirada` ou, em dados antigos, o texto único guardado (ou o da antiga Agenda).
   */
  enderecoRetirada?: string;
  /**
   * O endereço de retirada em campos, como o do cliente (13/10/2026). Ao gravar com ele, `enderecoRetirada` passa a
   * ser o texto dele. Ao ler, sempre vem: em dados antigos, o texto único vem no campo `logradouro`.
   */
  retirada?: Endereco;
  /**
   * O Horário de Funcionamento para Retirada (16/10/2026): por dia da semana, aberto ou fechado, das tantas às tantas,
   * e o intervalo entre os horários. Sem o campo (ou sem nenhum dia aberto): a retirada é combinada com o buffet.
   */
  horarioDeRetirada?: HorarioDeFuncionamento;
  /** Os contatos públicos do buffet, que a loja mostra no rodapé (26/10/2026). Só os preenchidos aparecem. */
  contatoPublico?: ContatoPublico;
  /** Lista ou cartões, à parte no computador e no celular (26/10/2026). Sem o campo: lista nos dois. */
  modoDaVitrine?: ModoDaVitrine;
  /** A vitrine aberta ou fechada (06/11/2026): a chave manual e o horário automático. Sem o campo: ligada, sem o automático. */
  vitrineAberta?: VitrineAberta;
  /** Como "Todas" mostra os produtos (12/11/2026, `dominio/todas-na-vitrine.ts`). Sem o campo: com "Ver todas". */
  comoMostrarTodas?: ComoMostrarTodas;
  /** Os destaques de cada categoria em "Todas" (12/11/2026): os ids, na ordem marcada, até 4 por categoria. */
  destaquesNaCategoria?: string[];
  /** As avaliações ligadas na loja (13/11/2026, `dominio/avaliacoes.ts`). Sem o campo: desligadas (as lojas de antes e as novas). */
  avaliacoesLigadas?: boolean;
  /**
   * Rodapé dos buffets (05/11/2026): só a leitura pública do servidor põe `true`, quando a loja é de um buffet que não é
   * o Regra 3 (ele mostra só WhatsApp, telefone, e-mail, endereço e Instagram). Não é guardado; sem o campo, vale o Regra 3.
   */
  outroBuffet?: boolean;
}
export { ErroDeAcesso };

/** Os pedidos que `pedidos.criarDeTeste` passa a `pedidos.criar` (só por dentro: o que a tela manda nunca está aqui). */
const PEDIDOS_DE_TESTE = new WeakSet<object>();

/**
 * A gravação no armazenamento falhou (sem espaço). Continua um `ErroDeAcesso` para as telas de sempre; o Inventário
 * (03/11/2026) a separa da recusa de uma linha e para tudo.
 */
class ErroDeGravacao extends ErroDeAcesso {}

/** `pedidos.criar` recusa um pedido por PIX sem o comprovante (decisão da dona de 07/10/2026). */
export const MENSAGEM_PEDIDO_PIX_SEM_COMPROVANTE = 'O pedido por PIX precisa do comprovante do pagamento.';

/** Excluir uma embalagem da loja (16/11/2026): a que algum produto usa fica (o mesmo aviso da biblioteca, sem "da biblioteca"). */
export const MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA = 'Esta embalagem é usada por um produto. Troque a embalagem do produto antes de excluir.';
export const MENSAGEM_EMBALAGEM_NAO_ENCONTRADA = 'Embalagem não encontrada.';
export const MENSAGEM_FORA_DE_VENDA ='Este produto não está mais à venda.';
/** O pedido traz um produto que esgotou ou saiu do catálogo (`pedidos.criar` recusa; nada é gravado). */
export class ErroForaDeVenda extends Error {
  constructor() {
    super(MENSAGEM_FORA_DE_VENDA);
    this.name = 'ErroForaDeVenda';
  }
}

/**
 * Tudo assíncrono para trocar o armazenamento do navegador por uma API sem mexer nas telas.
 * As tarefas de produção e a equipe da cozinha (`tarefas`, `equipeDaCozinha`) ficam em `repositorios-cozinha.ts`; os
 * usuários (as contas de acesso), o acesso do entregador e o contato do buffet vêm de `repositorios-entregas.ts`.
 */
export interface Repositorios extends RepositoriosDaCozinha, RepositoriosDeEntregas, RepositoriosDeImportacao {
  // Fora do ADM, o servidor entrega a vitrine (`dominio/vitrine.ts`): sem custo, percentualVenda e valores de embalagem.
  produtos: {
    listar(): Promise<Produto[]>;
    /**
     * Grava o produto. Fotos e vídeo novos chegam com `conteudo` (dataURL): cada arquivo vai para uma chave própria e
     * a lista guarda só `{ id, tipo }`. O arquivo que saiu do produto (removido ou trocado) é apagado.
     */
    salvar(p: Produto): Promise<void>;
    /** Cadastra um produto à mão (o id sai do nome). */
    criar(dados: DadosDoProdutoNovo): Promise<Produto>;
    /** O arquivo de uma foto ou vídeo (dataURL). No servidor, as telas leem por `/api/midia/:id`. */
    midia(id: string): Promise<string | undefined>;
  };
  /**
   * `excluir` (16/11/2026, como na biblioteca): apaga de vez a embalagem da loja e a imagem dela; a embalagem que algum
   * produto da loja usa é recusada (`MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA`).
   */
  embalagens: { listar(): Promise<Embalagem[]>; salvar(e: Embalagem): Promise<void>; excluir(id: string): Promise<void> };
  /** `garantir`: devolve o fornecedor com este nome (sem olhar maiúsculas, acentos e espaços) ou cadastra um novo. */
  fornecedores: { listar(): Promise<Fornecedor[]>; garantir(nome: string): Promise<Fornecedor> };
  /**
   * As receitas da planilha e as novas. `criar` faz uma receita nova (com `componentes`: insumos e preparos prontos),
   * com id próprio e categoria (desde 21/10/2026); `salvar` grava uma receita que já existe. As receitas novas são
   * conferidas (`validarReceita`). `excluir` apaga de vez a receita que não está em uso (`usosDaReceita`); a usada é
   * recusada com a mensagem de onde ela está ligada.
   */
  receitas: { listar(): Promise<Receita[]>; salvar(r: Receita): Promise<void>; criar(nova: NovaReceita): Promise<Receita>; excluir(id: string): Promise<void> };
  /**
   * A tabela de preços das receitas (nome normalizado → preço por kg, L ou unidade). Desde 13/10/2026 ela sai dos
   * insumos com preço definido pela dona; `definir` (edição na tela da receita) atualiza o preço do insumo de mesmo nome.
   */
  precos: { obter(): Promise<TabelaDePrecos>; definir(nome: string, precoKg: number): Promise<void> };
  /**
   * O cadastro de insumos. Começa com um insumo para cada ingrediente das receitas (preço da planilha, sem valer nas
   * contas até ser definido). `salvar` cria (sem `id`) ou atualiza, confere as regras (`validarInsumo`) e nunca mexe no
   * saldo: o saldo só muda por `estoque.lancar`. `registrarDaPlanilha` põe no cadastro os itens da planilha de insumos
   * da dona e `aplicarPrecosDeBase` os preços da pesquisa de mercado: os dois podem rodar quantas vezes for (não
   * duplicam, não mexem em saldo e nunca trocam um preço da dona) e devolvem o relatório do que fizeram.
   */
  insumos: {
    listar(): Promise<Insumo[]>;
    salvar(dados: DadosDoInsumo): Promise<Insumo>;
    registrarDaPlanilha(itens: ItemDaPlanilha[]): Promise<RelatorioDoRegistro>;
    aplicarPrecosDeBase(precos: PrecoDeBaseDoArquivo[]): Promise<RelatorioDosPrecosDeBase>;
    /** Por que o insumo não pode ser excluído (`usosDoInsumo`); vazio = pode. */
    usos(id: string): Promise<string[]>;
    /**
     * Exclui de vez, só o insumo sem ligação nenhuma (`usos` vazio); senão recusa e sugere desativar. O nome excluído
     * fica anotado: o registro da planilha (ao ligar o servidor) não o cria de novo.
     */
    excluir(id: string): Promise<void>;
    /** Desativa (`false`) ou reativa (`true`); o histórico e o saldo ficam como estão. Desativado não pede compra. */
    definirAtivo(id: string, ativo: boolean): Promise<Insumo>;
  };
  /**
   * Preparos prontos: preparações intermediárias com saldo próprio e a receita delas (`dominio/preparos.ts`). `listar`
   * traz o custo em uso, o rendimento, quem usa, a demanda dos pedidos e o que produzir.
   */
  preparos: {
    listar(): Promise<PreparoComCusto[]>;
    salvar(dados: DadosDoPreparo): Promise<Preparo>;
    /** Exclui de vez, só o preparo que nunca foi usado (`usosDoPreparo` vazio); senão recusa e sugere desativar. */
    excluir(id: string): Promise<void>;
    /** Desativa (`false`) ou reativa (`true`) o preparo; o histórico e o saldo ficam como estão. */
    definirAtivo(id: string, ativo: boolean): Promise<Preparo>;
    /**
     * "Produzir" (16/10/2026): baixa os insumos (e preparos) da receita feita `vezes` vezes e põe no saldo a quantidade
     * que de fato saiu, com o custo real de 1 unidade (custo baixado ÷ produzido). Tudo é conferido antes (com falta,
     * recusa sem mudar nada); repetir a mesma `chaveDaOperacao` não baixa nem produz de novo (`repetida`).
     */
    produzir(dados: DadosDaProducao): Promise<{ producao: Movimentacao; baixas: Movimentacao[]; custoUnitario: number; repetida: boolean }>;
  };
  /**
   * Os planos de evento guardados pela antiga tela Planejar Evento (que saiu em 16/10/2026: o evento é planejado pelo
   * PAX da lista de Produtos). Só a leitura fica, para a Lista de Compras dar nome às compras antigas "Evento: <nome>".
   */
  planosDeEvento: {
    listar(): Promise<PlanoDeEvento[]>;
  };
  /**
   * Movimentações do estoque: a única forma de mudar um saldo. `lancar` repetido com a mesma `chaveDaOperacao` não
   * lança de novo (devolve a movimentação já feita); recusa saída maior que o saldo e ajuste/perda sem responsável.
   * `movimentacoes`: a mais nova primeiro, de tudo ou de um insumo/preparo. `conferir`: os saldos que não batem com a
   * soma das movimentações (vazio = tudo certo).
   */
  estoque: {
    movimentacoes(filtro?: { alvo?: AlvoDoEstoque; alvoId?: string }): Promise<Movimentacao[]>;
    lancar(nova: NovaMovimentacao): Promise<Movimentacao>;
    conferir(): Promise<{ alvo: AlvoDoEstoque; alvoId: string; nome: string; saldo: number; pelasMovimentacoes: number }[]>;
    /**
     * O Inventário (pedido da dona de 03/11/2026): cada linha é lançada com `lancar`, um ajuste até o contado com a
     * chave do inventário e do insumo (salvar de novo não lança outra vez). Só insumos ativos e sem "Não uso". Contado
     * igual ao saldo conta em `iguais`; o erro de uma linha volta em `recusados` e não para as outras. O responsável é
     * quem entrou (no servidor, o nome da sessão vale no lugar do enviado). Só o administrador (`server/politica.ts`).
     */
    inventario(dados: { inventarioId: string; linhas: LinhaDoInventario[]; responsavel?: string }): Promise<{ ajustados: number; iguais: number; recusados: { insumoId: string; erro: string }[] }>;
  };
  pedidos: {
    listar(): Promise<Pedido[]>; // mais novo primeiro
    daConta(contaId: string): Promise<Pedido[]>; // mais novo primeiro
    obter(id: string): Promise<Pedido | undefined>;
    /** O pedido novo; a marca de teste e a avaliação que vierem são ignoradas (12/11/2026). */
    criar(novo: NovoPedido): Promise<Pedido>;
    /**
     * O pedido de teste (12/11/2026): o mesmo `criar`, com a marca `teste`. Pelo servidor, só a administradora da
     * plataforma na vitrine do Regra 3 chama (`server/politica.ts`; nem o administrador da loja).
     */
    criarDeTeste(novo: NovoPedido): Promise<Pedido>;
    salvar(p: Pedido): Promise<void>;
    /**
     * Troca UMA situação (do pagamento ou da entrega) de vários pedidos de uma vez, numa gravação só, pelas mesmas
     * regras da troca de um pedido (`mudarSituacao`). Os que a regra não deixa mudar ficam como estão e voltam com o
     * motivo; os outros mudam mesmo assim. Devolve um resultado por pedido, na ordem recebida.
     */
    mudarEmLote(mudanca: MudancaEmLote): Promise<ResultadoDaMudanca[]>;
    /** Guarda quem leva a entrega (entregador, aplicativo, carro ou moto do buffet); ver `repositorios-entregas.ts`. */
    atribuirEntrega: AtribuirEntrega;
    /**
     * Cancela o pedido (decisão da dona de 13/10/2026): guarda quando, o motivo e quem, sem mexer nas situações. O
     * pedido cancelado sai das entregas, da produção e da lista de compras e não muda mais de situação, até ser
     * reaberto. Repetir devolve o pedido como está. Não é a Lixeira.
     */
    cancelar(id: string, dados?: { motivo?: string; por?: string }): Promise<Pedido>;
    /** Reabre o pedido cancelado: ele volta com o pagamento e a entrega que tinha. Repetir não muda nada. */
    reabrir(id: string): Promise<Pedido>;
    /** Manda para a lixeira (marca `excluidoEm`); `listar`, `daConta` e `obter` continuam devolvendo o pedido. */
    excluir(id: string): Promise<void>;
    /** Tira da lixeira. */
    restaurar(id: string): Promise<void>;
    /** Apaga de vez o pedido e o arquivo do comprovante. */
    apagar(id: string): Promise<void>;
  };
  contas: {
    criar(c: { nome: string; sobrenome: string; email: string; senha: string }): Promise<Conta>;
    entrar(email: string, senha: string): Promise<Conta>;
    obter(id: string): Promise<Conta | undefined>;
    salvar(c: Conta): Promise<void>;
  };
  /** Chave PIX, WhatsApp e endereço de retirada (página Configurações). */
  configuracao: { obter(): Promise<Configuracao & { enderecoRetirada: string; retirada: Endereco }>; salvar(c: Configuracao): Promise<void> };
  /** Veículos com motorista; remover não mexe nos pedidos que já o usaram. */
  veiculos: { listar(): Promise<Veiculo[]>; salvar(v: Veiculo): Promise<void>; remover(id: string): Promise<void> };
  /**
   * Lista de compras alimentada pela Produção. `adicionar` também marca a falta da linha na origem (o produto);
   * `removerOrigem` tira só o pendente daquela origem (e desmarca a falta); `remover` tira o pendente do item e
   * desmarca a falta dele em todas as origens (o já comprado fica). `comprar` marca o item como comprado;
   * `desfazerCompra` o devolve à lista pendente, marcado de novo nas origens. `faltas`: as linhas marcadas como "Falta"
   * em cada origem. Os dados antigos (origens com data) já são lidos no formato de hoje (`migrarLista`/`migrarFaltas`).
   */
  compras: {
    listar(): Promise<ItemDaLista[]>;
    adicionar(ingrediente: { nome: string; unidade: string; quantidade: number }, origem: OrigemDaCompra): Promise<void>;
    remover(chave: string): Promise<void>;
    removerOrigem(chave: string, origem: OrigemDaCompra, unidade?: string): Promise<void>;
    comprar(chave: string): Promise<void>;
    desfazerCompra(chave: string): Promise<void>;
    /**
     * "Apagar dos Concluídos": o comprado do item sai da lista (o pendente fica) e a falta das partes que saíram é
     * desmarcada na Produção. `limparComprados` faz o mesmo com todos os itens comprados.
     */
    apagarComprado(chave: string): Promise<void>;
    limparComprados(): Promise<void>;
    faltas(): Promise<FaltasDaProducao>;
    /** Item que a dona acrescenta à mão (origem `ORIGEM_MANUAL`); nunca duplica. */
    adicionarManual(item: { nome: string; unidade: string; quantidade: number }): Promise<void>;
    /**
     * O PAX da lista de Produtos (16/10/2026): põe na lista o que comprar para `pessoas`, com a origem "PAX: N Pessoas",
     * sem duplicar: gerar de novo troca a quantidade; uma lista de PAX por vez (o pendente de um PAX anterior sai; o
     * comprado fica). Não mexe no estoque. Só o administrador.
     */
    gerarDoPax(pessoas: number, linhas: { nome: string; unidade: string; quantidade: number }[]): Promise<void>;
    /** Edita a quantidade que uma origem pede (numa unidade). */
    definirQuantidade(chave: string, origem: OrigemDaCompra, unidade: string, quantidade: number): Promise<void>;
    /**
     * Edita o TOTAL que falta comprar do item (15/10/2026): a mais vira a parte "Ajuste Manual"; a menos diminui as
     * origens na proporção (ver `definirTotal` em `dominio/compras.ts`). Só o administrador.
     */
    definirTotal(chave: string, quantidade: number, unidade: string): Promise<void>;
    /**
     * A verificação automática do estoque (origem `ORIGEM_ESTOQUE`): insumo zerado ou no mínimo entra na lista, uma vez
     * só; quem saiu do alerta sai da lista. Pode rodar quantas vezes for (também roda sozinha a cada movimentação).
     */
    verificarEstoque(): Promise<ItemDaLista[]>;
    /**
     * Registra no estoque a entrada do que foi comprado deste item (movimentação `compra` no insumo de mesmo nome),
     * uma vez só. Sem `quantidade`, entra o que a lista marca como comprado.
     */
    registrarEntrada(chave: string, entrada?: { quantidade?: number; unidade?: Unidade; responsavel?: string; custoUnitario?: number }): Promise<Movimentacao>;
    /** O que falta no estoque para a receita (`fator` vezes); os insumos em falta entram na lista pela origem da receita. */
    adicionarFaltasDaReceita(receitaId: string, fator?: number): Promise<FaltaDaReceita[]>;
  };
  /**
   * PENDENTE: desligada por `NOTIFICACOES_POR_EMAIL_LIGADAS` (`dominio/notificacoes.ts`); enquanto isso nada é criado.
   * A fila dos e-mails ao cliente (etapa 2). Quem cria as notificações são `pedidos.salvar` e `pedidos.mudarEmLote`,
   * quando a situação muda: no máximo uma por pedido e por aviso, para sempre (regras em `dominio/notificacoes.ts`).
   * `listar` e `doPedido`: a mais nova primeiro. `servico`: se há serviço de e-mail ligado (hoje, nunca) e, se não, o motivo.
   */
  notificacoes: {
    listar(): Promise<Notificacao[]>;
    doPedido(pedidoId: string): Promise<Notificacao[]>;
    servico(): Promise<{ ligado: boolean; motivo?: string }>;
  };
  /**
   * Identidade visual: o conjunto de cores (só os de `CONJUNTOS_DE_CORES`) e o logo do buffet. `salvar` confere as
   * regras (`errosDaIdentidade`); o arquivo do logo fica numa chave própria e as telas o leem por `/api/logo-do-buffet`
   * (o logo para fundo escuro, igual, por `/api/logo-escuro-do-buffet`).
   */
  /**
   * O conjunto pode ser também um conjunto próprio guardado. salvarConjunto cria (sem id) ou edita um: só o nome e a
   * cor principal são guardados, depois de conferidos (errosDoConjuntoProprio, que inclui o contraste das cores
   * derivadas). removerConjunto apaga um; se era o que estava em uso, as telas voltam para o padrão.
   */
  /**
   * O frete pela distância (15/10/2026): `obter` e `salvar` a configuração (Configurações › Frete, só o administrador)
   * e `calcular` o frete de um endereço de entrega, como o pedido vai guardar. Sem medidor de distância (sem a chave
   * do mapa), com o cálculo desligado ou com o endereço incompleto, o frete fica "A Combinar" e o motivo vem junto.
   */
  frete: {
    obter(): Promise<ConfiguracaoDoFrete>;
    salvar(c: ConfiguracaoDoFrete): Promise<ConfiguracaoDoFrete>;
    calcular(endereco: Endereco, limite?: { limitarPor?: string }): Promise<FreteDoPedido>;
    /** "Calcular Frete por Distância" está ligado, ou é o frete próprio? (público: o Finalizar só pergunta o frete quando está.) */
    ligado(): Promise<boolean>;
  };
  /**
   * Os cupons de desconto (04/11/2026): `listar` e `salvar` em Configurações › Cupons de desconto (só o administrador;
   * os usos são sempre os guardados); `conferir` um código na sacola (o cliente, sem ver a lista): o código e o desconto
   * para este subtotal dos produtos, ou a recusa. O uso só é contado por `pedidos.criar`.
   */
  /** As avaliações dos pedidos (12/11/2026): ver `repositorios-avaliacoes.ts`. */
  avaliacoes: RepositoriosDeAvaliacoes;
  cupons: {
    listar(): Promise<Cupom[]>;
    salvar(c: Cupom): Promise<Cupom>;
    conferir(codigo: string, subtotalDosProdutos: number): Promise<CupomDoPedido>;
  };
  /**
   * As categorias da vitrine do buffet (04/11/2026), na ordem das abas da vitrine (`dominio/categorias.ts`); sem nada
   * guardado, as de fábrica. `listar` é público (a vitrine precisa da ordem); o resto, só o administrador. Cada um
   * devolve a lista como ficou. `renomear` troca o nome nos produtos e nas receitas; `excluir` de uma categoria com
   * produtos ou receitas exige o `destino` e move tudo para ela (as embalagens não têm categoria: nada muda nelas).
   */
  categorias: {
    listar(): Promise<string[]>;
    criar(nome: string): Promise<string[]>;
    renomear(antigo: string, novo: string): Promise<string[]>;
    excluir(nome: string, destino?: string): Promise<string[]>;
    mover(nome: string, direcao: DirecaoDaCategoria): Promise<string[]>;
    /**
     * O ícone de cada categoria (11/11/2026, `dominio/icones-das-categorias.ts`): `icones` é público (a barra da vitrine
     * mostra); `definirIcone` (com `null`, tirar), só o administrador. Os dois devolvem o mapa como ficou.
     */
    icones(): Promise<IconesDasCategorias>;
    definirIcone(nome: string, icone: string | null): Promise<IconesDasCategorias>;
  };
  identidade: {
    obter(): Promise<IdentidadeVisual>;
    salvar(nova: NovaIdentidadeVisual): Promise<IdentidadeVisual>;
    salvarConjunto(dados: { id?: string; nome: string; cor: string }): Promise<{ conjunto: ConjuntoProprio; identidade: IdentidadeVisual }>;
    removerConjunto(id: string): Promise<IdentidadeVisual>;
  };
}

/** O que o servidor pode entregar aos repositórios além do armazenamento. */
export interface OpcoesDosRepositorios {
  /** Quem envia os e-mails das notificações; sem ele, o envio fica desligado (`enviadorDesligado`). */
  enviador?: EnviadorDeEmail;
  /**
   * O número do pedido novo por um contador de fora (o do banco, na fase B2), a partir do próximo pelos dados
   * (`minimo`). Sem ele, o número sai só dos dados guardados.
   */
  reservarNumeroDoPedido?: (minimo: number) => Promise<number>;
  /**
   * O menor número de pedido que os dados podem dar (padrão: 5400, o do Regra 3). A API sem estado põe 1: lá o primeiro
   * número é o de cada buffet (`buffets.primeiro_numero_do_pedido`), que o contador do banco aplica.
   */
  primeiroNumeroDoPedido?: number;
  /** Quem mede a distância do frete (o OpenRouteService no servidor); sem ele, o frete fica "A Combinar". */
  medidorDeDistancia?: MedidorDeDistancia;
  /**
   * No servidor (16/10/2026): os arquivos (comprovantes, imagens das embalagens, mídias) não vão dentro das respostas;
   * no lugar do conteúdo vai o endereço de onde a tela busca o arquivo (`/api/midia/...`, que confere quem pode ver).
   */
  arquivosPorEndereco?: boolean;
  /**
   * As sementes (produtos da planilha, receitas, embalagem e os insumos delas) só valem no Regra 3 (05/11/2026): com
   * isto, a chave que falta dá lista vazia. A API sem estado liga para todo buffet que não seja o Regra 3.
   */
  semSemente?: boolean;
  /**
   * Novidades do Regra 3 (desenho de 09/11/2026, central de avisos): o produto e a receita criados ou mudados entram no
   * registro do Regra 3 (`CHAVE_DAS_NOVIDADES_DO_REGRA3`), na mesma gravação. Só o Regra 3 liga.
   */
  registrarNovidadesDoRegra3?: boolean;
}

/** De onde a tela busca o comprovante de um pedido (o servidor confere: o administrador ou o cliente do pedido). */
export const enderecoDoComprovante = (pedidoId: string) => enderecoDaApi(`/midia/comprovante/${encodeURIComponent(pedidoId)}`);
/** De onde a tela busca a imagem de uma embalagem. */
export const enderecoDaImagemDaEmbalagem = (embalagemId: string) => enderecoDaApi(`/midia/embalagem/${encodeURIComponent(embalagemId)}`);
/** É um arquivo de verdade (data URL), e não um endereço ou um conteúdo vazio? */
const ehDataUrl = (v: unknown): v is string => typeof v === 'string' && v.startsWith('data:');

/** A fila das notificações por e-mail. */
export const CHAVE_DAS_NOTIFICACOES = 'encomendas:notificacoes';
/** O conjunto de cores escolhido e os dados do logo. */
export const CHAVE_DA_IDENTIDADE_VISUAL = 'encomendas:identidade-visual';
/** Os conjuntos de cores criados pela pessoa (nome e cor principal de cada um). */
export const CHAVE_DOS_CONJUNTOS_PROPRIOS = 'encomendas:conjuntos-de-cores';
/** A configuração do frete (Configurações › Frete); sem nada guardado, valem os valores de fábrica. */
export const CHAVE_DO_FRETE = 'encomendas:frete';
/** O arquivo do logo do buffet (dataURL), numa chave própria como as outras imagens. É o logo para fundo claro. */
export const CHAVE_DO_LOGO_DO_BUFFET = 'encomendas:logo-do-buffet';
/** O arquivo do logo para fundo escuro (opcional, 16/10/2026), do mesmo jeito. */
export const CHAVE_DO_LOGO_ESCURO_DO_BUFFET = 'encomendas:logo-escuro-do-buffet';
/** O arquivo da foto de capa da vitrine (opcional, 03/11/2026), do mesmo jeito dos logos. */
export const CHAVE_DA_CAPA_DO_BUFFET = 'encomendas:capa-do-buffet';

/** Uma receita nova, ainda sem id (o servidor cria). */
export type NovaReceita = Pick<Receita, 'titulo' | 'categoria' | 'descricao' | 'rendimento' | 'passos'> & { componentes: NonNullable<Receita['componentes']> };

/**
 * Os planos de evento. Nos dados em tabelas (fase B2), a chave está em `COLECOES` (`server/tabelas.ts`): um plano por
 * linha na tabela `planos_de_evento` (migração `20261015170000_planos-de-evento-e-responsaveis-das-etapas.sql`).
 */
export const CHAVE_DOS_PLANOS_DE_EVENTO = 'encomendas:planos-de-evento';

/** Chave dos produtos no navegador: a loja escuta mudanças nela feitas em outra aba (o ADM esgotou um produto, por exemplo). */
export const CHAVE_DOS_PRODUTOS = 'encomendas:produtos';
/** As contas dos clientes (o servidor confere se um e-mail já tem conta antes de criar uma pelo Google). */
export const CHAVE_DAS_CONTAS = 'encomendas:contas';

const CHAVES = {
  produtos: CHAVE_DOS_PRODUTOS,
  embalagens: 'encomendas:embalagens',
  fornecedores: 'encomendas:fornecedores',
  pedidos: 'encomendas:pedidos',
  ultimoNumero: 'encomendas:ultimo-numero',
  contas: CHAVE_DAS_CONTAS,
  configuracao: 'encomendas:configuracao',
  receitas: 'encomendas:receitas',
  /** Tabela antiga dos preços editados nas receitas: desde 13/10/2026 só é lida para nascerem os insumos (nada é apagado). */
  precos: 'encomendas:precos-ingredientes',
  insumos: 'encomendas:insumos',
  /** Nomes (normalizados) dos insumos excluídos pela dona: o registro da planilha não os cria de novo. */
  insumosExcluidos: 'encomendas:insumos-excluidos',
  preparos: 'encomendas:preparos',
  movimentacoes: 'encomendas:movimentacoes',
  /** Da antiga Agenda (saiu em 07/10/2026): só é lida para trazer o endereço de retirada. */
  agendaAntiga: 'encomendas:agenda',
  veiculos: 'encomendas:veiculos',
  compras: 'encomendas:lista-de-compras',
  faltas: 'encomendas:producao-faltas',
  /** Marca de que as descrições curtas da semente já entraram nos produtos (uma vez só). */
  descricoesSemeadas: 'encomendas:descricoes-semeadas',
  /** Os planos de evento (Planejar Evento, 16/10/2026). */
  planosDeEvento: CHAVE_DOS_PLANOS_DE_EVENTO,
  /** Os cupons de desconto, com a contagem dos usos (04/11/2026). */
  cupons: 'encomendas:cupons',
  /** As categorias da vitrine do buffet, na ordem das abas (04/11/2026); sem ela, as de fábrica. */
  categorias: 'encomendas:categorias',
  /** O ícone de cada categoria da vitrine (11/11/2026): o nome da categoria → o id do ícone; sem ela, nenhum. */
  iconesDasCategorias: 'encomendas:icones-das-categorias',
};
/** A imagem de cada embalagem fica numa chave própria, para não encher a lista de embalagens. */
const chaveDaImagemDaEmbalagem = (id: string) => `encomendas:embalagem-imagem:${id}`;
/** O arquivo de cada comprovante fica numa chave própria, para não encher a lista de pedidos. */
const chaveDoComprovante = (pedidoId: string) => `encomendas:comprovante:${pedidoId}`;

const normalizarEmail = (e: string) => e.trim().toLowerCase();
/** Os campos da vitrine do produto (à venda, esgotado, fora da vitrine): mudar só eles não é novidade do Regra 3. */
const CAMPOS_DA_VITRINE = ['disponibilidade', 'ativo'] as const;
const semOsCamposDaVitrine = (v: object) => Object.fromEntries(Object.entries(v).filter(([k]) => !(CAMPOS_DA_VITRINE as readonly string[]).includes(k)));
/** O valor como texto com as chaves em ordem (o mesmo produto ou receita com os campos noutra ordem dá o mesmo texto). */
const textoEstavel = (v: unknown): string =>
  JSON.stringify(v, (_chave, valor: unknown) =>
    valor && typeof valor === 'object' && !Array.isArray(valor) ? Object.fromEntries(Object.entries(valor).sort(([a], [b]) => a.localeCompare(b))) : valor,
  );

export function criarRepositoriosLocais(armazenamento: Storage, opcoes: OpcoesDosRepositorios = {}): Repositorios {
  function ler<T>(chave: string, padrao: () => T): T {
    const texto = armazenamento.getItem(chave);
    return texto === null ? padrao() : (JSON.parse(texto) as T);
  }
  function gravar(chave: string, valor: unknown) {
    try {
      armazenamento.setItem(chave, JSON.stringify(valor));
    } catch {
      throw new ErroDeGravacao('Sem espaço no navegador para guardar o arquivo. Tente uma imagem menor.');
    }
  }

  /** Troca pelo id ou acrescenta ao fim, mantendo a ordem. */
  function guardar<T extends { id: string }>(lista: T[], item: T): T[] {
    return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [...lista, item];
  }

  const produtos = () => ler<Produto[]>(CHAVES.produtos, () => (opcoes.semSemente ? [] : comDescricoesDaSemente([...PRODUTOS_DA_PLANILHA])));
  /**
   * Uma vez só (ao abrir os repositórios, não ao ler: ler nunca grava), os produtos guardados da planilha com a
   * descrição vazia ganham a descrição curta da semente (`DESCRICOES_DA_SEMENTE`, 14/10/2026). A marca
   * `descricoesSemeadas` impede que uma descrição que a dona apagar depois volte; o que ela escreveu nunca é trocado.
   * Sem produtos guardados não há o que preencher (a lista da semente já vem com as descrições) e nada é gravado: a
   * marca entra junto com a primeira gravação dos produtos (`gravarProduto`).
   */
  if (armazenamento.getItem(CHAVES.descricoesSemeadas) === null && armazenamento.getItem(CHAVES.produtos) !== null) {
    try {
      const guardados = produtos();
      const comDescricoes = comDescricoesDaSemente(guardados);
      if (comDescricoes.some((p, i) => p !== guardados[i])) gravar(CHAVES.produtos, comDescricoes);
      gravar(CHAVES.descricoesSemeadas, true);
    } catch (erro) {
      console.error('Não foi possível pôr as descrições da semente nos produtos.', erro);
    }
  }
  const embalagensSemImagem = () => ler<Embalagem[]>(CHAVES.embalagens, () => (opcoes.semSemente ? [] : [EMBALAGEM_DA_PLANILHA]));
  const embalagens = () =>
    embalagensSemImagem().map((e) => {
      const imagem = armazenamento.getItem(chaveDaImagemDaEmbalagem(e.id));
      if (imagem === null) return e;
      return { ...e, imagem: opcoes.arquivosPorEndereco ? enderecoDaImagemDaEmbalagem(e.id) : (JSON.parse(imagem) as string) };
    });
  /** O link do fornecedor (12/11/2026): só http(s); vazio sai da embalagem; outro tipo de endereço recusa tudo. */
  function comLinkConferido(e: Embalagem): Embalagem {
    const { linkDoFornecedor: _antes, ...resto } = e;
    const link = linkDoFornecedorConferido(e.linkDoFornecedor);
    if (link === undefined) throw new ErroDeAcesso(MENSAGEM_LINK_DO_FORNECEDOR);
    return link ? { ...resto, linkDoFornecedor: link } : resto;
  }
  /** Guarda (ou apaga) a imagem à parte, antes da lista, e devolve a embalagem sem ela. */
  function embalagemSemImagem(e: Embalagem): Embalagem {
    const { imagem, ...resto } = e;
    // o endereço da imagem guardada (como a lista mandou) mantém a imagem como está
    if (ehDataUrl(imagem)) gravar(chaveDaImagemDaEmbalagem(e.id), imagem);
    else if (!imagem) armazenamento.removeItem(chaveDaImagemDaEmbalagem(e.id));
    return resto;
  }
  /** As fotos e os vídeos de um produto guardado (também o vídeo único dos dados antigos). */
  const midiasDe = (p?: Produto): Midia[] => (p ? [...(p.fotos ?? []), ...(p.videos ?? []), ...(p.video ? [p.video] : [])] : []);
  /** As chaves dos arquivos de um produto: cada foto ou vídeo e a versão pequena da foto (26/10/2026). */
  const arquivosDe = (p?: Produto): string[] => midiasDe(p).flatMap((m) => (m.miniatura ? [m.id, m.miniatura] : [m.id]));
  /**
   * O produto pronto para a lista: confere as regras, guarda cada arquivo novo numa chave própria (com id novo) e deixa
   * só `{ id, tipo }`. Um arquivo sem conteúdo só fica se já era deste produto. `apagar`: os arquivos que saíram.
   */
  function produtoSemArquivos(p: Produto, guardado?: Produto): { produto: Produto; apagar: string[] } {
    // a categoria: uma da lista do buffet, ou a que o produto já tinha (dado antigo fora da lista, 04/11/2026)
    const erros = errosDoProduto(p, categorias(), guardado?.categoria);
    if (erros.length) throw new ErroDeAcesso(erros.join(' '));
    const antes = midiasDe(guardado);
    const guardarMidia = (m: Midia, foto = false): Midia | undefined => {
      if (!m.conteudo) return antes.find((a) => a.id === m.id);
      const nova: Midia = { id: globalThis.crypto.randomUUID(), tipo: lerDataUrl(m.conteudo)!.tipo };
      gravar(PREFIXO_DAS_MIDIAS + nova.id, m.conteudo);
      // a versão pequena da foto, quando a tela mandou (já conferida pelas regras), na chave dela
      if (foto && m.conteudoDaMiniatura) {
        nova.miniatura = globalThis.crypto.randomUUID();
        gravar(PREFIXO_DAS_MIDIAS + nova.miniatura, m.conteudoDaMiniatura);
      }
      return nova;
    };
    const { fotos: _fotos, video: _video, videos: _videos, ...resto } = p;
    const fotos = (p.fotos ?? []).map((m) => guardarMidia(m, true)).filter((m): m is Midia => !!m);
    // a lista `videos` manda; o vídeo único dos dados antigos (`video`) entra nela e o campo antigo sai
    const videos = videosDoProduto(p).map((m) => guardarMidia(m)).filter((m): m is Midia => !!m);
    const produto: Produto = { ...resto, ...(fotos.length > 0 && { fotos }), ...(videos.length > 0 && { videos }) };
    const ficaram = new Set(arquivosDe(produto));
    return { produto, apagar: arquivosDe(guardado).filter((id) => !ficaram.has(id)) };
  }
  /**
   * A caixa de entrada do buffet (09/11/2026): o acontecimento entra na mesma gravação do que aconteceu (o pedido, o
   * produto). Só os últimos ficam (`comItemNovo`).
   */
  function registrarNaCaixa(item: Omit<ItemDoBuffet, 'id' | 'em'>) {
    const caixa = caixaGuardada(armazenamento.getItem(CHAVE_DA_CAIXA_DO_BUFFET));
    gravar(CHAVE_DA_CAIXA_DO_BUFFET, comItemNovo(caixa, { id: globalThis.crypto.randomUUID(), em: new Date().toISOString(), ...item }));
  }
  /**
   * Novidades do Regra 3 (só com `registrarNovidadesDoRegra3`): o item criado (sem `antes`) ou mudado (o guardado era
   * outro) entra no registro; gravar sem mudar nada não entra. No produto, mudar só a vitrine (esgotado, fora da vitrine:
   * `CAMPOS_DA_VITRINE`) não é novidade (decisão da dona de 09/11/2026). O registro nunca faz a gravação falhar: um erro
   * nele só é avisado no log.
   */
  function novidadeSeMudou(item: 'produto' | 'receita', antes: { id: string } | undefined, depois: { id: string }, nome: string) {
    if (!opcoes.registrarNovidadesDoRegra3) return;
    try {
      const comparavel = (v: object) => textoEstavel(item === 'produto' ? semOsCamposDaVitrine(v) : v);
      if (antes && comparavel(antes) === comparavel(depois)) return;
      const tipo = item === 'produto' ? (antes ? 'produto-alterado' : 'produto-novo') : antes ? 'receita-alterada' : 'receita-nova';
      const registro = registroGuardado(armazenamento.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3));
      // o que mudou (proposta 10b): só na alterada
      const mudou = antes ? camposQueMudaram(item, antes, depois) : [];
      armazenamento.setItem(CHAVE_DAS_NOVIDADES_DO_REGRA3, JSON.stringify(comNovidade(registro, { tipo, item, itemId: depois.id, nome, mudou }, new Date().toISOString())));
    } catch (erro) {
      console.warn('Novidades do Regra 3: a mudança não entrou no registro.', erro instanceof Error ? erro.message : erro);
    }
  }
  /** O produto que existia e passou a "Esgotado visível" agora: "{produto} esgotou" na caixa. */
  function avisarSeEsgotou(antes: Produto | undefined, depois: Produto) {
    if (antes && disponibilidadeDe(antes) !== 'esgotado' && disponibilidadeDe(depois) === 'esgotado')
      registrarNaCaixa({ tipo: 'produto-esgotado', produtoId: depois.id, produto: depois.nome });
  }
  function gravarProduto(p: Produto): Produto {
    const todos = produtos();
    const guardado = todos.find((x) => x.id === p.id);
    const { produto, apagar } = produtoSemArquivos(p, guardado);
    gravar(CHAVES.produtos, guardar(todos, produto));
    avisarSeEsgotou(guardado, produto);
    novidadeSeMudou('produto', guardado, produto, produto.nome);
    if (armazenamento.getItem(CHAVES.descricoesSemeadas) === null) gravar(CHAVES.descricoesSemeadas, true);
    for (const id of apagar) armazenamento.removeItem(PREFIXO_DAS_MIDIAS + id);
    return produto;
  }
  /** Receitas guardadas; se faltar `ligacoes` (dados antigos), usa as da semente da mesma receita. */
  const receitas = () =>
    ler<Receita[]>(CHAVES.receitas, () => (opcoes.semSemente ? [] : RECEITAS)).map((r) => {
      // só para dados antigos sem ligacoes; supõe a mesma ordem de preparos
      const daSemente = RECEITAS.find((s) => s.id === r.id);
      return {
        ...r,
        blocos: r.blocos.map((b, i) => (b.ligacoes ? b : { ...b, ligacoes: daSemente?.blocos[i]?.ligacoes ?? b.ingredientes.map(() => null) })),
      };
    });
  /**
   * Os insumos: os guardados mais um para cada ingrediente das receitas que ainda não tem o seu (migração ao ler). Na
   * primeira vez (nada guardado), os preços que a dona já tinha editado nas receitas entram como preço definido.
   */
  const insumos = (): Insumo[] => {
    const guardados = ler<Insumo[] | null>(CHAVES.insumos, () => null);
    // o aviso antigo "ao ficar abaixo" passa a ser "quando restar a quantidade ou menos" (`comAvisoAtual`)
    if (guardados) return [...guardados.map(comAvisoAtual), ...insumosDasReceitas(receitas(), guardados)];
    return aplicarPrecosAntigos(insumosDasReceitas(receitas()), ler<TabelaDePrecos>(CHAVES.precos, () => ({})));
  };
  const preparos = () => ler<Preparo[]>(CHAVES.preparos, () => []);
  const planosDeEvento = () => ler<PlanoDeEvento[]>(CHAVES.planosDeEvento, () => []);
  const movimentacoes = () => ler<Movimentacao[]>(CHAVES.movimentacoes, () => []);
  const cadastro = (): Cadastro => ({ insumos: insumos(), preparos: preparos(), receitas: receitas() });
  const insumosExcluidos = () => ler<string[]>(CHAVES.insumosExcluidos, () => []);
  /** As categorias da vitrine do buffet (04/11/2026); sem nada guardado, as de fábrica. */
  const categorias = () => ler<string[]>(CHAVES.categorias, () => [...CATEGORIAS_DE_FABRICA]);
  /** Grava a lista nova (só se mudou) e a devolve; a recusa vira o erro com a mensagem dela. */
  function gravarCategorias(r: { lista: string[] } | { erro: string }): string[] {
    if ('erro' in r) throw new ErroDeAcesso(r.erro);
    if (JSON.stringify(r.lista) !== JSON.stringify(categorias())) gravar(CHAVES.categorias, r.lista);
    return r.lista;
  }
  /** As receitas como estão guardadas (sem o preenchimento das `ligacoes` de `receitas()`), para regravar só a categoria. */
  const receitasGuardadas = () => ler<Receita[]>(CHAVES.receitas, () => (opcoes.semSemente ? [] : RECEITAS));
  const categoriaEmUso = (nome: unknown) => produtos().some((p) => mesmaCategoria(p.categoria, nome)) || receitasGuardadas().some((r) => mesmaCategoria(r.categoria, nome));
  /** Os ícones das categorias da lista (o guardado de uma categoria que saiu da lista não vale). */
  const iconesDasCategorias = () => iconesValidos(ler<unknown>(CHAVES.iconesDasCategorias, () => ({})), categorias());
  /** Grava o mapa dos ícones só se mudou o que está guardado (nada guardado e nada a guardar: não grava). */
  function gravarIcones(mapa: IconesDasCategorias): IconesDasCategorias {
    const guardado = armazenamento.getItem(CHAVES.iconesDasCategorias);
    if (guardado === null ? Object.keys(mapa).length > 0 : guardado !== JSON.stringify(mapa)) gravar(CHAVES.iconesDasCategorias, mapa);
    return mapa;
  }
  /** Troca a categoria `de` por `para` nos produtos e nas receitas (renomear, excluir movendo), gravando só o que mudou. */
  function trocarCategoria(de: unknown, para: string) {
    const todos = produtos();
    if (todos.some((p) => mesmaCategoria(p.categoria, de))) {
      gravar(CHAVES.produtos, todos.map((p) => (mesmaCategoria(p.categoria, de) ? { ...p, categoria: para } : p)));
      if (armazenamento.getItem(CHAVES.descricoesSemeadas) === null) gravar(CHAVES.descricoesSemeadas, true);
    }
    const guardadas = receitasGuardadas();
    if (guardadas.some((r) => mesmaCategoria(r.categoria, de))) gravar(CHAVES.receitas, guardadas.map((r) => (mesmaCategoria(r.categoria, de) ? { ...r, categoria: para } : r)));
  }
  function acharInsumo(id: string): Insumo {
    const insumo = insumos().find((i) => i.id === id);
    if (!insumo) throw new ErroDeAcesso('Insumo não encontrado.');
    return insumo;
  }
  /** Tudo o que pode prender um insumo (receitas, estoque, tarefas da cozinha, lista de compras): ver `usosDoInsumo`. */
  const ligacoesDosInsumos = () => ({
    receitas: receitas(),
    movimentacoes: movimentacoes(),
    tarefas: ler<TarefaDeProducao[]>(CHAVES_DA_COZINHA.tarefas, () => []),
    listaDeCompras: listaDeCompras(),
  });
  /** Recusa com todos os erros da regra numa mensagem só. */
  const exigir = (erros: string[]) => {
    if (erros.length) throw new ErroDeAcesso(erros.join(' '));
  };
  /** Pedidos antigos guardavam `situacaoDoPedido`; ao ler, viram `situacaoDaEntrega` (a gravação seguinte já leva só o campo novo). */
  const comEntrega = (p: Pedido): Pedido => {
    const { situacaoDoPedido, ...resto } = p as Pedido & { situacaoDoPedido?: string };
    if (resto.situacaoDaEntrega) return resto;
    const antiga = situacaoDoPedido;
    const entrega: SituacaoDaEntrega = antiga === 'Finalizado' ? 'Entregue' : antiga === 'Pronto' || antiga === 'Em preparação' ? antiga : 'A preparar';
    return { ...resto, situacaoDaEntrega: entrega };
  };
  const pedidosSemArquivo = () => ler<Pedido[]>(CHAVES.pedidos, () => []).map(comEntrega);
  const comArquivo = (p: Pedido): Pedido => {
    if (!p.comprovante) return p;
    if (opcoes.arquivosPorEndereco) return { ...p, comprovante: { ...p.comprovante, conteudo: enderecoDoComprovante(p.id) } };
    const conteudo = ler<string>(chaveDoComprovante(p.id), () => '');
    return { ...p, comprovante: { ...p.comprovante, conteudo } };
  };
  const pedidos = () => pedidosSemArquivo().map(comArquivo);
  /** Guarda o arquivo do comprovante à parte e devolve o pedido sem ele, pronto para a lista. */
  function semArquivo(p: Pedido): Pedido {
    if (!p.comprovante) return p;
    // sem arquivo novo (a tela mandou o endereço, ou nada): o arquivo guardado fica como está
    if (ehDataUrl(p.comprovante.conteudo)) gravar(chaveDoComprovante(p.id), p.comprovante.conteudo);
    return { ...p, comprovante: { ...p.comprovante, conteudo: '' } };
  }
  const contas = () => ler<Conta[]>(CHAVES.contas, () => []);
  const veiculos = () => ler<Veiculo[]>(CHAVES.veiculos, () => []);
  const fornecedores = () => ler<Fornecedor[]>(CHAVES.fornecedores, () => []);
  const listaDeCompras = () => migrarLista(ler<ItemDaLista[]>(CHAVES.compras, () => []));
  const faltas = () => migrarFaltas(ler<FaltasDaProducao>(CHAVES.faltas, () => ({})));
  const maisNovoPrimeiro = (l: Pedido[]) => [...l].sort((a, b) => b.numero - a.numero);
  /** Só grava a lista de compras se ela mudou (verificar o estoque à toa não pode parecer uma gravação para as telas). */
  const gravarLista = (nova: ItemDaLista[]) => {
    if (JSON.stringify(nova) !== JSON.stringify(listaDeCompras())) gravar(CHAVES.compras, nova);
    return nova;
  };
  /** "Apagar dos Concluídos" destes itens: o comprado sai e a falta das partes que saíram por inteiro é desmarcada. */
  function apagarDosConcluidos(chaves: string[]) {
    const atual = listaDeCompras();
    const itens = atual.filter((i) => chaves.includes(i.chave));
    if (!itens.length) return;
    gravarLista(itens.reduce((l, i) => apagarComprado(l, i.chave), atual));
    const saem = itens.flatMap((i) => partesApagadas(i).filter((p) => origemDaProducao(p.origem)).map((p) => ({ origem: p.origem, linha: chaveDoIngrediente(i.nome, p.unidade) })));
    const novas = saem.reduce((f, s) => tirarFalta(f, s.origem, s.linha), faltas());
    if (JSON.stringify(novas) !== JSON.stringify(faltas())) gravar(CHAVES.faltas, novas);
  }

  const MENSAGEM_INSUMO_NAO_ENCONTRADO = 'Insumo não encontrado.';
  /** Lança no estoque: grava a movimentação, o saldo novo e, num insumo, refaz o alerta dele na lista de compras. */
  function lancar(nova: NovaMovimentacao): Movimentacao {
    const todas = movimentacoes();
    const doInsumo = nova?.alvo === 'insumo';
    const lista: (Insumo | Preparo)[] = doInsumo ? insumos() : preparos();
    const alvo = lista.find((x) => x.id === nova?.alvoId);
    if (!alvo) throw new ErroDeAcesso(doInsumo ? MENSAGEM_INSUMO_NAO_ENCONTRADO : 'Preparo pronto não encontrado.');
    // o custo do que está guardado; numa produção sem custo informado (a da cozinha), o retrato é o da receita de agora
    // (não o médio guardado, senão o custo nunca acompanharia o preço dos insumos)
    const custoGuardado = doInsumo ? precoPorUnidade(alvo as Insumo) : custoDoPreparo(alvo as Preparo, cadastro()).custoUnitario;
    const producaoDePreparo = !doInsumo && nova?.tipo === 'producao';
    const custoUnitario = producaoDePreparo ? custoDoPreparo({ ...(alvo as Preparo), custoReal: undefined }, cadastro()).custoUnitario : custoGuardado;
    const { movimentacao, saldo, repetida } = aplicarMovimentacao({ saldo: alvo.saldo, unidade: alvo.unidade, ultimaMovimentacaoEm: alvo.ultimaMovimentacaoEm }, todas, nova, {
      id: globalThis.crypto.randomUUID(),
      data: new Date().toISOString(),
      custoUnitario,
    });
    if (repetida) return movimentacao;
    const atualizado = { ...alvo, saldo, ultimaMovimentacaoEm: movimentacao.data };
    // a produção de um preparo refaz o custo real do que fica guardado (média ponderada com o que já havia)
    if (producaoDePreparo && movimentacao.quantidade > 0) {
      const produzido = converter(movimentacao.quantidade, movimentacao.unidade, alvo.unidade);
      (atualizado as Preparo).custoReal = custoMedio(alvo.saldo, custoGuardado, produzido, movimentacao.custoUnitario);
    }
    gravar(CHAVES.movimentacoes, [...todas, movimentacao]);
    gravar(doInsumo ? CHAVES.insumos : CHAVES.preparos, guardar(lista, atualizado));
    if (doInsumo) gravarLista(verificarInsumoNaLista(listaDeCompras(), atualizado as Insumo));
    return movimentacao;
  }

  const enviador = opcoes.enviador ?? enviadorDesligado;
  const notificacoes = () => ler<Notificacao[]>(CHAVE_DAS_NOTIFICACOES, () => []);
  /**
   * Depois de gravar pedidos que mudaram de situação: guarda na fila os avisos que ainda não existem (nunca dois do mesmo
   * tipo para o mesmo pedido) e, só se houver serviço de e-mail ligado, tenta enviar os novos. Com o serviço desligado
   * ficam pendentes. Um problema aqui nunca desfaz nem impede a gravação do pedido.
   */
  async function avisarCliente(mudancas: { antes: Pedido; depois: Pedido }[]) {
    // pendente por decisão da dona: com a chave desligada, nenhum aviso é guardado (nem a chave da fila é escrita)
    if (!NOTIFICACOES_POR_EMAIL_LIGADAS) return;
    try {
      const c = ler<Configuracao>(CHAVES.configuracao, () => ({ chavePix: '', whatsapp: '' }));
      const contexto = { enderecoRetirada: c.retirada ? textoDaRetirada({ ...ENDERECO_VAZIO, ...c.retirada }) : (c.enderecoRetirada ?? '') };
      const motivo = enviador.ligado ? undefined : (enviador.motivo ?? MOTIVO_SEM_SERVICO);
      let fila = notificacoes();
      const novas: Notificacao[] = [];
      for (const { antes, depois } of mudancas) {
        const registro = registrarNotificacoes(fila, antes, depois, { agora: new Date().toISOString(), contexto, motivo });
        fila = registro.lista;
        novas.push(...registro.novas);
      }
      if (novas.length === 0) return;
      gravar(CHAVE_DAS_NOTIFICACOES, fila);
      if (!enviador.ligado) return;
      for (const nova of novas) {
        const tentada = await tentarEnviar(nova, enviador, new Date().toISOString());
        gravar(CHAVE_DAS_NOTIFICACOES, notificacoes().map((n) => (n.id === tentada.id ? tentada : n)));
      }
    } catch (erro) {
      console.error('Não foi possível guardar a notificação por e-mail.', erro);
    }
  }
  const configuracaoDoFrete = () => configuracaoDoFreteLida(ler<Partial<ConfiguracaoDoFreteGuardada> | null>(CHAVE_DO_FRETE, () => null));
  const conjuntosProprios = () => conjuntosPropriosValidos(ler<unknown>(CHAVE_DOS_CONJUNTOS_PROPRIOS, () => []));
  const identidade = (): IdentidadeVisual => {
    const guardada = ler<Partial<IdentidadeVisual>>(CHAVE_DA_IDENTIDADE_VISUAL, () => ({}));
    const proprios = conjuntosProprios();
    const banner = bannerValido(guardada.banner);
    return {
      conjunto: resolverConjunto(guardada.conjunto, proprios).id,
      // um conjunto do sistema guardado enquanto as partes estavam separadas fica de fora (uma identidade só, 10/11/2026)
      ...(proprios.length > 0 && { proprios }),
      ...(guardada.logo && { logo: guardada.logo }),
      ...(guardada.logoEscuro && { logoEscuro: guardada.logoEscuro }),
      ...(guardada.capa && { capa: guardada.capa }),
      ...(guardada.fraseDaVitrine && { fraseDaVitrine: guardada.fraseDaVitrine }),
      ...(banner && { banner }),
    };
  };

  // usuários (contas de acesso), atribuição das entregas e acesso do entregador (a troca de situação passa pelo `mudarEmLote` de sempre)
  const entregas = criarRepositoriosDeEntregas({
    ler,
    gravar,
    pedidos: pedidosSemArquivo,
    gravarPedidos: (todos) => gravar(CHAVES.pedidos, todos),
    veiculos,
    mudarEmLote: (mudanca) => repositorios.pedidos.mudarEmLote(mudanca),
    buffet: () => {
      const { logo, logoEscuro } = identidade();
      // o nome oficial (09/11/2026), nunca o nome do PIX do Pagamento; pelo servidor, ele põe o do cadastro
      const nome = ler<Partial<Configuracao>>(CHAVES.configuracao, () => ({})).nomeOficial?.trim() ?? '';
      return { nome, ...(logo && { logo }), ...(logoEscuro && { logoEscuro }) };
    },
  });
  const { atribuirEntrega, ...gruposDeEntregas } = entregas;

  const repositorios: Repositorios = {
    ...gruposDeEntregas,
    // as avaliações dos pedidos (12/11/2026): guardadas no próprio pedido
    // ligadas ou não na loja (13/11/2026): a chave da configuração; desligadas, a avaliação nova é recusada
    avaliacoes: criarRepositoriosDeAvaliacoes({
      pedidos: pedidosSemArquivo,
      gravarPedidos: (todos) => gravar(CHAVES.pedidos, todos),
      ligadas: () => avaliacoesLigadasDe(ler<Partial<Configuracao>>(CHAVES.configuracao, () => ({})).avaliacoesLigadas),
    }),
    ...criarRepositoriosDaCozinha({
      ler,
      gravar,
      pedidos: pedidosSemArquivo,
      produtos,
      cadastro,
      movimentacoes,
      lancar,
      // todas as tarefas do pedido concluídas: o pedido passa a "Pronto" pelas regras de sempre (ou fica como está)
      aprontarPedido: async (pedidoId) => {
        const todos = pedidosSemArquivo();
        const atual = todos.find((p) => p.id === pedidoId);
        const pronto = atual && prontoPelaProducao(atual, new Date().toISOString());
        if (!pronto) return;
        gravar(CHAVES.pedidos, guardar(todos, pronto));
        // o mesmo aviso de uma troca feita à mão (na retirada, "pronto para retirada")
        await avisarCliente([{ antes: atual, depois: pronto }]);
      },
    }),
    // a importação da planilha padrão (26/10/2026): uma gravação por chave, com as mesmas regras das telas
    ...criarRepositoriosDeImportacao({
      insumos,
      cadastro,
      receitas,
      produtos,
      categorias,
      movimentacoes,
      gravarInsumos: (lista, alterados) => {
        gravar(CHAVES.insumos, lista);
        // como ao salvar um insumo: o alerta do nome antigo sai e o de cada insumo que mudou é refeito
        const semOsAntigos = nomesQueSairam(alterados).reduce((l, nome) => tirarOrigem(l, nome, ORIGEM_ESTOQUE), listaDeCompras());
        gravarLista(alterados.reduce((l, a) => verificarInsumoNaLista(l, a.depois), semOsAntigos));
      },
      gravarMovimentacoes: (lista) => gravar(CHAVES.movimentacoes, lista),
      gravarReceitas: (lista) => {
        const antes = receitas();
        gravar(CHAVES.receitas, lista);
        // as receitas criadas ou mudadas pela planilha entram nas novidades do Regra 3
        for (const r of lista) novidadeSeMudou('receita', antes.find((x) => x.id === r.id), r, r.titulo);
      },
      gravarProdutos: (alterados) => {
        let todos = produtos();
        const apagar: string[] = [];
        const mudancas: [Produto | undefined, Produto][] = [];
        for (const p of alterados) {
          const guardado = todos.find((x) => x.id === p.id);
          const pronto = produtoSemArquivos(p, guardado);
          todos = guardar(todos, pronto.produto);
          apagar.push(...pronto.apagar);
          mudancas.push([guardado, pronto.produto]);
        }
        gravar(CHAVES.produtos, todos);
        for (const [antes, depois] of mudancas) avisarSeEsgotou(antes, depois);
        for (const [antes, depois] of mudancas) novidadeSeMudou('produto', antes, depois, depois.nome);
        if (armazenamento.getItem(CHAVES.descricoesSemeadas) === null) gravar(CHAVES.descricoesSemeadas, true);
        for (const id of apagar) armazenamento.removeItem(PREFIXO_DAS_MIDIAS + id);
      },
    }),
    produtos: {
      listar: async () => produtos(),
      salvar: async (p) => void gravarProduto(p),
      criar: async (dados) => gravarProduto(novoProduto(dados, produtos().map((p) => p.id))),
      midia: async (id) => {
        if (opcoes.arquivosPorEndereco) return enderecoDaApi(`/midia/${encodeURIComponent(id)}`);
        const texto = armazenamento.getItem(PREFIXO_DAS_MIDIAS + id);
        return texto === null ? undefined : (JSON.parse(texto) as string);
      },
    },
    embalagens: {
      listar: async () => embalagens(),
      salvar: async (e) => gravar(CHAVES.embalagens, guardar(embalagensSemImagem(), embalagemSemImagem(comLinkConferido(e)))),
      // apagada de vez, como a receita (não vai para os Excluídos): a imagem sai junto
      excluir: async (id) => {
        const todas = embalagensSemImagem();
        if (typeof id !== 'string' || !todas.some((e) => e.id === id)) throw new ErroDeAcesso(MENSAGEM_EMBALAGEM_NAO_ENCONTRADA);
        if (produtos().some((p) => p.embalagemId === id)) throw new ErroDeAcesso(MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA);
        gravar(CHAVES.embalagens, todas.filter((e) => e.id !== id));
        armazenamento.removeItem(chaveDaImagemDaEmbalagem(id));
      },
    },
    fornecedores: {
      listar: async () => fornecedores(),
      garantir: async (nome) => {
        const limpo = typeof nome === 'string' ? nome.replace(/\s+/g, ' ').trim() : '';
        if (!limpo) throw new ErroDeAcesso('Informe o nome do fornecedor.');
        const lista = fornecedores();
        const existente = lista.find((f) => normalizarNome(f.nome) === normalizarNome(limpo));
        if (existente) return existente;
        const novo: Fornecedor = { id: globalThis.crypto.randomUUID(), nome: limpo };
        gravar(CHAVES.fornecedores, [...lista, novo]);
        return novo;
      },
    },
    receitas: {
      listar: async () => receitas(),
      salvar: async (r) => {
        if (ehReceitaNova(r)) exigir(validarReceita(r, cadastro()));
        const todas = receitas();
        // os passos juntos num só (14/11/2026) são guardados um por passo
        const guardada = ehReceitaNova(r) ? comPassosLimpos(r) : comPassosSeparados(r);
        gravar(CHAVES.receitas, guardar(todas, guardada));
        novidadeSeMudou('receita', todas.find((x) => x.id === r.id), guardada, guardada.titulo);
      },
      criar: async (nova) => {
        const todas = receitas();
        const receita: Receita = {
          id: criarId(nova?.titulo ?? '', todas.map((r) => r.id), 'receita'),
          titulo: (nova?.titulo ?? '').trim(),
          categoria: (nova?.categoria ?? '').trim(),
          blocos: [],
          ...(nova?.descricao?.trim() ? { descricao: nova.descricao.trim() } : {}),
          componentes: nova?.componentes ?? [],
          ...(nova?.rendimento ? { rendimento: nova.rendimento } : {}),
          ...(nova?.passos !== undefined ? { passos: nova.passos } : {}),
        };
        exigir([...validarCategoriaDaReceita(receita.categoria), ...validarReceita(receita, cadastro())]);
        const guardada = comPassosLimpos(receita);
        gravar(CHAVES.receitas, [...todas, guardada]);
        novidadeSeMudou('receita', undefined, guardada, guardada.titulo);
        return guardada;
      },
      excluir: async (id) => {
        const todas = receitas();
        if (!todas.some((r) => r.id === id)) throw new ErroDeAcesso('Receita não encontrada.');
        const usos = usosDaReceita(id, { produtos: produtos(), preparos: preparos(), tarefas: ler<TarefaDeProducao[]>(CHAVES_DA_COZINHA.tarefas, () => []) });
        if (usos.length) throw new ErroDeAcesso(mensagemDaReceitaEmUso(usos));
        gravar(CHAVES.receitas, todas.filter((r) => r.id !== id));
      },
    },
    precos: {
      obter: async () => tabelaDePrecosDosInsumos(insumos()),
      definir: async (nome, precoKg) => {
        if (!(typeof precoKg === 'number' && Number.isFinite(precoKg) && precoKg >= 0)) throw new ErroDeAcesso('O preço não pode ser negativo.');
        gravar(CHAVES.insumos, aplicarPrecosAntigos(insumos(), { [nome.replace(/\s+/g, ' ').trim()]: precoKg }));
      },
    },
    insumos: {
      listar: async () => insumos(),
      salvar: async (dados) => {
        const todos = insumos();
        const atual = dados?.id === undefined ? undefined : todos.find((i) => i.id === dados.id);
        if (dados?.id !== undefined && !atual) throw new ErroDeAcesso('Insumo não encontrado.');
        exigir(validarInsumo(dados ?? {}, todos));
        const salvo = atual ? atualizarInsumo(atual, dados) : novoInsumo(dados, todos.map((i) => i.id));
        gravar(CHAVES.insumos, guardar(todos, salvo));
        // renomeado: o alerta pendente que estava no nome antigo sai, e o do nome novo é refeito
        const semOAntigo = atual && chaveDoInsumo(atual.nome) !== chaveDoInsumo(salvo.nome) ? tirarOrigem(listaDeCompras(), chaveDoInsumo(atual.nome), ORIGEM_ESTOQUE) : listaDeCompras();
        // "Não uso" (pedido da dona de 03/11/2026): ao marcar, sai da lista tudo o que era automático (o manual e o comprado
        // ficam); ao desmarcar, o alerta do estoque é refeito logo abaixo
        const marcouNaoUso = salvo.naoUso === true && atual?.naoUso !== true;
        const semOsAutomaticos = marcouNaoUso ? tirarAutomaticosDoItem(semOAntigo, chaveDoInsumo(salvo.nome)) : semOAntigo;
        gravarLista(verificarInsumoNaLista(semOsAutomaticos, salvo));
        return salvo;
      },
      registrarDaPlanilha: async (itens) => {
        if (!Array.isArray(itens)) throw new ErroDeAcesso('Lista de itens inválida.');
        const dasReceitas = new Set(insumosDasReceitas(receitas()).map((i) => chaveDoInsumo(i.nome)));
        const comMovimentacao = new Set(movimentacoes().filter((m) => m.alvo === 'insumo').map((m) => m.alvoId));
        // o que a dona excluiu não volta (a menos que ela o crie de novo pela tela)
        const excluidos = new Set(insumosExcluidos());
        const presentes = new Set(insumos().flatMap(chavesDoInsumo));
        const aRegistrar = itens.filter((i) => !(excluidos.has(chaveDoInsumo(String(i?.nome ?? ''))) && !presentes.has(chaveDoInsumo(String(i?.nome ?? '')))));
        const { insumos: novos, relatorio, mudou } = registrarItensDaPlanilha(insumos(), aRegistrar, dasReceitas, comMovimentacao);
        if (mudou) gravar(CHAVES.insumos, novos);
        return relatorio;
      },
      aplicarPrecosDeBase: async (precos) => {
        if (!Array.isArray(precos)) throw new ErroDeAcesso('Lista de preços inválida.');
        const { insumos: novos, relatorio, mudou } = aplicarPrecosDeBase(insumos(), precos);
        if (mudou) gravar(CHAVES.insumos, novos);
        return relatorio;
      },
      usos: async (id) => usosDoInsumo(acharInsumo(id), ligacoesDosInsumos()),
      excluir: async (id) => {
        const insumo = acharInsumo(id);
        if (usosDoInsumo(insumo, ligacoesDosInsumos()).length) throw new ErroDeAcesso(MENSAGEM_INSUMO_EM_USO);
        gravar(CHAVES.insumos, insumos().filter((i) => i.id !== id));
        gravar(CHAVES.insumosExcluidos, [...new Set([...insumosExcluidos(), ...chavesDoInsumo(insumo)])]);
      },
      definirAtivo: async (id, ativo) => {
        const todos = insumos();
        const atual = acharInsumo(id);
        const { ativo: _marca, ...semMarca } = atual;
        const salvo: Insumo = ativo === false ? { ...semMarca, ativo: false } : semMarca;
        gravar(CHAVES.insumos, guardar(todos, salvo));
        // desativado não pede compra: o alerta pendente do estoque sai; reativado, volta a ser conferido
        gravarLista(ativo === false ? tirarOrigem(listaDeCompras(), chaveDoInsumo(salvo.nome), ORIGEM_ESTOQUE) : verificarInsumoNaLista(listaDeCompras(), salvo));
        return salvo;
      },
    },
    preparos: {
      listar: async () => {
        const c = cadastro();
        const todas = movimentacoes();
        const todosOsProdutos = produtos();
        const demanda = demandaDosPreparos(pedidosSemArquivo(), todosOsProdutos, c, ler<TarefaDeProducao[]>(CHAVES_DA_COZINHA.tarefas, () => []));
        return c.preparos.map((p): PreparoComCusto => {
          const { custoUnitario, calculado, origem } = custoDoPreparo(p, c);
          const daDemanda = demanda[p.id] ?? 0;
          return {
            ...p,
            custoAtual: custoUnitario,
            custoCalculado: calculado,
            origemDoCusto: origem,
            usos: usosDoPreparo(p, c.receitas, todas),
            rendimento: rendimentoDoPreparo(p, c.receitas),
            usadoEm: ondeOPreparoEUsado(p, c.receitas, todosOsProdutos),
            demanda: daDemanda,
            resumo: resumoDoPreparo(p, todas),
          };
        });
      },
      produzir: async (dados) => {
        const chave = (dados?.chaveDaOperacao ?? '').trim();
        if (!chave) throw new ErroDeAcesso('A produção precisa da chave da operação.');
        // repetição (dois cliques, tentar de novo depois de uma falha): a produção já lançada volta como está
        const ja = movimentacoes().find((m) => m.chaveDaOperacao === chave);
        if (ja) {
          const baixas = movimentacoes().filter((m) => m.chaveDaOperacao.startsWith(`${chave}|baixa|`));
          return { producao: ja, baixas, custoUnitario: ja.custoUnitario, repetida: true };
        }
        // tudo conferido antes (falta, unidade, receita sem rendimento): uma recusa não muda nada
        const plano = planejarProducao(dados, cadastro());
        const origem = origemDaProducaoDoPreparo(plano.preparo.id);
        const responsavel = dados.responsavel;
        const observacao = `Produção de ${plano.preparo.nome}${plano.vezes ? ` (receita feita ${String(plano.vezes).replace('.', ',')} ${plano.vezes === 1 ? 'vez' : 'vezes'})` : ' (sem receita: nenhum insumo baixado)'}.`;
        const baixas = plano.baixas.map((b) =>
          lancar({
            alvo: b.tipo,
            alvoId: b.id!,
            tipo: 'consumo',
            quantidade: b.quantidade,
            unidade: b.unidade as Unidade,
            origem,
            chaveDaOperacao: chaveDaBaixaDaProducao(chave, b.tipo, b.id!),
            responsavel,
            observacao,
          }),
        );
        const producao = lancar({
          alvo: 'preparo',
          alvoId: plano.preparo.id,
          tipo: 'producao',
          quantidade: plano.produzido,
          unidade: plano.preparo.unidade,
          origem,
          chaveDaOperacao: chave,
          responsavel,
          ...(plano.custoUnitario !== null ? { custoUnitario: plano.custoUnitario } : {}),
          observacao: [observacao, dados.observacao?.trim()].filter(Boolean).join(' '),
        });
        return { producao, baixas, custoUnitario: producao.custoUnitario, repetida: false };
      },
      excluir: async (id) => {
        const todos = preparos();
        const preparo = todos.find((p) => p.id === id);
        if (!preparo) throw new ErroDeAcesso('Preparo pronto não encontrado.');
        if (usosDoPreparo(preparo, receitas(), movimentacoes()).length) throw new ErroDeAcesso(MENSAGEM_PREPARO_EM_USO);
        gravar(CHAVES.preparos, todos.filter((p) => p.id !== id));
      },
      definirAtivo: async (id, ativo) => {
        const todos = preparos();
        const atual = todos.find((p) => p.id === id);
        if (!atual) throw new ErroDeAcesso('Preparo pronto não encontrado.');
        const { ativo: _antigo, ...semMarca } = atual;
        const salvo: Preparo = ativo === false ? { ...semMarca, ativo: false } : semMarca;
        gravar(CHAVES.preparos, guardar(todos, salvo));
        return salvo;
      },
      salvar: async (dados) => {
        const todos = preparos();
        exigir(validarPreparo(dados ?? {}, todos));
        const atual = dados.id === undefined ? undefined : todos.find((x) => x.id === dados.id);
        if (dados.id !== undefined && !atual) throw new ErroDeAcesso('Preparo pronto não encontrado.');
        const receita = dados.receitaId ? receitas().find((r) => r.id === dados.receitaId) : undefined;
        if (dados.receitaId && !receita) throw new ErroDeAcesso('A receita deste preparo não existe mais.');
        if (receita && dados.blocoDaReceita !== undefined && !receita.blocos[dados.blocoDaReceita]) throw new ErroDeAcesso('Preparo da receita inválido.');
        const mesma = !atual || mesmaGrandeza(atual.unidade, dados.unidade);
        if (atual && !mesma && atual.ultimaMovimentacaoEm !== undefined) throw new ErroDeAcesso(MENSAGEM_UNIDADE_COM_MOVIMENTACAO.replace('insumo', 'preparo'));
        const validade = dados.validade?.trim();
        const armazenamento = dados.armazenamento?.trim();
        const salvo: Preparo = {
          id: atual?.id ?? criarId(dados.nome, todos.map((x) => x.id), 'preparo'),
          nome: dados.nome.replace(/\s+/g, ' ').trim(),
          unidade: dados.unidade,
          ...(receita ? { receitaId: receita.id } : {}),
          ...(receita && dados.blocoDaReceita !== undefined ? { blocoDaReceita: dados.blocoDaReceita } : {}),
          custoUnitario: dados.custoUnitario ?? atual?.custoUnitario ?? 0,
          ...(validade ? { validade } : {}),
          ...(armazenamento ? { armazenamento } : {}),
          ...(dados.estoqueMinimo !== undefined ? { estoqueMinimo: dados.estoqueMinimo } : {}),
          // o custo real das produções fica (convertido para a unidade nova, na mesma medida)
          ...(atual?.custoReal !== undefined && mesma ? { custoReal: atual.custoReal / converter(1, atual.unidade, dados.unidade) } : {}),
          saldo: atual && mesma ? converter(atual.saldo, atual.unidade, dados.unidade) : 0,
          ...(atual?.ultimaMovimentacaoEm !== undefined ? { ultimaMovimentacaoEm: atual.ultimaMovimentacaoEm } : {}),
          // editar não reativa: o desativado continua desativado
          ...(atual?.ativo === false ? { ativo: false } : {}),
        };
        gravar(CHAVES.preparos, guardar(todos, salvo));
        return salvo;
      },
    },
    estoque: {
      movimentacoes: async (filtro) =>
        movimentacoes()
          .filter((m) => (filtro?.alvo === undefined || m.alvo === filtro.alvo) && (filtro?.alvoId === undefined || m.alvoId === filtro.alvoId))
          .reverse(),
      lancar: async (nova) => lancar(nova),
      conferir: async () => {
        const todas = movimentacoes();
        const alvos = [...insumos().map((i) => ({ alvo: 'insumo' as const, x: i })), ...preparos().map((p) => ({ alvo: 'preparo' as const, x: p }))];
        return alvos
          .map(({ alvo, x }) => ({ alvo, alvoId: x.id, nome: x.nome, saldo: x.saldo, pelasMovimentacoes: saldoPelasMovimentacoes(todas, alvo, x.id, x.unidade) }))
          .filter((c) => Math.abs(c.saldo - c.pelasMovimentacoes) > 1e-6);
      },
      inventario: async (dados) => {
        const inventarioId = typeof dados?.inventarioId === 'string' ? dados.inventarioId.trim().slice(0, 100) : '';
        if (!inventarioId || !Array.isArray(dados?.linhas)) throw new ErroDeAcesso('Movimentação inválida.');
        const responsavel = typeof dados.responsavel === 'string' ? dados.responsavel.trim() : '';
        if (dados.linhas.length && !responsavel) throw new ErroDeAcesso(MENSAGEM_SEM_RESPONSAVEL);
        const resumo = { ajustados: 0, iguais: 0, recusados: [] as { insumoId: string; erro: string }[] };
        // o mesmo insumo duas vezes na mesma chamada: vale a última contagem
        const linhas = [...new Map(dados.linhas.map((l) => [l?.insumoId, l] as const)).values()];
        // uma leitura e uma gravação por chave, como a importação do estoque: com quase dois mil insumos, lançar linha a
        // linha relia e regravava as listas inteiras a cada linha. A regra de cada linha é a mesma do `lancar`.
        const todas = [...movimentacoes()];
        const lista = [...insumos()];
        const indiceDe = new Map(lista.map((i, n) => [i.id, n]));
        const lancadas = new Set(todas.map((m) => m.chaveDaOperacao));
        const alterados = new Map<string, Insumo>();
        for (const linha of linhas) {
          const insumoId = typeof linha?.insumoId === 'string' ? linha.insumoId : '';
          try {
            // só os insumos que a tela do Inventário mostra: ativos e sem "Não uso"
            const indice = indiceDe.get(insumoId);
            const insumo = indice === undefined ? undefined : lista[indice];
            if (indice === undefined || !insumo || !insumoAtivo(insumo) || insumo.naoUso) throw new ErroDeAcesso(MENSAGEM_INSUMO_NAO_ENCONTRADO);
            // salvar de novo: o ajuste desta linha já foi lançado (conta como ajustado, sem lançar outra vez)
            const chave = chaveDaLinhaDoInventario(inventarioId, insumoId);
            if (!lancadas.has(chave)) {
              const { movimentacao, saldo, repetida } = aplicarMovimentacao(
                { saldo: insumo.saldo, unidade: insumo.unidade, ultimaMovimentacaoEm: insumo.ultimaMovimentacaoEm },
                todas,
                movimentacaoDoInventario(inventarioId, linha, responsavel),
                { id: globalThis.crypto.randomUUID(), data: new Date().toISOString(), custoUnitario: precoPorUnidade(insumo) },
              );
              if (!repetida) {
                todas.push(movimentacao);
                lancadas.add(chave);
                lista[indice] = { ...insumo, saldo, ultimaMovimentacaoEm: movimentacao.data };
                alterados.set(insumoId, lista[indice]);
              }
            }
            resumo.ajustados++;
          } catch (erro) {
            // só a recusa da regra fica na linha; uma falha ao gravar (ou outra qualquer) para tudo e sobe
            if (!(erro instanceof ErroDeAcesso) || erro instanceof ErroDeGravacao) throw erro;
            if (erro.message === MENSAGEM_CONTADO_IGUAL) resumo.iguais++;
            else resumo.recusados.push({ insumoId, erro: erro.message });
          }
        }
        // como o `lancar`: a movimentação, o saldo novo e o alerta de cada insumo que mudou na lista de compras
        if (alterados.size) {
          gravar(CHAVES.movimentacoes, todas);
          gravar(CHAVES.insumos, lista);
          gravarLista([...alterados.values()].reduce((l, i) => verificarInsumoNaLista(l, i), listaDeCompras()));
        }
        return resumo;
      },
    },
    planosDeEvento: {
      // só a leitura; um dado estragado não derruba a Lista de Compras
      listar: async () => {
        const todos = planosDeEvento();
        return Array.isArray(todos) ? todos.filter((p) => p && typeof p.id === 'string' && typeof p.nome === 'string') : [];
      },
    },
    pedidos: {
      listar: async () => maisNovoPrimeiro(pedidos()),
      // o arquivo do comprovante só dos pedidos que voltam (na API sem estado, cada arquivo é uma leitura do Storage)
      daConta: async (contaId) => maisNovoPrimeiro(pedidosSemArquivo().filter((p) => p.contaId === contaId).map(comArquivo)),
      obter: async (id) => {
        const pedido = pedidosSemArquivo().find((p) => p.id === id);
        return pedido && comArquivo(pedido);
      },
      // o pedido de teste (12/11/2026): o mesmo caminho de `criar`, com a marca (que nunca vem de quem chama `criar`)
      criarDeTeste: async (novo) => {
        const deTeste = { ...novo };
        PEDIDOS_DE_TESTE.add(deTeste);
        return repositorios.pedidos.criar(deTeste);
      },
      criar: async (entrada) => {
        // a marca de teste só pelo `criarDeTeste` (nunca pelo que a tela manda) e a avaliação nunca nasce com o pedido
        const ehTeste = PEDIDOS_DE_TESTE.has(entrada);
        const { teste: _teste, avaliacao: _avaliacao, ...semMarcas } = entrada;
        let novo: NovoPedido = semMarcas;
        // A vitrine fechada (06/11/2026), pela chave ou pelo horário de agora em São Paulo: nenhum pedido novo.
        if (!situacaoDaVitrine(ler<Configuracao>(CHAVES.configuracao, () => ({ chavePix: '', whatsapp: '' })).vitrineAberta, new Date()).aberta)
          throw new ErroDeAcesso(MENSAGEM_VITRINE_FECHADA);
        // Uma sacola antiga pode trazer um produto que esgotou ou saiu do catálogo: o pedido não nasce com ele.
        const catalogo = produtos();
        const aVenda = (id: string) => {
          const produto = catalogo.find((p) => p.id === id);
          return produto !== undefined && estaAVenda(produto);
        };
        if (novo.itens.some((i) => !aVenda(i.produtoId))) throw new ErroForaDeVenda();
        // PIX só fecha com o comprovante anexado.
        if (novo.formaDePagamento === 'pix' && !novo.comprovante?.conteudo) throw new ErroDeAcesso(MENSAGEM_PEDIDO_PIX_SEM_COMPROVANTE);
        // A observação do cliente (10/11/2026): texto simples, até 500 letras; vazia, o pedido não guarda o campo.
        if (novo.observacoes !== undefined) {
          const { observacoes, ...semObservacao } = novo;
          const limpa = typeof observacoes === 'string' ? observacoesLimpas(observacoes) : undefined;
          if (limpa && limpa.length > MAXIMO_DAS_OBSERVACOES) throw new ErroDeAcesso(MENSAGEM_OBSERVACAO_LONGA);
          novo = limpa ? { ...semObservacao, observacoes: limpa } : semObservacao;
        }
        // O que o cliente informou sobre o recebimento é conferido de novo aqui (a tela já confere antes).
        if (novo.horarioParaReceber !== undefined) exigir(Object.values(errosDoHorario(novo.horarioParaReceber ?? {})));
        if (novo.responsavelPeloRecebimento !== undefined) exigir(Object.values(errosDoResponsavel(novo.responsavelPeloRecebimento ?? {})));
        // A retirada (16/10/2026): quem retira e o horário escolhido, conferido de novo pelo horário de funcionamento de agora.
        if (novo.entrega?.tipo === 'retirada') {
          if (novo.responsavelPelaRetirada !== undefined) exigir(Object.values(errosDoResponsavelPelaRetirada(novo.responsavelPelaRetirada ?? {})));
          const horario = ler<Configuracao>(CHAVES.configuracao, () => ({ chavePix: '', whatsapp: '' })).horarioDeRetirada;
          if (horarioConfigurado(horario)) {
            if (!horarioDaRetiradaValido(horario, novo.horarioDaRetirada, new Date())) throw new ErroDeAcesso(MENSAGEM_HORARIO_INDISPONIVEL);
          } else if (novo.horarioDaRetirada !== undefined) {
            const { horarioDaRetirada: _semHorario, ...combinar } = novo;
            novo = combinar;
          }
        } else if (novo.responsavelPelaRetirada !== undefined || novo.horarioDaRetirada !== undefined) {
          const { responsavelPelaRetirada: _r, horarioDaRetirada: _h, ...semRetirada } = novo;
          novo = semRetirada;
        }
        // O cupom de desconto (04/11/2026): refeito aqui, na hora do pedido (o código e o desconto da tela não valem).
        // O uso é contado na mesma gravação do pedido: na API sem estado, dois pedidos ao mesmo tempo gravam a mesma
        // chave dos cupons e o segundo roda de novo (conflito), já vendo o uso do primeiro; o limite nunca passa.
        let cuponsComUso: Cupom[] | undefined;
        if (novo.cupom !== undefined) {
          const cupons = ler<Cupom[]>(CHAVES.cupons, () => []);
          const cupom = acharCupom(cupons, typeof novo.cupom?.codigo === 'string' ? novo.cupom.codigo : '');
          const { subtotal } = totais(novo.itens);
          const conta = aplicarCupom(cupom, subtotal, new Date());
          if ('recusa' in conta) throw new ErroDeAcesso(conta.recusa);
          novo = { ...novo, cupom: cupomDoPedido(cupom!, conta.desconto), ...totais(novo.itens, novo.frete, conta.desconto) };
          cuponsComUso = cupons.map((c) => (c.id === cupom!.id ? { ...c, usos: c.usos + 1 } : c));
        }
        // Contador permanente: o número de um pedido apagado de vez (ou na lixeira) nunca volta. Sem contador, parte do
        // maior número guardado. Os pedidos novos começam em 5400; os que já existem ficam com o número que têm.
        // Vários buffets (28/10/2026): na API sem estado o primeiro número é o do buffet (`primeiroNumeroDoPedido`).
        const piso = opcoes.primeiroNumeroDoPedido ?? PRIMEIRO_NUMERO_DE_PEDIDO;
        const proximoPelosDados = () =>
          proximoNumeroDoPedido(Math.max(ler<number>(CHAVES.ultimoNumero, () => 0), pedidosSemArquivo().reduce((maior, p) => Math.max(maior, p.numero), 0)), piso);
        // Com o contador do banco (fase B2), o número vem dele, nunca abaixo do próximo pelos dados. A lista é lida depois
        // dessa espera e não há outra espera até gravar: duas criações juntas nunca levam o mesmo número.
        const reservado = opcoes.reservarNumeroDoPedido ? await opcoes.reservarNumeroDoPedido(proximoPelosDados()) : 0;
        const todos = pedidosSemArquivo();
        const numero = Math.max(reservado, proximoPelosDados());
        const pedido: Pedido = {
          ...novo,
          id: globalThis.crypto.randomUUID(),
          numero,
          criadoEm: new Date().toISOString(),
          ...(ehTeste && { teste: true as const }),
        };
        gravar(CHAVES.pedidos, [...todos, semArquivo(pedido)]);
        gravar(CHAVES.ultimoNumero, numero);
        if (cuponsComUso) gravar(CHAVES.cupons, cuponsComUso);
        registrarNaCaixa({ tipo: 'pedido-novo', pedidoId: pedido.id, numero });
        return pedido;
      },
      salvar: async (p) => {
        const todos = pedidosSemArquivo();
        // O preparo só começa com o pagamento confirmado. Vale só quando a entrega muda: dados antigos continuam abrindo.
        const guardado = todos.find((x) => x.id === p.id);
        // Pedido cancelado não muda de situação; e só `reabrir` tira o cancelamento (uma tela com o pedido antigo não o apaga).
        if (guardado?.cancelamento && (guardado.situacaoDaEntrega !== p.situacaoDaEntrega || guardado.situacaoDoPagamento !== p.situacaoDoPagamento))
          throw new ErroDeAcesso(MENSAGEM_PEDIDO_CANCELADO);
        if (guardado?.cancelamento) p = { ...p, cancelamento: guardado.cancelamento };
        // O frete fica o da hora do pedido: nenhuma gravação depois troca (nem tira) o que foi calculado.
        if (guardado) {
          const { frete: _enviado, ...semFrete } = p;
          p = guardado.frete ? { ...semFrete, frete: guardado.frete } : semFrete;
          // o cupom também (04/11/2026): o desconto fica o da hora do pedido
          const { cupom: _cupomEnviado, ...semCupom } = p;
          p = guardado.cupom ? { ...semCupom, cupom: guardado.cupom } : semCupom;
        }
        // a avaliação e a marca de teste (12/11/2026) ficam as guardadas: só os métodos de `avaliacoes` mudam a avaliação
        {
          const { avaliacao: _avaliacao, teste: _teste, ...semMarcas } = p;
          p = { ...semMarcas, ...(guardado?.avaliacao && { avaliacao: guardado.avaliacao }), ...(guardado?.teste && { teste: true as const }) };
        }
        // A retirada não ganha veículo nem quem leva por aqui (nem trocando a modalidade na mesma gravação).
        if (ehRetirada(guardado ?? p) || ehRetirada(p)) {
          const ganhouVeiculo = !!p.veiculoId && p.veiculoId !== guardado?.veiculoId;
          const ganhouQuemLeva = !!p.atribuicao && JSON.stringify(p.atribuicao) !== JSON.stringify(guardado?.atribuicao);
          if (ganhouVeiculo || ganhouQuemLeva) throw new ErroDeAcesso(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
        }
        if (guardado && guardado.situacaoDaEntrega !== p.situacaoDaEntrega && !podeMudarEntrega({ ...guardado, situacaoDoPagamento: p.situacaoDoPagamento }, p.situacaoDaEntrega))
          throw new ErroDeAcesso(MENSAGEM_AGUARDANDO_CONFIRMACAO);
        gravar(CHAVES.pedidos, guardar(todos, semArquivo(p)));
        if (guardado) await avisarCliente([{ antes: guardado, depois: p }]);
      },
      mudarEmLote: async (mudanca) => {
        const { ids, campo, valor } = mudanca ?? {};
        if (!Array.isArray(ids) || !situacaoValida(campo, valor)) throw new ErroDeAcesso('Mudança em lote inválida.');
        let todos = pedidosSemArquivo();
        const resultados: ResultadoDaMudanca[] = [];
        const mudados: { antes: Pedido; depois: Pedido }[] = [];
        for (const id of [...new Set(ids)]) {
          const atual = todos.find((p) => p.id === id);
          if (!atual) {
            resultados.push({ id: String(id), alterado: false, motivo: MENSAGEM_PEDIDO_NAO_ENCONTRADO });
            continue;
          }
          const { pedido, resultado } = mudarSituacao(atual, campo, valor);
          resultados.push(resultado);
          if (resultado.alterado) todos = guardar(todos, pedido);
          if (resultado.alterado) mudados.push({ antes: atual, depois: pedido });
        }
        // uma gravação só, e só se algum pedido mudou
        if (resultados.some((r) => r.alterado)) gravar(CHAVES.pedidos, todos);
        await avisarCliente(mudados);
        return resultados;
      },
      atribuirEntrega,
      cancelar: async (id, dados) => {
        const todos = pedidosSemArquivo();
        const atual = todos.find((p) => p.id === id);
        if (!atual) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
        let cancelado: Pedido;
        try {
          cancelado = cancelarPedido(atual, dados, new Date().toISOString());
        } catch (erro) {
          throw new ErroDeAcesso(erro instanceof Error ? erro.message : String(erro));
        }
        if (cancelado !== atual) {
          // o cupom usado volta a ter o uso (decisão da dona de 04/11/2026), nunca abaixo de zero
          const cupons = atual.cupom ? ler<Cupom[]>(CHAVES.cupons, () => []) : [];
          const doPedido = atual.cupom && acharCupom(cupons, atual.cupom.codigo);
          gravar(CHAVES.pedidos, guardar(todos, cancelado));
          if (doPedido) gravar(CHAVES.cupons, guardar(cupons, { ...doPedido, usos: Math.max(doPedido.usos - 1, 0) }));
          // "Encomenda #{n} cancelada" na caixa de entrada do buffet, a cada vez que ele cancela (decisão da dona, 09/11/2026)
          registrarNaCaixa({ tipo: 'pedido-cancelado', pedidoId: cancelado.id, numero: cancelado.numero });
          // um aviso "pedido cancelado" na caixa de saída, uma vez só por pedido (reabrir e cancelar de novo não repete)
          await avisarCliente([{ antes: atual, depois: cancelado }]);
        }
        return cancelado;
      },
      reabrir: async (id) => {
        const todos = pedidosSemArquivo();
        const atual = todos.find((p) => p.id === id);
        if (!atual) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
        const reaberto = reabrirPedido(atual);
        if (reaberto !== atual) {
          // o cupom do pedido conta o uso de novo (decisão da dona de 04/11/2026): sem uso sobrando, o pedido não reabre;
          // o cupom apagado nesse meio-tempo não muda nada
          const cupons = atual.cupom ? ler<Cupom[]>(CHAVES.cupons, () => []) : [];
          const doPedido = atual.cupom && acharCupom(cupons, atual.cupom.codigo);
          if (doPedido && doPedido.limiteDeUsos !== undefined && doPedido.usos >= doPedido.limiteDeUsos) throw new ErroDeAcesso(MENSAGEM_CUPOM_ESGOTADO);
          gravar(CHAVES.pedidos, guardar(todos, reaberto));
          if (doPedido) gravar(CHAVES.cupons, guardar(cupons, { ...doPedido, usos: doPedido.usos + 1 }));
        }
        return reaberto;
      },
      excluir: async (id) => gravar(CHAVES.pedidos, pedidosSemArquivo().map((p) => (p.id === id ? { ...p, excluidoEm: new Date().toISOString() } : p))),
      restaurar: async (id) =>
        gravar(
          CHAVES.pedidos,
          pedidosSemArquivo().map((p) => {
            if (p.id !== id) return p;
            const { excluidoEm: _fora, ...ativo } = p;
            return ativo;
          }),
        ),
      apagar: async (id) => {
        gravar(CHAVES.pedidos, pedidosSemArquivo().filter((p) => p.id !== id));
        armazenamento.removeItem(chaveDoComprovante(id));
      },
    },
    contas: {
      criar: async ({ nome, sobrenome, email, senha }) => {
        const emailLimpo = normalizarEmail(email);
        const resumo = await resumoDaSenha(senha);
        const todas = contas(); // lido depois do await, para não perder conta criada no intervalo
        if (todas.some((c) => c.email === emailLimpo)) throw new ErroDeAcesso('Já existe uma conta com esse e-mail.');
        const conta: Conta = { id: globalThis.crypto.randomUUID(), nome, sobrenome, email: emailLimpo, resumoDaSenha: resumo };
        gravar(CHAVES.contas, [...todas, conta]);
        return conta;
      },
      entrar: async (email, senha) => {
        const emailLimpo = normalizarEmail(email);
        const resumo = await resumoDaSenha(senha);
        const conta = contas().find((c) => c.email === emailLimpo && c.resumoDaSenha === resumo);
        if (!conta) throw new ErroDeAcesso('E-mail ou senha incorretos.');
        return conta;
      },
      obter: async (id) => contas().find((c) => c.id === id),
      salvar: async (c) => gravar(CHAVES.contas, guardar(contas(), c)),
    },
    configuracao: {
      obter: async () => {
        const c = ler<Configuracao>(CHAVES.configuracao, () => ({ chavePix: '', whatsapp: '' }));
        // Enquanto a dona não salvar Configurações, o endereço de retirada vem da antiga Agenda (se houver).
        const daAgenda = () => ler<{ enderecoRetirada?: string }>(CHAVES.agendaAntiga, () => ({})).enderecoRetirada?.trim() ?? '';
        // Já em campos: o texto sai deles. Dado antigo: o texto único fica como está e vem também no campo Endereço.
        if (c.retirada) {
          const retirada = { ...ENDERECO_VAZIO, ...c.retirada };
          return { ...c, retirada, enderecoRetirada: textoDaRetirada(retirada) };
        }
        const texto = (c.enderecoRetirada ?? daAgenda()).trim();
        return { ...c, retirada: enderecoDoTextoAntigo(texto), enderecoRetirada: texto };
      },
      salvar: async (recebida) => {
        if (recebida.horarioDeRetirada !== undefined) exigir(errosDoHorarioDeFuncionamento(recebida.horarioDeRetirada));
        // os destaques de "Todas" (12/11/2026): os novos são conferidos nos produtos; os de produtos que saíram somem
        const destaques = destaquesGuardaveis(recebida.destaquesNaCategoria, destaquesDe(ler<Partial<Configuracao>>(CHAVES.configuracao, () => ({})).destaquesNaCategoria), produtos());
        exigir([
          ...errosDoContatoPublico(recebida.contatoPublico),
          ...errosDoModoDaVitrine(recebida.modoDaVitrine),
          ...errosDaVitrineAberta(recebida.vitrineAberta),
          ...errosDeComoMostrarTodas(recebida.comoMostrarTodas),
          ...destaques.erros,
        ]);
        const comDestaques = destaques.destaques === undefined ? recebida : { ...recebida, destaquesNaCategoria: destaques.destaques };
        // os contatos ficam guardados já limpos (o @ e os links viram o perfil; o site leva o https://)
        const c =
          comDestaques.contatoPublico === undefined
            ? comDestaques
            : { ...comDestaques, contatoPublico: lerContatoPublico(comDestaques.contatoPublico as unknown as Record<string, unknown>).contato };
        gravar(CHAVES.configuracao, c.retirada ? { ...c, enderecoRetirada: textoDaRetirada(c.retirada) } : c);
      },
    },
    veiculos: {
      listar: async () => veiculos(),
      salvar: async (v) => gravar(CHAVES.veiculos, guardar(veiculos(), v)),
      remover: async (id) => gravar(CHAVES.veiculos, veiculos().filter((v) => v.id !== id)),
    },
    compras: {
      listar: async () => listaDeCompras(),
      gerarDoPax: async (pessoas, linhas) => {
        if (!(Number.isInteger(pessoas) && pessoas > 0 && pessoas <= 100_000)) throw new ErroDeAcesso('Informe o PAX (pessoas), inteiro e maior que zero.');
        if (!Array.isArray(linhas)) throw new ErroDeAcesso('Lista de compras inválida.');
        for (const l of linhas)
          if (!(l && typeof l.nome === 'string' && l.nome.trim() && typeof l.unidade === 'string' && l.unidade.trim() && typeof l.quantidade === 'number' && Number.isFinite(l.quantidade) && l.quantidade >= 0))
            throw new ErroDeAcesso('Cada item precisa de nome, unidade e quantidade (zero ou mais).');
        const origem = origemDoPax(pessoas);
        let lista = listaDeCompras();
        // uma lista de PAX por vez: o pendente de outro PAX sai (o comprado fica)
        const outras = new Set(lista.flatMap((i) => i.partes.map((p) => p.origem)).filter((o) => tipoDaOrigem(o) === 'pax' && o !== origem));
        for (const o of outras) lista = listaComOEvento(lista, [], o);
        // "Não uso" não entra por evento nem PAX (pedido da dona de 03/11/2026)
        gravarLista(listaComOEvento(lista, semOsNaoUsados(linhas, insumos()), origem));
      },
      adicionar: async (ingrediente, origem) => {
        // "Não uso" não entra por pedido nem Ordem de Produção (pedido da dona de 03/11/2026); o manual tem o seu próprio caminho
        if (insumoSemUso(insumos(), ingrediente.nome)) return;
        gravar(CHAVES.compras, adicionarNaLista(listaDeCompras(), ingrediente, origem));
        // só as origens da Produção marcam a falta na linha do produto
        if (origemDaProducao(origem)) gravar(CHAVES.faltas, porFalta(faltas(), origem, chaveDoIngrediente(ingrediente.nome, ingrediente.unidade)));
      },
      remover: async (chave) => {
        gravar(CHAVES.compras, tirarItem(listaDeCompras(), chave));
        gravar(CHAVES.faltas, tirarFaltasDoItem(faltas(), chave));
      },
      removerOrigem: async (chave, origem, unidade) => {
        gravar(CHAVES.compras, tirarOrigem(listaDeCompras(), chave, origem, unidade));
        // sem unidade, desmarca todas as linhas do ingrediente nessa produção
        const linhas = (faltas()[origem] ?? []).filter((c) => (unidade === undefined ? c.split('|')[0] === chave : c === chaveDoIngrediente(chave, unidade)));
        gravar(CHAVES.faltas, linhas.reduce((f, c) => tirarFalta(f, origem, c), faltas()));
      },
      comprar: async (chave) => gravar(CHAVES.compras, marcarComoComprado(listaDeCompras(), chave)),
      desfazerCompra: async (chave) => {
        const item = listaDeCompras().find((i) => i.chave === chave);
        if (!item) return;
        gravar(CHAVES.compras, desfazerCompra(listaDeCompras(), chave));
        const daProducao = item.partes.filter((p) => origemDaProducao(p.origem));
        gravar(CHAVES.faltas, daProducao.reduce((f, p) => porFalta(f, p.origem, chaveDoIngrediente(item.nome, p.unidade)), faltas()));
      },
      apagarComprado: async (chave) => apagarDosConcluidos([chave]),
      limparComprados: async () => apagarDosConcluidos(listaDeCompras().map((i) => i.chave)),
      faltas: async () => faltas(),
      adicionarManual: async (item) => gravar(CHAVES.compras, adicionarManual(listaDeCompras(), item)),
      definirQuantidade: async (chave, origem, unidade, quantidade) => gravar(CHAVES.compras, definirQuantidade(listaDeCompras(), chave, origem, unidade, quantidade)),
      definirTotal: async (chave, quantidade, unidade) => gravar(CHAVES.compras, definirTotal(listaDeCompras(), chave, quantidade, unidade)),
      verificarEstoque: async () => gravarLista(verificarEstoqueNaLista(listaDeCompras(), insumos().filter(insumoAtivo))),
      registrarEntrada: async (chave, entrada = {}) => {
        const item = listaDeCompras().find((i) => i.chave === chave);
        if (!item) throw new ErroDeAcesso('Este item não está mais na lista de compras.');
        if (!esperaEntrada(item)) throw new ErroDeAcesso('Não há compra deste item esperando a entrada no estoque.');
        const insumo = insumoPeloNome(insumos(), item.nome);
        if (!insumo) throw new ErroDeAcesso(`Cadastre o insumo "${item.nome}" antes de registrar a entrada no estoque.`);
        let quantidade = entrada.quantidade;
        const unidade = entrada.quantidade === undefined ? insumo.unidade : (entrada.unidade ?? insumo.unidade);
        if (quantidade === undefined) {
          const compradas = aguardandoEntrada(item);
          if (compradas.some((c) => !mesmaGrandeza(c.unidade, insumo.unidade)))
            throw new ErroDeAcesso(`Informe a quantidade comprada em ${insumo.unidade}: a lista está em outra medida.`);
          quantidade = compradas.reduce((s, c) => s + converter(c.quantidade, c.unidade, insumo.unidade), 0);
          if (!(quantidade > 0)) throw new ErroDeAcesso('Informe a quantidade comprada.');
        }
        // O item pode ter saído da lista e voltado (o alerta acabou e recomeçou; item manual pedido de novo): a conta das
        // entradas dele recomeça do zero, mas as compras já lançadas com esta origem continuam no histórico. A chave
        // nunca repete a de uma entrada antiga, senão a compra nova seria tomada por repetida e não entraria no estoque.
        const origem = `compra:${item.chave}`;
        const jaLancadas = movimentacoes().filter((m) => m.origem === origem).length;
        const movimentacao = lancar({
          alvo: 'insumo',
          alvoId: insumo.id,
          tipo: 'compra',
          quantidade,
          unidade,
          origem,
          chaveDaOperacao: chaveDaEntrada({ chave: item.chave, entradas: Math.max(item.entradas ?? 0, jaLancadas) }),
          responsavel: entrada.responsavel,
          custoUnitario: entrada.custoUnitario,
        });
        // a compra entrou: marca no item e refaz o alerta do insumo com o saldo novo
        gravar(CHAVES.compras, marcarEntrada(listaDeCompras(), chave));
        const comSaldo = insumos().find((i) => i.id === insumo.id);
        if (comSaldo) gravarLista(verificarInsumoNaLista(listaDeCompras(), comSaldo));
        return movimentacao;
      },
      adicionarFaltasDaReceita: async (receitaId, fator = 1) => {
        const receita = receitas().find((r) => r.id === receitaId);
        if (!receita) throw new ErroDeAcesso('Receita não encontrada.');
        if (!(typeof fator === 'number' && Number.isFinite(fator) && fator > 0)) throw new ErroDeAcesso('A quantidade de receitas precisa ser maior que zero.');
        const todas = faltasDaReceita(receita, cadastro(), fator);
        const origem = origemDaReceita(receita.id);
        // preparo pronto em falta não se compra: produz-se; só os insumos vão para a lista
        const lista = todas
          .filter((f) => f.tipo === 'insumo' && f.falta > 0)
          .filter((f) => !insumoSemUso(insumos(), f.nome))
          .reduce<ItemDaLista[]>((l, f) => adicionarNaLista(l, { nome: f.nome, unidade: f.unidade, quantidade: f.falta }, origem), listaDeCompras());
        gravarLista(lista);
        return todas;
      },
    },
    notificacoes: {
      listar: async () => maisNovaPrimeiro(notificacoes()),
      doPedido: async (pedidoId) => maisNovaPrimeiro(notificacoes().filter((n) => n.pedidoId === pedidoId)),
      servico: async () => (enviador.ligado ? { ligado: true } : { ligado: false, motivo: enviador.motivo ?? MOTIVO_SEM_SERVICO }),
    },
    frete: {
      obter: async () => configuracaoDoFrete(),
      // liga sozinho quando o servidor tem a chave do mapa, a não ser que o buffet tenha desmarcado; o frete próprio
      // (valor fixo, 04/11/2026) não precisa do mapa
      ligado: async () => {
        const config = configuracaoDoFrete();
        return config.modo === 'proprio' || (config.calcularPorDistancia && !!opcoes.medidorDeDistancia);
      },
      salvar: async (c) => {
        exigir(errosDaConfiguracaoDoFrete(c ?? {}));
        const saida = c.saida && Object.values(c.saida).some((v) => typeof v === 'string' && v.trim()) ? { ...ENDERECO_VAZIO, ...c.saida } : undefined;
        // os números de uma regra gravada antes de 04/11/2026 continuam guardados (sem valer)
        const guardada = configuracaoDoFreteParaGuardar(c, saida, ler<Partial<ConfiguracaoDoFreteGuardada> | null>(CHAVE_DO_FRETE, () => null));
        gravar(CHAVE_DO_FRETE, guardada);
        return configuracaoDoFreteLida(guardada);
      },
      calcular: async (endereco, limite) => {
        const calculadoEm = new Date().toISOString();
        const aCombinar = (motivo: Extract<FreteDoPedido, { situacao: 'a-combinar' }>['motivo'], distanciaKm?: number): FreteDoPedido => ({
          situacao: 'a-combinar',
          motivo,
          ...(distanciaKm !== undefined && { distanciaKm }),
          calculadoEm,
        });
        const config = configuracaoDoFrete();
        // desligado: nada vai ao mapa
        if (config.modo === 'sistema' && !config.calcularPorDistancia) return aCombinar('desligado');
        if (!enderecoCompletoParaOFrete(endereco)) return aCombinar('endereco-incompleto');
        // frete próprio (04/11/2026): o valor fixo para qualquer entrega, sem medir a distância
        if (config.modo === 'proprio' && config.valorProprio !== undefined) return { situacao: 'calculado', valor: config.valorProprio, calculadoEm };
        // a saída das entregas: a do Frete ou, sem ela, o endereço de retirada
        const retirada = (await repositorios.configuracao.obter()).retirada;
        const origem = config.saida && enderecoCompletoParaOFrete(config.saida) ? config.saida : retirada;
        if (!enderecoCompletoParaOFrete(origem)) return aCombinar('sem-saida');
        const medidor = opcoes.medidorDeDistancia;
        if (!medidor) return aCombinar('sem-servico');
        const medida = await medidor.medir(origem, { ...ENDERECO_VAZIO, ...endereco }, { limitarPor: limite?.limitarPor });
        if (!('km' in medida)) return aCombinar(medida.motivo);
        const regra = regraDoPedido(config);
        const conta = valorDoFrete(medida.km, regra);
        if (!conta.dentro) return aCombinar('acima-do-limite', medida.km);
        return { situacao: 'calculado', valor: conta.valor, distanciaKm: medida.km, regra, calculadoEm };
      },
    },
    cupons: {
      listar: async () => ler<Cupom[]>(CHAVES.cupons, () => []),
      salvar: async (c) => {
        const guardados = ler<Cupom[]>(CHAVES.cupons, () => []);
        const pronto = cupomParaGuardar(c, guardados);
        if ('erro' in pronto) throw new ErroDeAcesso(pronto.erro);
        gravar(CHAVES.cupons, guardar(guardados, pronto.cupom));
        return pronto.cupom;
      },
      // só confere: o uso é contado ao criar o pedido
      conferir: async (codigo, subtotalDosProdutos) => {
        const cupom = acharCupom(ler<Cupom[]>(CHAVES.cupons, () => []), typeof codigo === 'string' ? codigo : '');
        const subtotal = typeof subtotalDosProdutos === 'number' && Number.isFinite(subtotalDosProdutos) ? Math.max(subtotalDosProdutos, 0) : 0;
        const conta = aplicarCupom(cupom, subtotal, new Date());
        if ('recusa' in conta) throw new ErroDeAcesso(conta.recusa);
        return cupomDoPedido(cupom!, conta.desconto);
      },
    },
    categorias: {
      listar: async () => categorias(),
      criar: async (nome) => gravarCategorias(criarCategoria(categorias(), nome)),
      renomear: async (antigo, novo) => {
        const r = renomearCategoria(categorias(), antigo, novo);
        if ('erro' in r) throw new ErroDeAcesso(r.erro);
        if (r.antigo !== r.novo) trocarCategoria(r.antigo, r.novo);
        // o ícone vai junto com o nome novo
        const icone = iconeDe(iconesDasCategorias(), r.antigo);
        const lista = gravarCategorias(r);
        if (icone) gravarIcones({ ...iconesDasCategorias(), [r.novo]: icone });
        return lista;
      },
      excluir: async (nome, destino) => {
        const r = excluirMovendo(categorias(), nome, categoriaEmUso(nome), destino);
        if ('erro' in r) throw new ErroDeAcesso(r.erro);
        if (r.destino !== undefined) trocarCategoria(nome, r.destino);
        const lista = gravarCategorias(r);
        // o ícone da que saiu também sai
        gravarIcones(iconesDasCategorias());
        return lista;
      },
      mover: async (nome, direcao) => gravarCategorias({ lista: moverCategoria(categorias(), nome, direcao) }),
      icones: async () => iconesDasCategorias(),
      definirIcone: async (nome, icone) => {
        const r = definirIcone(iconesDasCategorias(), categorias(), nome, icone);
        if ('erro' in r) throw new ErroDeAcesso(r.erro);
        return gravarIcones(r.mapa);
      },
    },
    identidade: {
      obter: async () => identidade(),
      salvar: async (nova) => {
        exigir(errosDaIdentidade(nova ?? {}, conjuntosProprios()));
        // os dois logos (fundo claro e fundo escuro) e a capa da vitrine do mesmo jeito, cada arquivo na sua chave
        const atual = identidade();
        const trocar = (arquivo: string | null | undefined, chave: string, guardado: IdentidadeVisual['logo']): IdentidadeVisual['logo'] => {
          if (arquivo === null) {
            armazenamento.removeItem(chave);
            return undefined;
          }
          if (typeof arquivo !== 'string') return guardado;
          gravar(chave, arquivo);
          return { tipo: lerDataUrl(arquivo)!.tipo, versao: globalThis.crypto.randomUUID() };
        };
        const logo = trocar(nova.logo, CHAVE_DO_LOGO_DO_BUFFET, atual.logo);
        const logoEscuro = trocar(nova.logoEscuro, CHAVE_DO_LOGO_ESCURO_DO_BUFFET, atual.logoEscuro);
        let capa = trocar(nova.capa, CHAVE_DA_CAPA_DO_BUFFET, atual.capa);
        // o banner (10/11/2026): os arquivos novos como as mídias dos produtos; as guardadas que saíram são apagadas
        let banner = atual.banner;
        if (nova.banner !== undefined) {
          const guardadas = [...(atual.banner?.midias ?? []), ...(capa ? [{ id: ID_DA_CAPA, tipo: capa.tipo }] : [])];
          exigir(errosDoBanner(nova.banner, guardadas.map((m) => m.id)));
          const midias = nova.banner.midias.map((m): MidiaDoBanner => {
            if ('id' in m) return guardadas.find((g) => g.id === m.id)!;
            const id = globalThis.crypto.randomUUID();
            gravar(PREFIXO_DAS_MIDIAS + id, m.conteudo);
            return { id, tipo: lerDataUrl(m.conteudo)!.tipo };
          });
          for (const antiga of atual.banner?.midias ?? []) if (antiga.id !== ID_DA_CAPA && !midias.some((m) => m.id === antiga.id)) armazenamento.removeItem(PREFIXO_DAS_MIDIAS + antiga.id);
          // a foto de capa de antes que saiu do banner sai também (o banner é o que aparece no lugar dela)
          if (capa && !midias.some((m) => m.id === ID_DA_CAPA)) capa = trocar(null, CHAVE_DA_CAPA_DO_BUFFET, capa);
          banner = { modo: nova.banner.modo, passagem: nova.banner.passagem, midias };
        }
        // a frase fica no próprio objeto: sem campo, vale a guardada; vazia, sai
        const fraseDaVitrine = nova.fraseDaVitrine === undefined ? atual.fraseDaVitrine : fraseDaVitrineLimpa(nova.fraseDaVitrine);
        // os conjuntos próprios ficam na chave deles: aqui só o escolhido, os dados dos logos e da capa e a frase
        gravar(CHAVE_DA_IDENTIDADE_VISUAL, {
          conjunto: nova.conjunto,
          ...(logo && { logo }),
          ...(logoEscuro && { logoEscuro }),
          ...(capa && { capa }),
          ...(fraseDaVitrine && { fraseDaVitrine }),
          ...(banner && { banner }),
        });
        return identidade();
      },
      salvarConjunto: async (dados) => {
        const proprios = conjuntosProprios();
        if (dados?.id !== undefined && !proprios.some((p) => p.id === dados.id)) throw new ErroDeAcesso(MENSAGEM_CONJUNTO_NAO_ENCONTRADO);
        exigir(errosDoConjuntoProprio(dados ?? {}, proprios));
        const conjunto: ConjuntoProprio = { id: dados.id ?? globalThis.crypto.randomUUID(), nome: dados.nome.trim(), cor: dados.cor.trim().toLowerCase() };
        gravar(CHAVE_DOS_CONJUNTOS_PROPRIOS, guardar(proprios, conjunto));
        return { conjunto, identidade: identidade() };
      },
      removerConjunto: async (id) => {
        const proprios = conjuntosProprios();
        if (!proprios.some((p) => p.id === id)) throw new ErroDeAcesso(MENSAGEM_CONJUNTO_NAO_ENCONTRADO);
        // primeiro as telas voltam para o padrão (se usavam este), depois o conjunto sai
        const guardada = ler<Partial<IdentidadeVisual>>(CHAVE_DA_IDENTIDADE_VISUAL, () => ({}));
        if (guardada.conjunto === id) gravar(CHAVE_DA_IDENTIDADE_VISUAL, { ...guardada, conjunto: CONJUNTO_PADRAO });
        gravar(CHAVE_DOS_CONJUNTOS_PROPRIOS, proprios.filter((p) => p.id !== id));
        return identidade();
      },
    },
  };
  return repositorios;
}
