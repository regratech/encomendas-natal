import { itensDaComanda, pedidoProntoNaCozinha, pendenciasDaComanda, primeiroNome, type ItemDaComanda } from '@/dominio/comandas';
import { ErroDeAcesso } from '@/dominio/erros';
import type { Movimentacao, NovaMovimentacao } from '@/dominio/estoque';
import type { Cadastro } from '@/dominio/fichas';
import { converter, ehUnidade, mesmaGrandeza, type Unidade } from '@/dominio/insumos';
import type { Pedido, SituacaoDaEntrega } from '@/dominio/pedidos';
import { entraNaProducao } from '@/dominio/producao';
import type { Produto } from '@/dominio/produtos';
import type { HorarioParaReceber } from '@/dominio/recebimento';
import { rotuloDoHorarioDaRetirada } from '@/dominio/retirada';
import {
  chaveDaDevolucao,
  chaveDaProducao,
  chaveDoConsumo,
  conferirTarefa,
  exigirTransicao,
  linhasBaixadas,
  MENSAGEM_PEDIDO_FORA_DA_PRODUCAO,
  MENSAGEM_RESPONSAVEL_DO_CANCELAMENTO,
  novasTarefas,
  origemDaTarefa,
  planoDaBaixa,
  preparoDaEtapa,
  tarefaAberta,
  validarDevolucoes,
  validarMembro,
  type ConferenciaDaTarefa,
  type DadosDoMembro,
  type DecisaoNaFalta,
  type Devolucao,
  type EstadoDaTarefa,
  type EtapaEscolhida,
  type EventoDaTarefa,
  type LinhaDaBaixa,
  type MembroDaCozinha,
  type TarefaDeProducao,
} from '@/dominio/tarefas';

/** Onde o pedido da tarefa está agora. Fora de `em-producao`, a tela avisa (a tarefa não some nem muda sozinha). */
export type SituacaoDoPedidoDaTarefa = 'em-producao' | 'cancelado' | 'lixeira' | 'entregue' | 'pagamento-nao-confirmado' | 'apagado';

/**
 * A tarefa como as telas (Produção e Cozinha) a leem. Do pedido vem só o que a cozinha precisa: o número, como e quando
 * ele sai e as observações do cliente sobre o preparo. Nada de cliente, endereço, preço ou custo.
 */
export interface TarefaNoQuadro extends TarefaDeProducao {
  pedido: { numero: number; situacao: SituacaoDoPedidoDaTarefa; tipo?: 'entrega' | 'retirada'; data?: string; horario?: string; observacoes?: string };
  responsavel?: Pick<MembroDaCozinha, 'id' | 'nome' | 'funcao'>;
  /** O que a tarefa vai usar e o estoque de agora (só enquanto a baixa não foi feita: Planejada e Liberada). */
  conferencia?: ConferenciaDaTarefa;
  /** O Preparo Pronto que guarda o que esta etapa produz, quando há um cadastrado. */
  preparoDaEtapa?: { id: string; nome: string; unidade: Unidade };
}

/**
 * A comanda da cozinha (pedido da dona de 14/10/2026): o pedido inteiro, como a cozinha precisa dele. Do cliente, só o
 * primeiro nome; nada de endereço, telefone, preço, custo ou pagamento. Cada produto vem com as etapas da receita, o
 * que já está pronto no estoque e o que dá para fazer agora (`itensDaComanda`).
 */
export interface ComandaDaCozinha {
  pedidoId: string;
  numero: number;
  /** Só o primeiro nome do cliente. */
  cliente: string;
  situacao: SituacaoDoPedidoDaTarefa;
  situacaoDaEntrega: SituacaoDaEntrega;
  tipo?: 'entrega' | 'retirada';
  data?: string;
  horario?: string;
  /** A preferência de horário que o cliente informou (não é um horário confirmado). */
  horarioParaReceber?: HorarioParaReceber;
  /** Na retirada (16/10/2026): o dia e o horário escolhidos, já escritos ("Quinta-Feira, 24/12 às 10:30" ou a combinar). */
  horarioDaRetirada?: string;
  observacoes?: string;
  itens: ItemDaComanda<TarefaNoQuadro>[];
  /** Todos os produtos prontos na cozinha (a montagem concluída em todas as unidades). */
  pronta: boolean;
  /** O pedido de teste da administradora da plataforma (12/11/2026): a marca "Teste" na comanda. */
  teste?: true;
}

/** Quem está fazendo, quando a tela sabe (o nome da conta da cozinha que entrou); senão vale o responsável da tarefa. */
export interface DadosDaEtapa {
  pedidoId: string;
  produtoId: string;
  bloco: number;
  responsavel?: string;
}

