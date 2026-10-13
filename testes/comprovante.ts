import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import type { Comprovante } from '@/dominio/pedidos';

/** Comprovante de PIX dos testes: um pedido por PIX só nasce com ele (decisão da dona de 07/10/2026). */
export const COMPROVANTE_DE_TESTE: Comprovante = {
  nomeDoArquivo: 'comprovante.png',
  tipo: 'image/png',
  conteudo: 'data:image/png;base64,iVBORw0KGgo=',
  enviadoEm: '2026-10-07T10:00:00.000Z',
};

/** No passo Pagamento do Finalizar, anexa o comprovante do PIX (sem ele, "Confirmar encomenda" fica desligado). */
export async function anexarComprovanteNoFinalizar(u: ReturnType<typeof userEvent.setup>, nome = 'pix.png') {
  await u.upload(await screen.findByLabelText('Enviar Comprovante'), new File(['x'], nome, { type: 'image/png' }));
  await screen.findByText(nome);
}

/** Deixa um pedido guardado como os antigos, de antes do comprovante obrigatório: sem comprovante e aguardando pagamento. */
export function comoPedidoAntigoSemComprovante(pedidoId: string) {
  const lista = JSON.parse(localStorage.getItem('encomendas:pedidos') ?? '[]') as Record<string, unknown>[];
  const antigos = lista.map((p) => {
    if (p.id !== pedidoId) return p;
    const { comprovante: _fora, ...resto } = p;
    return { ...resto, situacaoDoPagamento: 'Aguardando pagamento' };
  });
  localStorage.setItem('encomendas:pedidos', JSON.stringify(antigos));
  localStorage.removeItem(`encomendas:comprovante:${pedidoId}`);
}

/** Uma foto de produto para os testes: desde que a foto é obrigatória, só vai para a loja quem tem pelo menos uma. */
export const FOTO_DE_TESTE = { id: 'foto-de-teste', tipo: 'image/png', conteudo: 'data:image/png;base64,iVBORw0KGgo=' };
