import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { NOTIFICACOES_POR_EMAIL_LIGADAS, type EnviadorDeEmail } from '@/dominio/notificacoes';
import { comPagamento } from '@/dominio/pedidos';
import { ETAPA, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { CHAVE_DAS_NOTIFICACOES, criarRepositoriosLocais } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

/**
 * As notificações por e-mail estão PENDENTES (decisão da dona): com a chave no valor de fábrica (desligada), nenhuma
 * mudança de situação guarda aviso, por nenhum caminho, e a chave `encomendas:notificacoes` nem é escrita.
 */
describe('notificações por e-mail desligadas (como o sistema sai de fábrica)', () => {
  it('a chave única nasce desligada', () => {
    expect(NOTIFICACOES_POR_EMAIL_LIGADAS).toBe(false);
  });

  it('trocar o pagamento e a situação, um pedido só ou em lote, não guarda aviso nenhum; nem com um enviador ligado', async () => {
    const enviados: string[] = [];
    const enviador: EnviadorDeEmail = { ligado: true, enviar: async (m) => (enviados.push(m.assunto), { enviado: true }) };
    const armazenamento = criarArmazenamento();
    const r = criarRepositoriosLocais(armazenamento, { enviador });
    const pedido = await pedidoDeLimao(r, 1, { situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar', entrega: { tipo: 'entrega' } });
    await r.pedidos.salvar(comPagamento(pedido, 'Confirmado'));
    await r.pedidos.salvar({ ...(await r.pedidos.obter(pedido.id))!, situacaoDaEntrega: 'Em transporte' });
    await r.pedidos.mudarEmLote({ ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Entregue' });

    expect((await r.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Entregue'); // o pedido mudou de verdade
    expect(await r.notificacoes.listar()).toEqual([]);
    expect(await r.notificacoes.doPedido(pedido.id)).toEqual([]);
    expect(armazenamento.getItem(CHAVE_DAS_NOTIFICACOES)).toBeNull();
    expect(enviados).toEqual([]);
  });

  it('cancelar e o "Pronto" que vem da produção também não guardam nada', async () => {
    const armazenamento = criarArmazenamento();
    const r = criarRepositoriosLocais(armazenamento);
    const cancelado = await pedidoDeLimao(r, 1);
    await r.pedidos.cancelar(cancelado.id, { motivo: 'Motivo Interno', por: 'Ana' });

    const retirada = await pedidoDeLimao(r, 1, { entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 10' } });
    const [t] = await r.tarefas.planejar({ pedidoId: retirada.id, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.montagem, unidades: 1 }], liberar: true }); // a montagem concluída deixa o pedido pronto
    await r.tarefas.iniciar(t.id, { seFaltar: 'baixar-o-que-existe' });
    await r.tarefas.concluir(t.id);
    expect((await r.pedidos.obter(retirada.id))?.situacaoDaEntrega).toBe('Pronto');

    expect(await r.notificacoes.listar()).toEqual([]);
    expect(armazenamento.getItem(CHAVE_DAS_NOTIFICACOES)).toBeNull();
    expect([...Array(armazenamento.length)].map((_, i) => armazenamento.key(i))).not.toContain(CHAVE_DAS_NOTIFICACOES);
  });

  it('pelo servidor (como as telas falam com ele): mudar a situação não escreve a fila', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarApp(armazenamento);
    const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
    const repos = criarRepositoriosRemotos('/api', buscar);
    const local = criarRepositoriosLocais(armazenamento);
    const pedido = await pedidoDeLimao(local, 1, { situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar' });
    await local.pedidos.salvar(comPagamento(pedido, 'Confirmado'));
    expect(await repos.notificacoes.listar()).toEqual([]);
    expect(armazenamento.getItem(CHAVE_DAS_NOTIFICACOES)).toBeNull();
  });
});