export interface RepositoriosDaCozinha {
  /**
   * Tarefas de produção. Cada uma é de um pedido, um produto e uma etapa da receita. Decisão da dona (13/10/2026): a
   * baixa do estoque fica no início da tarefa na cozinha, como está. O estoque só é baixado em
   * `iniciar` (Liberada → Em Andamento), uma vez só: cada linha tem a sua `chaveDaOperacao` e a tarefa guarda a baixa.
   * Repetir `liberar`, `iniciar`, `concluir` ou `cancelar` numa tarefa que já está no estado devolve a tarefa como está.
   *
   * Desde 14/10/2026 a cozinha trabalha pelas comandas: `comandas` traz os pedidos inteiros; `comecarEtapa` cria a
   * tarefa da etapa (com as unidades que ainda não estão em tarefa) e a inicia; `concluirEtapa` conclui o que está em
   * andamento. `planejar`, `liberar` e `recolher` ficam para os dados antigos.
   */
  tarefas: {
    /** Todas, a mais nova por último, prontas para as telas (`TarefaNoQuadro`). */
    listar(): Promise<TarefaNoQuadro[]>;
    /**
     * As comandas da cozinha: os pedidos com pagamento confirmado, fora da lixeira e ainda não entregues (e o pedido
     * cancelado enquanto tiver tarefa em curso, para ela ser resolvida). As que faltam fazer primeiro, pela data.
     */
    comandas(): Promise<ComandaDaCozinha[]>;
    /**
     * A cozinha começa uma etapa: a etapa precisa estar "A Fazer" (o que ela usa já pronto). Cria a tarefa com as
     * unidades sem tarefa (e inicia as antigas ainda paradas); baixa o estoque uma vez só. Com falta, recusa antes de
     * mudar qualquer coisa, a não ser que `seFaltar` seja `baixar-o-que-existe`. Repetir não baixa de novo.
     */
    comecarEtapa(dados: DadosDaEtapa & { seFaltar?: DecisaoNaFalta }): Promise<TarefaDeProducao[]>;
    /**
     * Conclui o que está em andamento na etapa. Com `preparo`, o que foi feito entra em Preparos Prontos (dividido
     * entre as tarefas da etapa, uma vez só cada). Repetir não muda nada.
     */
    concluirEtapa(dados: DadosDaEtapa & { preparo?: { quantidade: number; unidade?: string } }): Promise<TarefaDeProducao[]>;
    /**
     * "Concluir Tudo" da comanda inteira: etapa por etapa, na ordem de fazer, começa o que está "A Fazer" (com a baixa
     * de sempre, uma vez só, por `comecarEtapa`) e conclui o que está em andamento (por `concluirEtapa`; a etapa com
     * Preparo Pronto registra nele o que foi feito). Com falta no estoque, para ali (o que já foi feito fica feito), a
     * não ser que `seFaltar` seja `baixar-o-que-existe`. Repetir não baixa nada de novo. "Concluir Comanda" desde
     * 15/10/2026: se no fim ainda sobrar etapa por fazer, recusa dizendo qual (`MENSAGEM_COMANDA_INCOMPLETA`), em vez de
     * deixar a tela dizer "Concluída" pela metade.
     */
    concluirComanda(dados: { pedidoId: string; responsavel?: string; seFaltar?: DecisaoNaFalta }): Promise<TarefaDeProducao[]>;
    /** Cria as tarefas das etapas escolhidas de um produto de um pedido (Planejada, ou já Liberada com `liberar`). */
    planejar(nova: { pedidoId: string; produtoId: string; etapas: EtapaEscolhida[]; liberar?: boolean }): Promise<TarefaDeProducao[]>;
    liberar(id: string): Promise<TarefaDeProducao>;
    /** Liberada → Planejada (ainda sem baixa). */
    recolher(id: string): Promise<TarefaDeProducao>;
    /** Encarrega alguém da equipe (ou ninguém, com `null`). */
    atribuir(id: string, membroId: string | null): Promise<TarefaDeProducao>;
    /**
     * O responsável de UMA etapa da comanda (15/10/2026): alguém ativo da Equipe da Cozinha, ou ninguém com `null`.
     * Fica guardado com a etapa (vale também para a tarefa que ainda vai nascer ao começar) e passa para as tarefas em
     * curso dela. Não começa, não conclui e não muda nenhuma outra etapa. Etapa pronta ou que não precisa ser feita recusa.
     */
    atribuirEtapa(dados: { pedidoId: string; produtoId: string; bloco: number; membroId: string | null }): Promise<ResponsavelDaEtapa | null>;
    /**
     * A cozinha começa: baixa do estoque o que a etapa usa (insumos, e Preparos Prontos no lugar dos insumos deles).
     * Com falta, recusa com a lista do que falta, a não ser que `seFaltar` seja `baixar-o-que-existe`.
     */
    iniciar(id: string, opcoes?: { seFaltar?: DecisaoNaFalta }): Promise<TarefaDeProducao>;
    /** Conclui; com `preparo`, registra a produção em Preparos Prontos (movimentação `producao`, uma vez). */
    concluir(id: string, opcoes?: { preparo?: { quantidade: number; unidade?: string } }): Promise<TarefaDeProducao>;
    /**
     * Cancela. Depois da baixa, nada volta sozinho: pede o nome de quem cancela e, para cada item baixado, quanto volta
     * ao estoque (`devolucoes`; zero vale). Cada devolução é um ajuste de entrada, com histórico.
     */
    cancelar(id: string, dados?: { responsavel?: string; motivo?: string; devolucoes?: Devolucao[] }): Promise<TarefaDeProducao>;
  };
  /** A equipe da cozinha: nome e função. Não se apaga ninguém (o histórico continua com o nome): desativa-se. */
  equipeDaCozinha: { listar(): Promise<MembroDaCozinha[]>; salvar(dados: DadosDoMembro): Promise<MembroDaCozinha> };
}

