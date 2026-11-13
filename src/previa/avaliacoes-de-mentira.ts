/**
 * A prévia das avaliações (12/11/2026): pedidos de exemplo de uma cliente, entregues, com avaliações (uma respondida,
 * uma escondida) e um entregue ainda sem avaliação (para "Avaliar pedido"). Só na memória da prévia; nada vai para
 * `dados/` nem para o Supabase.
 */
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { AvaliacaoDoPedido } from '@/dominio/avaliacoes';
import type { Pedido } from '@/dominio/pedidos';

export const CLIENTE_DA_PREVIA = 'cliente-da-previa';
/** O pedido entregue ainda sem avaliação (o formulário "Como foi o seu pedido?"). */
export const PEDIDO_PARA_AVALIAR = 'pedido-para-avaliar';

const dia = (n: number) => new Date(Date.UTC(2026, 10, n, 15)).toISOString();

export function avaliacoesDeMentira(guardado: Storage) {
  const [p1, p2, p3] = PRODUTOS_DA_PLANILHA;
  const pedido = (id: string, numero: number, nome: string, criado: number, avaliacao?: AvaliacaoDoPedido, contaId = `outra-${id}`): Pedido => ({
    id,
    numero,
    contaId,
    criadoEm: dia(criado),
    itens: [
      { produtoId: p1.id, nome: p1.nome, modo: 'unidades', quantidade: 2, precoAplicado: 89.9, valor: 179.8 },
      { produtoId: p2.id, nome: p2.nome, modo: 'unidades', quantidade: 1, precoAplicado: 64.5, valor: 64.5 },
    ],
    subtotal: 244.3,
    total: 244.3,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Entregue',
    dados: { nomeCompleto: nome, email: 'cliente@exemplo.com', whatsapp: '(11) 90000-0000' },
    entrega: { tipo: 'retirada' },
    ...(avaliacao && { avaliacao }),
  });
  const pedidos: Pedido[] = [
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    pedido('a1', 5401, 'Mariana Alves Costa', 2, {
      nota: 5,
      comentario: 'Tudo chegou lindo e muito saboroso. A torta fez sucesso na ceia!',
      em: dia(4),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
      resposta: { texto: 'Que alegria, Mariana! Obrigada pela confiança e boas festas.', em: dia(5) },
    }),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    pedido('a2', 5402, 'Carlos Henrique Souza', 3, { nota: 4, comentario: 'Muito bom. Só achei que podia vir um pouco mais de molho.', em: dia(6) }),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    pedido('a3', 5403, 'Juliana Pereira', 4, { nota: 5, em: dia(7) }),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    pedido('a4', 5404, 'Roberto Lima', 5, { nota: 1, comentario: 'Texto de exemplo que o administrador escondeu.', em: dia(8), escondida: true }),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    pedido('a5', 5405, 'Ana Souza', 6, { nota: 4, comentario: 'Gostei bastante, peço de novo.', em: dia(9), resposta: { texto: 'Obrigada, Ana! Esperamos você no próximo pedido.', em: dia(10) } }, CLIENTE_DA_PREVIA),
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    { ...pedido(PEDIDO_PARA_AVALIAR, 5406, 'Ana Souza', 9, undefined, CLIENTE_DA_PREVIA), itens: [{ produtoId: p3.id, nome: p3.nome, modo: 'unidades', quantidade: 1, precoAplicado: 120, valor: 120 }], subtotal: 120, total: 120 },
  ];
  // mais algumas, só com as estrelas, para ver o "Ver mais" (10 de cada vez)
  const nomes = ['Paula', 'Fernando', 'Luiza', 'Marcos', 'Beatriz', 'Rafael', 'Camila', 'Pedro'];
  nomes.forEach((nome, i) => pedidos.push(pedido(`b${i}`, 5390 + i, nome, 1, { nota: i % 3 === 0 ? 3 : 5, em: dia(1) })));
  guardado.setItem('encomendas:pedidos', JSON.stringify(pedidos));
  guardado.setItem(
    'encomendas:contas',
    // padrão-dos-textos: manter (nomes de pessoas do exemplo)
    JSON.stringify([{ id: CLIENTE_DA_PREVIA, nome: 'Ana', sobrenome: 'Souza', email: 'ana@exemplo.com', resumoDaSenha: '', dados: { nomeCompleto: 'Ana Souza', email: 'ana@exemplo.com', whatsapp: '(11) 90000-0000' } }]),
  );
}

/** As avaliações ligadas na configuração da loja da prévia (13/11/2026: sem ligar, desligadas). */
export function ligarAvaliacoes(guardado: Storage) {
  const configuracao = JSON.parse(guardado.getItem('encomendas:configuracao') ?? '{}') as Record<string, unknown>;
  guardado.setItem('encomendas:configuracao', JSON.stringify({ ...configuracao, avaliacoesLigadas: true }));
}
