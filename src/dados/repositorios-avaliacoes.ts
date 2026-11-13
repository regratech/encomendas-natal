/**
 * As avaliações dos pedidos (12/11/2026, ver `dominio/avaliacoes.ts`), montadas dentro de `criarRepositoriosLocais`
 * (rodam no servidor como o resto). A avaliação fica no próprio pedido: cada método lê a lista dos pedidos, muda UM
 * pedido e grava a lista.
 *
 * `avaliar` recebe o id da conta de quem avalia: pelo servidor, SEMPRE a da sessão do cliente (`server/politica.ts`;
 * o administrador não avalia por ninguém). `daLoja` é público e só devolve as visíveis, com o mínimo. `listar`,
 * `responder` e `esconder` ficam com o administrador da loja.
 */
import {
  avaliacaoNova,
  avaliacoesDaLoja,
  avaliacoesNoAdm,
  MAXIMO_DA_RESPOSTA,
  MENSAGEM_AVALIACOES_DESLIGADAS,
  MENSAGEM_PEDIDO_SEM_AVALIACAO,
  MENSAGEM_RESPOSTA_LONGA,
  textoLimpo,
  type AvaliacaoDoPedido,
  type AvaliacaoNoAdm,
  type AvaliacoesDaLoja,
} from '@/dominio/avaliacoes';
import { ErroDeAcesso } from '@/dominio/erros';
import { MENSAGEM_PEDIDO_NAO_ENCONTRADO, type Pedido } from '@/dominio/pedidos';

export interface RepositoriosDeAvaliacoes {
  /** O cliente avalia o próprio pedido (uma vez, depois de entregue ou retirado). Devolve a avaliação gravada. */
  avaliar(pedidoId: string, contaId: string, nota: number, comentario?: string): Promise<AvaliacaoDoPedido>;
  /** O que a loja mostra a qualquer visitante: a média, a quantidade e as visíveis. */
  daLoja(): Promise<AvaliacoesDaLoja>;
  /** Todas, para o administrador (as escondidas também). */
  listar(): Promise<AvaliacaoNoAdm[]>;
  /** A resposta pública da loja; vazia tira a resposta. */
  responder(pedidoId: string, texto: string): Promise<AvaliacaoDoPedido>;
  /** Esconde (fora da loja e da média) ou mostra de novo. */
  esconder(pedidoId: string, escondida: boolean): Promise<AvaliacaoDoPedido>;
}

/**
 * `ligadas` (13/11/2026): a chave das avaliações na configuração da loja. Desligadas, `avaliar` recusa (no servidor,
 * não só na tela) e `daLoja` não mostra nenhuma; o administrador continua vendo, respondendo e escondendo as que já há.
 */
export function criarRepositoriosDeAvaliacoes(d: { pedidos(): Pedido[]; gravarPedidos(todos: Pedido[]): void; ligadas(): boolean; agora?: () => Date }): RepositoriosDeAvaliacoes {
  const agora = d.agora ?? (() => new Date());
  /** Muda a avaliação de um pedido e grava; devolve a avaliação como ficou. */
  const mudar = (pedidoId: unknown, mudanca: (p: Pedido) => AvaliacaoDoPedido): AvaliacaoDoPedido => {
    const todos = d.pedidos();
    const atual = todos.find((p) => p.id === pedidoId && !p.excluidoEm);
    if (!atual) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
    let avaliacao: AvaliacaoDoPedido;
    try {
      avaliacao = mudanca(atual);
    } catch (erro) {
      throw erro instanceof ErroDeAcesso ? erro : new ErroDeAcesso(erro instanceof Error ? erro.message : String(erro));
    }
    d.gravarPedidos(todos.map((p) => (p.id === atual.id ? { ...p, avaliacao } : p)));
    return avaliacao;
  };
  const jaAvaliado = (p: Pedido) => {
    if (!p.avaliacao) throw new ErroDeAcesso(MENSAGEM_PEDIDO_SEM_AVALIACAO);
    return p.avaliacao;
  };
  return {
    avaliar: async (pedidoId, contaId, nota, comentario) => {
      // o pedido de outra conta responde como um pedido que não existe (nada sobre ele vaza)
      const dono = d.pedidos().find((p) => p.id === pedidoId);
      if (!dono || !contaId || dono.contaId !== contaId) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
      if (!d.ligadas()) throw new ErroDeAcesso(MENSAGEM_AVALIACOES_DESLIGADAS);
      return mudar(pedidoId, (p) => avaliacaoNova(p, nota, comentario, agora()));
    },
    daLoja: async () => avaliacoesDaLoja(d.ligadas() ? d.pedidos() : []),
    listar: async () => avaliacoesNoAdm(d.pedidos()),
    responder: async (pedidoId, texto) =>
      mudar(pedidoId, (p) => {
        const { resposta: _antiga, ...semResposta } = jaAvaliado(p);
        const limpo = textoLimpo(texto, MAXIMO_DA_RESPOSTA, MENSAGEM_RESPOSTA_LONGA);
        return limpo ? { ...semResposta, resposta: { texto: limpo, em: agora().toISOString() } } : semResposta;
      }),
    esconder: async (pedidoId, escondida) =>
      mudar(pedidoId, (p) => {
        const { escondida: _antes, ...visivel } = jaAvaliado(p);
        return escondida === true ? { ...visivel, escondida: true } : visivel;
      }),
  };
}