export const MENSAGEM_TAREFA_DE_PEDIDO_CANCELADO = 'O pedido desta tarefa está cancelado.';
export const MENSAGEM_ETAPA_DO_ESTOQUE = 'Esta etapa vem pronta do estoque: não precisa ser feita.';
export const MENSAGEM_ETAPA_NAO_COMECOU = 'Esta etapa ainda não começou.';
export const MENSAGEM_COMANDA_INCOMPLETA = 'A comanda não ficou pronta. Ainda falta:';
export const MENSAGEM_ETAPA_PRONTA_SEM_RESPONSAVEL = 'Esta etapa já está pronta: o responsável não muda mais.';
export const MENSAGEM_ETAPA_SEM_FAZER = 'Esta etapa não precisa ser feita: não tem responsável.';
/**
 * `responsaveis`: quem responde por cada etapa da comanda (pedido, produto e etapa), escolhido antes ou durante o
 * trabalho. Uma lista pequena, guardada no banco com os outros dados da cozinha.
 */
export const CHAVES_DA_COZINHA = { tarefas: 'encomendas:tarefas-de-producao', equipe: 'encomendas:equipe-da-cozinha', responsaveis: 'encomendas:responsaveis-das-etapas' };

/** A pessoa da equipe que responde pela etapa, como as telas a mostram. */
export type ResponsavelDaEtapa = Pick<MembroDaCozinha, 'id' | 'nome' | 'funcao'>;
/** Uma etapa com responsável escolhido. */
interface ResponsavelGuardado {
  id: string;
  pedidoId: string;
  produtoId: string;
  bloco: number;
  membroId: string;
  em: string;
}
const idDaEtapa = (d: { pedidoId: string; produtoId: string; bloco: number }) => `${d.pedidoId}|${d.produtoId}|${d.bloco}`;

/** O que os repositórios de sempre emprestam: ler e gravar, os cadastros e o lançamento no estoque (o único que muda saldo). */
export interface BaseDaCozinha {
  ler<T>(chave: string, padrao: () => T): T;
  gravar(chave: string, valor: unknown): void;
  pedidos(): Pedido[];
  produtos(): Produto[];
  cadastro(): Cadastro;
  movimentacoes(): Movimentacao[];
  lancar(nova: NovaMovimentacao): Movimentacao;
  /**
   * Leva o pedido a "Pronto" pelas regras de sempre da entrega, se ele puder ir (ver `prontoPelaProducao`). Chamado
   * quando a cozinha termina o pedido (`pedidoProntoNaCozinha`); repetir não muda nada.
   */
  aprontarPedido?(pedidoId: string): void | Promise<void>;
}

