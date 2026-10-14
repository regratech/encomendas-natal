import { ErroDeAcesso } from '@/dominio/erros';
import type { Movimentacao, NovaMovimentacao } from '@/dominio/estoque';
import type { Cadastro } from '@/dominio/fichas';
import { converter, ehUnidade, type Unidade } from '@/dominio/insumos';
import type { Pedido } from '@/dominio/pedidos';
import { entraNaProducao } from '@/dominio/producao';
import type { Produto } from '@/dominio/produtos';
import {
  chaveDaDevolucao,
  chaveDaProducao,
  chaveDoConsumo,
  conferirTarefa,
  exigirTransicao,
  linhasBaixadas,
  MENSAGEM_RESPONSAVEL_DO_CANCELAMENTO,
  novasTarefas,
  origemDaTarefa,
  planoDaBaixa,
  preparoDaEtapa,
  todasConcluidas,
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

export interface RepositoriosDaCozinha {
  /**
   * Tarefas de produção. Cada uma é de um pedido, um produto e uma etapa da receita. Decisão da dona (13/10/2026): a
   * baixa do estoque fica no início da tarefa na cozinha, como está. O estoque só é baixado em
   * `iniciar` (Liberada → Em Andamento), uma vez só: cada linha tem a sua `chaveDaOperacao` e a tarefa guarda a baixa.
   * Repetir `liberar`, `iniciar`, `concluir` ou `cancelar` numa tarefa que já está no estado devolve a tarefa como está.
   */
  tarefas: {
    /** Todas, a mais nova por último, prontas para as telas (`TarefaNoQuadro`). */
    listar(): Promise<TarefaNoQuadro[]>;
    /** Cria as tarefas das etapas escolhidas de um produto de um pedido (Planejada, ou já Liberada com `liberar`). */
    planejar(nova: { pedidoId: string; produtoId: string; etapas: EtapaEscolhida[]; liberar?: boolean }): Promise<TarefaDeProducao[]>;
    liberar(id: string): Promise<TarefaDeProducao>;
    /** Liberada → Planejada (ainda sem baixa). */
    recolher(id: string): Promise<TarefaDeProducao>;
    /** Encarrega alguém da equipe (ou ninguém, com `null`). */
    atribuir(id: string, membroId: string | null): Promise<TarefaDeProducao>;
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
export const CHAVES_DA_COZINHA = { tarefas: 'encomendas:tarefas-de-producao', equipe: 'encomendas:equipe-da-cozinha' };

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
   * quando todas as tarefas do pedido estão concluídas; repetir não muda nada.
   */
  aprontarPedido?(pedidoId: string): void | Promise<void>;
}

export function criarRepositoriosDaCozinha(base: BaseDaCozinha): RepositoriosDaCozinha {
  const tarefas = () => base.ler<TarefaDeProducao[]>(CHAVES_DA_COZINHA.tarefas, () => []);
  const equipe = () => base.ler<MembroDaCozinha[]>(CHAVES_DA_COZINHA.equipe, () => []);
  const agora = () => new Date().toISOString();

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
  const nomeDoResponsavel = (t: TarefaDeProducao) => equipe().find((m) => m.id === t.responsavelId)?.nome ?? '';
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
  /** Depois de concluir ou cancelar uma tarefa: com todas as do pedido concluídas, o pedido passa a "Pronto". */
  async function conferirPedidoPronto(t: TarefaDeProducao): Promise<TarefaDeProducao> {
    if (todasConcluidas(tarefas().filter((x) => x.pedidoId === t.pedidoId))) await base.aprontarPedido?.(t.pedidoId);
    return t;
  }

  return {
    tarefas: {
      listar: async () => {
        const cadastro = base.cadastro();
        const pedidos = base.pedidos();
        const pessoas = equipe();
        return tarefas().map((t): TarefaNoQuadro => {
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
      liberar: async (id) => {
        const t = achar(id);
        if (t.estado === 'Liberada') return t;
        exigirTransicao(t.estado, 'Liberada');
        exigirPedidoNaoCancelado(t);
        return guardar(com(t, 'Liberada', { acao: 'Liberada' }));
      },
      recolher: async (id) => {
        const t = achar(id);
        if (t.estado === 'Planejada') return t;
        exigirTransicao(t.estado, 'Planejada');
        return guardar(com(t, 'Planejada', { acao: 'Voltou a Planejada' }));
      },
      atribuir: async (id, membroId) => {
        const t = achar(id);
        if (t.estado === 'Concluída' || t.estado === 'Cancelada') throw new ErroDeAcesso(`A tarefa está ${t.estado}: o responsável não muda mais.`);
        if ((membroId ?? null) === (t.responsavelId ?? null)) return t;
        const { responsavelId: _antigo, ...semResponsavel } = t;
        if (membroId === null || membroId === undefined) return guardar(com(semResponsavel, t.estado, { acao: 'Sem Responsável' }));
        const membro = equipe().find((m) => m.id === membroId);
        if (!membro) throw new ErroDeAcesso('Pessoa da equipe não encontrada.');
        if (!membro.ativo) throw new ErroDeAcesso(`${membro.nome} não está mais na equipe.`);
        return guardar(com(semResponsavel, t.estado, { acao: 'Atribuída', responsavel: membro.nome }, { responsavelId: membro.id }));
      },
      iniciar: async (id, opcoes = {}) => {
        const t = achar(id);
        // repetição (recarregar a página, clicar duas vezes, reprocessar): a baixa já está feita e não se repete
        if (t.estado === 'Em Andamento') return t;
        exigirTransicao(t.estado, 'Em Andamento');
        exigirPedidoNaoCancelado(t);
        const conferencia = conferirTarefa(t, base.cadastro(), jaBaixado(t));
        const plano = planoDaBaixa(conferencia, opcoes?.seFaltar); // com falta e sem a decisão: recusa, nada muda
        const responsavel = nomeDoResponsavel(t);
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
      },
      concluir: async (id, opcoes = {}) => {
        const t = achar(id);
        if (t.estado === 'Concluída') return t;
        exigirTransicao(t.estado, 'Concluída');
        const responsavel = nomeDoResponsavel(t);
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
        return conferirPedidoPronto(guardar(
          com(
            t,
            'Concluída',
            { acao: 'Concluída', ...(responsavel ? { responsavel } : {}), ...(producaoRegistrada ? { detalhe: `Entrou em Preparos Prontos: ${producaoRegistrada.nome}.` } : {}) },
            producaoRegistrada ? { producaoRegistrada } : {},
          ),
        ));
      },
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
        return conferirPedidoPronto(guardar(
          com(
            t,
            'Cancelada',
            { acao: 'Cancelada', ...(responsavel ? { responsavel } : {}), ...(detalhe ? { detalhe } : {}), ...(motivo ? { motivo } : {}) },
            comBaixa ? { devolucao: { em: agora(), responsavel, ...(motivo ? { motivo } : {}), linhas: devolucoes } } : {},
          ),
        ));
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
}
