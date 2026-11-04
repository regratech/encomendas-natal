import { describe, expect, it, vi } from 'vitest';
import { MOTIVO_SEM_SERVICO } from '@/dominio/notificacoes';
import { ETAPA, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { criarRepositoriosLocais, type Repositorios } from './repositorios';

// a parte que está dormindo (pendente por decisão da dona) é testada com a chave ligada só aqui dentro
vi.mock('@/dominio/notificacoes', async (original) => ({ ...(await original<typeof import('@/dominio/notificacoes')>()), NOTIFICACOES_POR_EMAIL_LIGADAS: true }));

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novos = () => criarRepositoriosLocais(memoria());
const eventos = async (r: Repositorios, pedidoId: string) => (await r.notificacoes.doPedido(pedidoId)).map((n) => n.evento).reverse();
/** Planeja uma etapa, inicia (aceitando a falta) e conclui: a única tarefa do pedido fica concluída. */
async function produzirTudo(r: Repositorios, pedidoId: string) {
  const [t] = await r.tarefas.planejar({ pedidoId, produtoId: LIMAO.produtoId, etapas: [{ bloco: ETAPA.montagem, unidades: 1 }], liberar: true }); // a montagem concluída deixa o pedido pronto
  await r.tarefas.iniciar(t.id, { seFaltar: 'baixar-o-que-existe' });
  await r.tarefas.concluir(t.id);
  return t;
}

describe('aviso de pedido cancelado', () => {
  it('cancelar grava UM aviso, pendente, só com a frase do cancelamento (sem motivo nem endereço); repetir, reabrir e cancelar de novo não avisam', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 1, { entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 10' } });
    expect(await r.notificacoes.doPedido(pedido.id)).toEqual([]);

    await r.pedidos.cancelar(pedido.id, { motivo: 'Motivo Interno', por: 'Ana' });
    const [aviso, ...resto] = await r.notificacoes.doPedido(pedido.id);
    expect(resto).toEqual([]);
    expect(aviso).toMatchObject({
      id: `${pedido.id}:cancelado`,
      evento: 'cancelado',
      numero: pedido.numero,
      email: 'ana@ex.com',
      assunto: `Pedido #${pedido.numero}: cancelado`,
      texto: expect.stringContaining(`Olá, Ana Souza Sigilosa.\n\nSeu pedido #${pedido.numero} foi cancelado.\n\nSeu pedido:\n`),
      situacao: 'pendente',
      tentativas: 0,
      motivo: MOTIVO_SEM_SERVICO,
    });
    expect(aviso.texto).not.toContain('Motivo Interno');
    expect(aviso.texto).not.toContain('Rua do Buffet');

    await r.pedidos.cancelar(pedido.id);
    await r.pedidos.reabrir(pedido.id);
    await r.pedidos.cancelar(pedido.id, { motivo: 'De Novo' });
    await r.pedidos.reabrir(pedido.id);
    expect(await r.notificacoes.doPedido(pedido.id)).toEqual([aviso]);
  });

  it('cancelado, o pedido não gera outros avisos; reaberto, volta a avisar as mudanças de situação', async () => {
    const r = novos();
    const pedido = await pedidoDeLimao(r, 1, { entrega: { tipo: 'entrega' } });
    await r.pedidos.cancelar(pedido.id);
    await r.pedidos.mudarEmLote({ ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    await r.pedidos.salvar({ ...(await r.pedidos.obter(pedido.id))!, observacoes: 'Sem Castanhas' });
    expect(await eventos(r, pedido.id)).toEqual(['cancelado']);
    await r.pedidos.reabrir(pedido.id);
    expect(await eventos(r, pedido.id)).toEqual(['cancelado']);
    await r.pedidos.mudarEmLote({ ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(await eventos(r, pedido.id)).toEqual(['cancelado', 'em-transporte']);
  });
});

describe('avisos das mudanças que não são feitas à mão', () => {
  it('o "Pronto" que vem da produção avisa igual ao "Pronto" trocado à mão: na retirada, "pronto para retirada", uma vez; na entrega, nada', async () => {
    const r = novos();
    const retirada = await pedidoDeLimao(r, 1, { entrega: { tipo: 'retirada' } });
    const aMao = await pedidoDeLimao(r, 1, { entrega: { tipo: 'retirada' } });
    const entrega = await pedidoDeLimao(r, 1, { entrega: { tipo: 'entrega' } });

    const tarefa = await produzirTudo(r, retirada.id);
    await r.pedidos.mudarEmLote({ ids: [aMao.id], campo: 'situacaoDaEntrega', valor: 'Pronto' });
    const [daProducao] = await r.notificacoes.doPedido(retirada.id);
    const [feitoAMao] = await r.notificacoes.doPedido(aMao.id);
    expect(daProducao).toMatchObject({ evento: 'pronto-para-retirada', situacao: 'pendente', tentativas: 0, assunto: `Pedido #${retirada.numero}: pronto para retirada` });
    expect(daProducao.texto.replaceAll(String(retirada.numero), 'N')).toBe(feitoAMao.texto.replaceAll(String(aMao.numero), 'N'));
    expect(await eventos(r, retirada.id)).toEqual(['pronto-para-retirada']);
    // concluir de novo não repete
    await r.tarefas.concluir(tarefa.id);
    expect(await eventos(r, retirada.id)).toEqual(['pronto-para-retirada']);

    await produzirTudo(r, entrega.id);
    expect((await r.pedidos.obter(entrega.id))!.situacaoDaEntrega).toBe('Pronto');
    expect(await eventos(r, entrega.id)).toEqual([]);
  });

  it('"Marcar como entregue" do entregador avisa "entregue" igual à troca feita à mão, uma vez só', async () => {
    const r = novos();
    const joao = await r.usuarios.salvar({ nome: 'João', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' });
    const doJoao = await pedidoDeLimao(r, 1, { situacaoDaEntrega: 'Em transporte', entrega: { tipo: 'entrega' } });
    const aMao = await pedidoDeLimao(r, 1, { situacaoDaEntrega: 'Em transporte', entrega: { tipo: 'entrega' } });
    await r.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: joao.id });
    expect(await eventos(r, doJoao.id)).toEqual([]);

    await r.entregador.marcarComoEntregue(joao.id, doJoao.id);
    await r.pedidos.mudarEmLote({ ids: [aMao.id], campo: 'situacaoDaEntrega', valor: 'Entregue' });
    const [doEntregador] = await r.notificacoes.doPedido(doJoao.id);
    const [feitoAMao] = await r.notificacoes.doPedido(aMao.id);
    expect(doEntregador).toMatchObject({ evento: 'entregue', situacao: 'pendente', assunto: `Pedido #${doJoao.numero}: entregue`, texto: expect.stringContaining(`Olá, Ana Souza Sigilosa.\n\nSeu pedido #${doJoao.numero} foi entregue.\n\nSeu pedido:\n`) });
    expect(doEntregador.texto.replaceAll(String(doJoao.numero), 'N')).toBe(feitoAMao.texto.replaceAll(String(aMao.numero), 'N'));
    await expect(r.entregador.marcarComoEntregue(joao.id, doJoao.id)).rejects.toThrow();
    expect(await eventos(r, doJoao.id)).toEqual(['entregue']);
  });
});