export function criarRepositoriosDaCozinha(base: BaseDaCozinha): RepositoriosDaCozinha {
  const tarefas = () => base.ler<TarefaDeProducao[]>(CHAVES_DA_COZINHA.tarefas, () => []);
  const equipe = () => base.ler<MembroDaCozinha[]>(CHAVES_DA_COZINHA.equipe, () => []);
  const responsaveis = () => base.ler<ResponsavelGuardado[]>(CHAVES_DA_COZINHA.responsaveis, () => []);
  const agora = () => new Date().toISOString();
  const comoResponsavel = (m: MembroDaCozinha): ResponsavelDaEtapa => ({ id: m.id, nome: m.nome, funcao: m.funcao });
  /**
   * Quem responde pela etapa: o escolhido para ela; sem escolha, o da tarefa mais nova da etapa (dados de antes de
   * 15/10/2026, quando se encarregava só a tarefa).
   */
  function responsavelDaEtapa(d: { pedidoId: string; produtoId: string; bloco: number }, dela: readonly TarefaDeProducao[]): ResponsavelDaEtapa | undefined {
    const pessoas = equipe();
    const escolhido = responsaveis().find((r) => r.id === idDaEtapa(d));
    const membroId = escolhido?.membroId ?? [...dela].reverse().find((t) => t.estado !== 'Cancelada' && t.responsavelId)?.responsavelId;
    const membro = membroId ? pessoas.find((m) => m.id === membroId) : undefined;
    return membro ? comoResponsavel(membro) : undefined;
  }

  function achar(id: string): TarefaDeProducao {
    const tarefa = tarefas().find((t) => t.id === id);
    if (!tarefa) throw new ErroDeAcesso('Tarefa não encontrada.');
    return tarefa;
  }
  function guardar(tarefa: TarefaDeProducao): TarefaDeProducao {
    base.gravar(CHAVES_DA_COZINHA.tarefas, tarefas().map((t) => (t.id === tarefa.id ? tarefa : t)));
    return tarefa;
  }
  const com = (t: TarefaDeProducao, estado: EstadoDaTarefa, evento: Omit<EventoDaTarefa, 'em'>, extra: Partial<TarefaDeProducao> = {}): TarefaDeProducao => ({
    ...t,
    ...extra,
    estado,
    historico: [...t.historico, { em: agora(), ...evento }],
  });
  /** Quem fez: o nome que a tela mandou (a conta da cozinha) ou, sem ele, a pessoa da equipe encarregada da tarefa. */
  const nomeDoResponsavel = (t: TarefaDeProducao, quem?: string) => (quem ?? '').trim() || equipe().find((m) => m.id === t.responsavelId)?.nome || '';
  const descricao = (t: TarefaDeProducao) => `Pedido #${t.pedidoNumero}: ${t.etapa}`;

  /** O que esta tarefa já tirou do estoque (pelas movimentações com a chave dela), na unidade do saldo de cada item. */
  function jaBaixado(t: TarefaDeProducao): Record<string, number> {
    const origem = origemDaTarefa(t.id);
    const mapa: Record<string, number> = {};
    for (const m of base.movimentacoes())
      if (m.origem === origem && m.tipo === 'consumo') mapa[`${m.alvo}|${m.alvoId}`] = (mapa[`${m.alvo}|${m.alvoId}`] ?? 0) + Math.abs(converter(m.quantidade, m.unidade, m.unidadeDoSaldo));
    return mapa;
  }

  function situacaoDoPedido(p: Pedido | undefined): SituacaoDoPedidoDaTarefa {
    if (!p) return 'apagado';
    if (p.excluidoEm) return 'lixeira';
    if (p.cancelamento) return 'cancelado';
    if (p.situacaoDaEntrega === 'Entregue') return 'entregue';
    return entraNaProducao(p) ? 'em-producao' : 'pagamento-nao-confirmado';
  }

  /** Tarefa de pedido cancelado não anda (liberar, iniciar): fica como está até o pedido ser reaberto. */
  function exigirPedidoNaoCancelado(t: TarefaDeProducao): void {
    if (base.pedidos().find((p) => p.id === t.pedidoId)?.cancelamento) throw new ErroDeAcesso(MENSAGEM_TAREFA_DE_PEDIDO_CANCELADO);
  }
  /** Depois de concluir ou cancelar uma tarefa: com o pedido todo pronto na cozinha, ele passa a "Pronto". */
  async function conferirPedidoPronto(t: TarefaDeProducao): Promise<TarefaDeProducao> {
    const pedido = base.pedidos().find((p) => p.id === t.pedidoId);
    if (pedido && pedidoProntoNaCozinha(pedido, tarefas(), base.produtos(), base.cadastro().receitas)) await base.aprontarPedido?.(t.pedidoId);
    return t;
  }

  /** As tarefas prontas para as telas: o retrato do pedido (sem cliente nem valores), o responsável e a conferência. */
  function noQuadro(todas: readonly TarefaDeProducao[]): TarefaNoQuadro[] {
    const cadastro = base.cadastro();
    const pedidos = base.pedidos();
    const pessoas = equipe();
    return todas.map((t): TarefaNoQuadro => {
      const pedido = pedidos.find((p) => p.id === t.pedidoId);
      const responsavel = pessoas.find((m) => m.id === t.responsavelId);
      const preparo = preparoDaEtapa(cadastro.preparos, t.receitaId, t.bloco);
      return {
        ...t,
        pedido: {
          numero: t.pedidoNumero,
          situacao: situacaoDoPedido(pedido),
          ...(pedido?.entrega?.tipo ? { tipo: pedido.entrega.tipo } : {}),
          ...(pedido?.entrega?.data ? { data: pedido.entrega.data } : {}),
          ...(pedido?.entrega?.horario ? { horario: pedido.entrega.horario } : {}),
          ...(pedido?.observacoes ? { observacoes: pedido.observacoes } : {}),
        },
        ...(responsavel ? { responsavel: { id: responsavel.id, nome: responsavel.nome, funcao: responsavel.funcao } } : {}),
        ...(t.estado === 'Planejada' || t.estado === 'Liberada' ? { conferencia: conferirTarefa(t, cadastro) } : {}),
        ...(preparo ? { preparoDaEtapa: { id: preparo.id, nome: preparo.nome, unidade: preparo.unidade } } : {}),
      };
    });
  }

  async function liberar(id: string): Promise<TarefaDeProducao> {
    const t = achar(id);
    if (t.estado === 'Liberada') return t;
    exigirTransicao(t.estado, 'Liberada');
    exigirPedidoNaoCancelado(t);
    return guardar(com(t, 'Liberada', { acao: 'Liberada' }));
  }

  async function iniciar(id: string, opcoes: { seFaltar?: DecisaoNaFalta } = {}, quem?: string): Promise<TarefaDeProducao> {
    const t = achar(id);
    // repetição (recarregar a página, clicar duas vezes, reprocessar): a baixa já está feita e não se repete
    if (t.estado === 'Em Andamento') return t;
    exigirTransicao(t.estado, 'Em Andamento');
    exigirPedidoNaoCancelado(t);
    const conferencia = conferirTarefa(t, base.cadastro(), jaBaixado(t));
    const plano = planoDaBaixa(conferencia, opcoes?.seFaltar); // com falta e sem a decisão: recusa, nada muda
    const responsavel = nomeDoResponsavel(t, quem);
    const linhas = plano.linhas.map((l): LinhaDaBaixa => {
      if (!(l.baixado > 0) || l.alvoId === null) return l;
      const m = base.lancar({
        alvo: l.alvo,
        alvoId: l.alvoId,
        tipo: 'consumo',
        quantidade: l.baixado,
        unidade: l.unidade as Unidade,
        origem: origemDaTarefa(t.id),
        chaveDaOperacao: chaveDoConsumo(t.id, l.alvo, l.alvoId),
        responsavel,
        observacao: descricao(t),
      });
      // o que de fato saiu é o que a movimentação diz (numa repetição, a movimentação antiga)
      const baixado = Math.abs(converter(m.quantidade, m.unidade, l.unidade));
      return { ...l, baixado, faltou: Math.max(0, l.necessario - baixado) };
    });
    const faltas = linhas.filter((l) => l.faltou > 1e-9 || l.problema).length;
    return guardar(
      com(
        t,
        'Em Andamento',
        { acao: 'Iniciada', ...(responsavel ? { responsavel } : {}), detalhe: faltas ? `Estoque baixado com falta em ${faltas} ${faltas === 1 ? 'item' : 'itens'}, por decisão do responsável.` : 'Estoque baixado.' },
        { baixa: { em: agora(), decisao: plano.decisao, linhas } },
      ),
    );
  }

  async function concluir(id: string, opcoes: { preparo?: { quantidade: number; unidade?: string } } = {}, quem?: string): Promise<TarefaDeProducao> {
    const t = achar(id);
    if (t.estado === 'Concluída') return t;
    exigirTransicao(t.estado, 'Concluída');
    const responsavel = nomeDoResponsavel(t, quem);
    let producaoRegistrada: TarefaDeProducao['producaoRegistrada'];
    if (opcoes?.preparo) {
      const preparo = preparoDaEtapa(base.cadastro().preparos, t.receitaId, t.bloco);
      if (!preparo) throw new ErroDeAcesso('Esta etapa não tem um preparo pronto cadastrado.');
      const unidade = opcoes.preparo.unidade ?? preparo.unidade;
      if (!ehUnidade(unidade)) throw new ErroDeAcesso('Informe a unidade (g, kg, ml, L ou und).');
      const m = base.lancar({
        alvo: 'preparo',
        alvoId: preparo.id,
        tipo: 'producao',
        quantidade: opcoes.preparo.quantidade,
        unidade,
        origem: origemDaTarefa(t.id),
        chaveDaOperacao: chaveDaProducao(t.id),
        responsavel,
        observacao: descricao(t),
      });
      producaoRegistrada = { em: m.data, preparoId: preparo.id, nome: preparo.nome, quantidade: Math.abs(m.quantidade), unidade: m.unidade };
    }
    return conferirPedidoPronto(
      guardar(
        com(
          t,
          'Concluída',
          { acao: 'Concluída', ...(responsavel ? { responsavel } : {}), ...(producaoRegistrada ? { detalhe: `Entrou em preparos prontos: ${producaoRegistrada.nome}.` } : {}) },
          producaoRegistrada ? { producaoRegistrada } : {},
        ),
      ),
    );
  }

  /** O pedido de uma etapa pedida pela cozinha: existe, não está cancelado e está na produção. */
  function pedidoDaEtapa(pedidoId: string): Pedido {
    const pedido = base.pedidos().find((p) => p.id === pedidoId);
    if (!pedido) throw new ErroDeAcesso('Pedido não encontrado.');
    if (pedido.cancelamento) throw new ErroDeAcesso(MENSAGEM_TAREFA_DE_PEDIDO_CANCELADO);
    if (!entraNaProducao(pedido)) throw new ErroDeAcesso(MENSAGEM_PEDIDO_FORA_DA_PRODUCAO);
    return pedido;
  }
  const daEtapa = (d: DadosDaEtapa) => (t: TarefaDeProducao) => t.pedidoId === d.pedidoId && t.produtoId === d.produtoId && t.bloco === d.bloco;

  const repositorios: RepositoriosDaCozinha = {
    tarefas: {
      listar: async () => noQuadro(tarefas()),
      comandas: async () => {
        const cadastro = base.cadastro();
        const produtos = base.produtos();
        const quadro = noQuadro(tarefas());
        const conferir = (dados: Parameters<typeof conferirTarefa>[0]) => conferirTarefa(dados, cadastro);
        // o pedido cancelado sai da cozinha, mas continua enquanto tiver tarefa em curso (para ela ser resolvida)
        const comTarefaEmCurso = (p: Pedido) => !!p.cancelamento && !p.excluidoEm && quadro.some((t) => t.pedidoId === p.id && tarefaAberta(t));
        return base
          .pedidos()
          .filter((p) => entraNaProducao(p) || comTarefaEmCurso(p))
          .map((p): ComandaDaCozinha => {
            const itens = itensDaComanda(p, produtos, cadastro.receitas, cadastro.preparos, quadro, conferir).map((i) => ({
              ...i,
              etapas: i.etapas.map((e) => {
                const responsavel = responsavelDaEtapa({ pedidoId: p.id, produtoId: i.produtoId, bloco: e.bloco }, e.tarefas);
                return responsavel ? { ...e, responsavel } : e;
              }),
            }));
            return {
              pedidoId: p.id,
              numero: p.numero,
              cliente: primeiroNome(p.dados?.nomeCompleto),
              situacao: situacaoDoPedido(p),
              situacaoDaEntrega: p.situacaoDaEntrega,
              ...(p.entrega?.tipo ? { tipo: p.entrega.tipo } : {}),
              ...(p.entrega?.data ? { data: p.entrega.data } : {}),
              ...(p.entrega?.horario ? { horario: p.entrega.horario } : {}),
              ...(p.horarioParaReceber ? { horarioParaReceber: p.horarioParaReceber } : {}),
              ...(p.entrega?.tipo === 'retirada' && p.responsavelPelaRetirada ? { horarioDaRetirada: rotuloDoHorarioDaRetirada(p.horarioDaRetirada) } : {}),
              ...(p.observacoes ? { observacoes: p.observacoes } : {}),
              itens,
              pronta: pedidoProntoNaCozinha(p, quadro, produtos, cadastro.receitas),
              ...(p.teste && { teste: true as const }),
            };
          })
          .sort((a, b) => Number(a.pronta) - Number(b.pronta) || (a.data ?? '9999').localeCompare(b.data ?? '9999') || a.numero - b.numero);
      },
      comecarEtapa: async (dados) => {
        const pedido = pedidoDaEtapa(dados?.pedidoId);
        const cadastro = base.cadastro();
        const produto = base.produtos().find((p) => p.id === dados.produtoId);
        const item = itensDaComanda(pedido, base.produtos(), cadastro.receitas, cadastro.preparos, tarefas()).find((i) => i.produtoId === dados.produtoId);
        const etapa = item?.etapas.find((e) => e.bloco === dados.bloco);
        if (!item || !etapa) throw new ErroDeAcesso('Etapa inválida para este produto.');
        const dela = tarefas().filter(daEtapa(dados));
        if (!etapa.podeComecar) {
          // repetição: o que já começou fica como está, sem baixar de novo
          if (etapa.situacao === 'Em Andamento' || etapa.situacao === 'Pronta') return dela.filter((t) => t.estado === 'Em Andamento' || t.estado === 'Concluída');
          if (etapa.situacao === 'Aguardando') throw new ErroDeAcesso(`Antes desta etapa, termine: ${etapa.aguardando.join(', ')}.`);
          throw new ErroDeAcesso(MENSAGEM_ETAPA_DO_ESTOQUE);
        }
        const receita = produto ? cadastro.receitas.find((r) => r.id === produto.receitaId) : undefined;
        const pendentes = dela.filter((t) => t.estado === 'Planejada' || t.estado === 'Liberada');
        const criada =
          etapa.restantes > 0
            ? novasTarefas(pedido, produto ?? { id: item.produtoId, nome: item.nome, pesoReceita: 0 }, receita, tarefas(), [{ bloco: etapa.bloco, unidades: etapa.restantes }], {
                agora: agora(),
                id: () => globalThis.crypto.randomUUID(),
                liberar: true,
              })[0]
            : undefined;
        // o responsável escolhido para a etapa passa para a tarefa que nasce (só quem continua na equipe)
        const escolhido = responsaveis().find((r) => r.id === idDaEtapa(dados));
        const daEquipe = escolhido && equipe().find((m) => m.id === escolhido.membroId && m.ativo);
        const nova = criada && daEquipe ? { ...criada, responsavelId: daEquipe.id } : criada;
        const aComecar = [...pendentes, ...(nova ? [nova] : [])];
        // a falta é conferida antes de mudar qualquer coisa: sem a decisão, nada é criado nem baixado
        if (dados.seFaltar !== 'baixar-o-que-existe') for (const t of aComecar) planoDaBaixa(conferirTarefa(t, cadastro, jaBaixado(t)));
        if (nova) base.gravar(CHAVES_DA_COZINHA.tarefas, [...tarefas(), nova]);
        const comecadas: TarefaDeProducao[] = [];
        for (const t of aComecar) {
          if (t.estado === 'Planejada') await liberar(t.id);
          comecadas.push(await iniciar(t.id, { seFaltar: dados.seFaltar }, dados.responsavel));
        }
        return comecadas;
      },
      concluirEtapa: async (dados) => {
        const dela = tarefas().filter(daEtapa(dados ?? ({} as DadosDaEtapa)));
        const emAndamento = dela.filter((t) => t.estado === 'Em Andamento');
        if (!emAndamento.length) {
          // repetição: a etapa já está concluída
          if (dela.some((t) => t.estado === 'Concluída') && !dela.some(tarefaAberta)) return dela.filter((t) => t.estado === 'Concluída');
          throw new ErroDeAcesso(MENSAGEM_ETAPA_NAO_COMECOU);
        }
        const total = emAndamento.reduce((s, t) => s + t.unidades, 0);
        const concluidas: TarefaDeProducao[] = [];
        for (const t of emAndamento) {
          const parte = dados.preparo ? { preparo: { quantidade: (dados.preparo.quantidade * t.unidades) / total, unidade: dados.preparo.unidade } } : {};
          concluidas.push(await concluir(t.id, parte, dados.responsavel));
        }
        return concluidas;
      },
      concluirComanda: async (dados) => {
        const pedidoId = dados?.pedidoId;
        if (!base.pedidos().some((p) => p.id === pedidoId)) throw new ErroDeAcesso('Pedido não encontrado.');
        const feitas: TarefaDeProducao[] = [];
        // uma etapa por volta, sempre relendo a comanda: a etapa seguinte só pode começar depois da de antes concluída
        for (let volta = 0; volta < 200; volta++) {
          const cadastro = base.cadastro();
          const pedido = base.pedidos().find((p) => p.id === pedidoId)!;
          const itens = itensDaComanda(pedido, base.produtos(), cadastro.receitas, cadastro.preparos, tarefas());
          const proxima = itens.flatMap((i) => i.etapas.map((e) => ({ produtoId: i.produtoId, e }))).find(({ e }) => e.podeConcluir || e.podeComecar);
          if (!proxima) break;
          const { produtoId, e } = proxima;
          const etapa = { pedidoId, produtoId, bloco: e.bloco, ...(dados.responsavel ? { responsavel: dados.responsavel } : {}) };
          if (!e.podeConcluir) await repositorios.tarefas.comecarEtapa({ ...etapa, ...(dados.seFaltar ? { seFaltar: dados.seFaltar } : {}) });
          // o que foi feito entra no Preparo Pronto da etapa (como a janela de concluir sugere: o que está em andamento)
          const feito = tarefas()
            .filter(daEtapa(etapa))
            .filter((t) => t.estado === 'Em Andamento')
            .reduce((s, t) => s + t.quantidade, 0);
          const destino = !e.principal && e.preparoDaEtapa && mesmaGrandeza(e.unidade, e.preparoDaEtapa.unidade) ? e.preparoDaEtapa : undefined;
          // sem arredondar: a etapa seguinte desconta exatamente o que esta fez
          const quantidade = destino ? converter(feito, e.unidade, destino.unidade) : 0;
          feitas.push(...(await repositorios.tarefas.concluirEtapa({ ...etapa, ...(destino && quantidade > 0 ? { preparo: { quantidade, unidade: destino.unidade } } : {}) })));
        }
        // nunca "concluída" pela metade: se ainda sobrou etapa por fazer, diz qual (o que já foi feito fica feito)
        const pedido = base.pedidos().find((p) => p.id === pedidoId)!;
        if (!pedido.cancelamento) {
          const cadastro = base.cadastro();
          const faltam = pendenciasDaComanda(itensDaComanda(pedido, base.produtos(), cadastro.receitas, cadastro.preparos, tarefas()));
          if (faltam.length) throw new ErroDeAcesso(`${MENSAGEM_COMANDA_INCOMPLETA} ${faltam.map((f) => `${f.produto}: ${f.etapa}`).join('; ')}.`);
        }
        return feitas;
      },
      atribuirEtapa: async (dados) => {
        const pedido = pedidoDaEtapa(dados?.pedidoId);
        const cadastro = base.cadastro();
        const item = itensDaComanda(pedido, base.produtos(), cadastro.receitas, cadastro.preparos, tarefas()).find((i) => i.produtoId === dados.produtoId);
        const etapa = item?.etapas.find((e) => e.bloco === dados.bloco);
        if (!item || !etapa) throw new ErroDeAcesso('Etapa inválida para este produto.');
        if (etapa.situacao === 'Pronta') throw new ErroDeAcesso(MENSAGEM_ETAPA_PRONTA_SEM_RESPONSAVEL);
        if (etapa.situacao === 'Não Precisa' || etapa.situacao === 'Pronto no Estoque') throw new ErroDeAcesso(MENSAGEM_ETAPA_SEM_FAZER);
        const membroId = dados.membroId ?? null;
        const membro = membroId === null ? undefined : equipe().find((m) => m.id === membroId);
        if (membroId !== null && !membro) throw new ErroDeAcesso('Pessoa da equipe não encontrada.');
        if (membro && !membro.ativo) throw new ErroDeAcesso(`${membro.nome} não está mais na equipe.`);
        const id = idDaEtapa(dados);
        const outras = responsaveis().filter((r) => r.id !== id);
        base.gravar(
          CHAVES_DA_COZINHA.responsaveis,
          membro ? [...outras, { id, pedidoId: pedido.id, produtoId: item.produtoId, bloco: etapa.bloco, membroId: membro.id, em: agora() }] : outras,
        );
        // as tarefas em curso da etapa passam a ter o mesmo responsável (só o responsável muda; a situação, nunca)
        for (const t of tarefas().filter(daEtapa(dados)).filter(tarefaAberta)) await repositorios.tarefas.atribuir(t.id, membro?.id ?? null);
        return membro ? comoResponsavel(membro) : null;
      },
      planejar: async (nova) => {
        const pedido = base.pedidos().find((p) => p.id === nova?.pedidoId);
        if (!pedido) throw new ErroDeAcesso('Pedido não encontrado.');
        const produto = base.produtos().find((p) => p.id === nova.produtoId);
        if (!produto) throw new ErroDeAcesso('Produto não encontrado.');
        const receita = base.cadastro().receitas.find((r) => r.id === produto.receitaId);
        const todas = tarefas();
        const criadas = novasTarefas(pedido, produto, receita, todas, nova.etapas, { agora: agora(), id: () => globalThis.crypto.randomUUID(), liberar: nova.liberar === true });
        base.gravar(CHAVES_DA_COZINHA.tarefas, [...todas, ...criadas]);
        return criadas;
      },
      liberar,
      recolher: async (id) => {
        const t = achar(id);
        if (t.estado === 'Planejada') return t;
        exigirTransicao(t.estado, 'Planejada');
        return guardar(com(t, 'Planejada', { acao: 'Voltou a Planejada' }));
      },
      atribuir: async (id, membroId) => {
        const t = achar(id);
        if (t.estado === 'Concluída' || t.estado === 'Cancelada') throw new ErroDeAcesso(`A tarefa está ${t.estado.toLocaleLowerCase('pt-BR')}: o responsável não muda mais.`);
        if ((membroId ?? null) === (t.responsavelId ?? null)) return t;
        const { responsavelId: _antigo, ...semResponsavel } = t;
        if (membroId === null || membroId === undefined) return guardar(com(semResponsavel, t.estado, { acao: 'Sem Responsável' }));
        const membro = equipe().find((m) => m.id === membroId);
        if (!membro) throw new ErroDeAcesso('Pessoa da equipe não encontrada.');
        if (!membro.ativo) throw new ErroDeAcesso(`${membro.nome} não está mais na equipe.`);
        return guardar(com(semResponsavel, t.estado, { acao: 'Atribuída', responsavel: membro.nome }, { responsavelId: membro.id }));
      },
      iniciar: (id, opcoes) => iniciar(id, opcoes),
      concluir: (id, opcoes) => concluir(id, opcoes),
      cancelar: async (id, dados = {}) => {
        const t = achar(id);
        if (t.estado === 'Cancelada') return t;
        exigirTransicao(t.estado, 'Cancelada');
        const responsavel = (dados?.responsavel ?? '').trim();
        const motivo = (dados?.motivo ?? '').trim();
        const comBaixa = linhasBaixadas(t).length > 0;
        if (comBaixa && !responsavel) throw new ErroDeAcesso(MENSAGEM_RESPONSAVEL_DO_CANCELAMENTO);
        const devolucoes = validarDevolucoes(t, dados?.devolucoes);
        for (const d of devolucoes) {
          if (!(d.quantidade > 0)) continue;
          base.lancar({
            alvo: d.alvo,
            alvoId: d.alvoId,
            tipo: 'ajuste',
            sentido: 'entrada',
            quantidade: d.quantidade,
            unidade: d.unidade as Unidade,
            origem: origemDaTarefa(t.id),
            chaveDaOperacao: chaveDaDevolucao(t.id, d.alvo, d.alvoId),
            responsavel,
            observacao: `Devolução do cancelamento. ${descricao(t)}${motivo ? `. Motivo: ${motivo}` : ''}`,
          });
        }
        const voltou = devolucoes.filter((d) => d.quantidade > 0).length;
        const detalhe = comBaixa ? (voltou ? `Voltou ao estoque: ${voltou} ${voltou === 1 ? 'item' : 'itens'}.` : 'Nada voltou ao estoque.') : '';
        return conferirPedidoPronto(
          guardar(
            com(
              t,
              'Cancelada',
              { acao: 'Cancelada', ...(responsavel ? { responsavel } : {}), ...(detalhe ? { detalhe } : {}), ...(motivo ? { motivo } : {}) },
              comBaixa ? { devolucao: { em: agora(), responsavel, ...(motivo ? { motivo } : {}), linhas: devolucoes } } : {},
            ),
          ),
        );
      },
    },
    equipeDaCozinha: {
      listar: async () => equipe(),
      salvar: async (dados) => {
        const erros = validarMembro(dados ?? {});
        if (erros.length) throw new ErroDeAcesso(erros.join(' '));
        const todos = equipe();
        const atual = dados.id === undefined ? undefined : todos.find((m) => m.id === dados.id);
        if (dados.id !== undefined && !atual) throw new ErroDeAcesso('Pessoa da equipe não encontrada.');
        const limpo = (t: string) => t.replace(/\s+/g, ' ').trim();
        const salvo: MembroDaCozinha = { id: atual?.id ?? globalThis.crypto.randomUUID(), nome: limpo(dados.nome), funcao: limpo(dados.funcao), ativo: dados.ativo ?? atual?.ativo ?? true };
        base.gravar(CHAVES_DA_COZINHA.equipe, atual ? todos.map((m) => (m.id === salvo.id ? salvo : m)) : [...todos, salvo]);
        return salvo;
      },
    },
  };
  return repositorios;
}
