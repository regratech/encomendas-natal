import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import type { NovoPedido, Pedido } from '@/dominio/pedidos';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { criarRepositoriosLocais, ErroDeAcesso } from './repositorios';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { buscarComoAdm } from '../../testes/navegador';

const novo: NovoPedido = {
  contaId: 'c1',
  itens: [],
  subtotal: 10,
  total: 10,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'B', cidade: 'C', uf: 'SP' },
};

/** Um pedido já guardado, como os de antes da etapa 2 (número baixo, sem os campos novos). */
const antigo = (numero: number, mais: Partial<Pedido> = {}): Pedido => ({ ...novo, comprovante: undefined, id: `antigo-${numero}`, numero, criadoEm: '2026-10-01T10:00:00.000Z', ...mais });

/** O servidor inteiro em memória, com o que já estava guardado. */
function servidor(guardado: Record<string, unknown> = {}) {
  const armazenamento = criarArmazenamento();
  for (const [chave, valor] of Object.entries(guardado)) armazenamento.setItem(chave, JSON.stringify(valor));
  const app = criarApp(armazenamento);
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), armazenamento };
}

describe('numeração dos pedidos novos a partir de 5400', () => {
  it('sem nenhum pedido guardado, o primeiro é o 5400 e os seguintes vêm em sequência', async () => {
    const m = criarArmazenamento();
    const r = criarRepositoriosLocais(m);
    expect((await r.pedidos.criar({ ...novo })).numero).toBe(5400);
    expect((await r.pedidos.criar({ ...novo })).numero).toBe(5401);
    expect(m.getItem('encomendas:ultimo-numero')).toBe('5401');
  });

  it('com o último pedido guardado 0007, o próximo é o 5400; os antigos ficam com o número e o id que têm', async () => {
    const m = criarArmazenamento();
    m.setItem('encomendas:pedidos', JSON.stringify([antigo(6), antigo(7)]));
    m.setItem('encomendas:ultimo-numero', '7');
    const r = criarRepositoriosLocais(m);
    const criado = await r.pedidos.criar({ ...novo });
    expect(criado.numero).toBe(5400);
    expect((await r.pedidos.listar()).map((p) => [p.id, p.numero])).toEqual([[criado.id, 5400], ['antigo-7', 7], ['antigo-6', 6]]);
  });

  it('com o último 5410, o próximo é o 5411 (com o contador guardado ou só com os pedidos)', async () => {
    const comContador = criarArmazenamento();
    comContador.setItem('encomendas:ultimo-numero', '5410');
    expect((await criarRepositoriosLocais(comContador).pedidos.criar({ ...novo })).numero).toBe(5411);

    const soPedidos = criarArmazenamento();
    soPedidos.setItem('encomendas:pedidos', JSON.stringify([antigo(7), antigo(5410)]));
    expect((await criarRepositoriosLocais(soPedidos).pedidos.criar({ ...novo })).numero).toBe(5411);
  });

  it('número de pedido na lixeira ou apagado de vez nunca é reutilizado', async () => {
    const m = criarArmazenamento();
    const r = criarRepositoriosLocais(m);
    const a = await r.pedidos.criar({ ...novo });
    const b = await r.pedidos.criar({ ...novo });
    await r.pedidos.excluir(b.id); // 5401 na lixeira
    const c = await r.pedidos.criar({ ...novo });
    expect(c.numero).toBe(5402);
    await r.pedidos.apagar(c.id); // 5402 apagado de vez
    await r.pedidos.apagar(b.id);
    await r.pedidos.apagar(a.id);
    // depois de religar, sem nenhum pedido guardado, o contador continua valendo
    expect((await criarRepositoriosLocais(m).pedidos.criar({ ...novo })).numero).toBe(5403);
  });

  it('no servidor, criações ao mesmo tempo nunca repetem número', async () => {
    const { repos } = servidor({ 'encomendas:pedidos': [antigo(7)], 'encomendas:ultimo-numero': 7 });
    const criados = await Promise.all(Array.from({ length: 12 }, () => repos.pedidos.criar({ ...novo, itens: [] })));
    const numeros = criados.map((p) => p.numero).sort((x, y) => x - y);
    expect(numeros).toEqual(Array.from({ length: 12 }, (_, i) => 5400 + i));
    expect(new Set(criados.map((p) => p.id)).size).toBe(12);
    expect((await repos.pedidos.obter('antigo-7'))?.numero).toBe(7);
  });
});

describe('pedido com preferência de horário, responsável e ponto de referência', () => {
  it('guarda e devolve os campos novos; pedidos antigos sem eles continuam abrindo', async () => {
    const m = criarArmazenamento();
    m.setItem('encomendas:pedidos', JSON.stringify([antigo(3)]));
    const r = criarRepositoriosLocais(m);
    const criado = await r.pedidos.criar({
      ...novo,
      endereco: { ...novo.endereco!, referencia: 'Portão Azul, ao Lado da Padaria' },
      horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
      responsavelPeloRecebimento: { nome: 'Maria Lima', contato: '(11) 91234-5678' },
    });
    const lido = (await r.pedidos.obter(criado.id))!;
    expect(lido.horarioParaReceber).toEqual({ periodo: 'personalizado', de: '13:00', ate: '15:00' });
    expect(lido.responsavelPeloRecebimento).toEqual({ nome: 'Maria Lima', contato: '(11) 91234-5678' });
    expect(lido.endereco?.referencia).toBe('Portão Azul, ao Lado da Padaria');
    const velho = (await r.pedidos.obter('antigo-3'))!;
    expect(velho.horarioParaReceber).toBeUndefined();
    expect(velho.responsavelPeloRecebimento).toBeUndefined();
    expect(velho.endereco?.referencia).toBeUndefined();
  });

  it('recusa horário personalizado com o fim antes do começo e responsável sem contato (nada é gravado)', async () => {
    const r = criarRepositoriosLocais(criarArmazenamento());
    await expect(r.pedidos.criar({ ...novo, horarioParaReceber: { periodo: 'personalizado', de: '15:00', ate: '13:00' } })).rejects.toThrow('O horário final precisa ser depois do inicial.');
    await expect(r.pedidos.criar({ ...novo, horarioParaReceber: { periodo: 'personalizado', de: '15h', ate: '16:00' } })).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(r.pedidos.criar({ ...novo, responsavelPeloRecebimento: { nome: 'Maria', contato: '' } })).rejects.toThrow('Contato com DDD.');
    expect(await r.pedidos.listar()).toEqual([]);
  });
});

describe('mudança em lote das situações', () => {
  async function preparar() {
    const m = criarArmazenamento();
    const r = criarRepositoriosLocais(m);
    const aguardando = await r.pedidos.criar({ ...novo, formaDePagamento: 'a-combinar', comprovante: undefined, situacaoDoPagamento: 'Aguardando pagamento' });
    const comComprovante = await r.pedidos.criar({ ...novo });
    const pago = await r.pedidos.criar({ ...novo });
    await r.pedidos.salvar({ ...pago, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação', veiculoId: 'v1' });
    return { m, r, aguardando, comComprovante, pago };
  }

  it('entrega: os que ainda não têm o pagamento confirmado ficam de fora com o motivo; os válidos mudam mesmo assim', async () => {
    const { r, aguardando, comComprovante, pago } = await preparar();
    const resultados = await r.pedidos.mudarEmLote({ ids: [aguardando.id, pago.id, comComprovante.id], campo: 'situacaoDaEntrega', valor: 'Pronto' });
    expect(resultados).toEqual([
      { id: aguardando.id, numero: aguardando.numero, cliente: 'Ana Souza', de: 'A preparar', para: 'Pronto', alterado: false, motivo: 'Aguardando confirmação do pagamento.' },
      { id: pago.id, numero: pago.numero, cliente: 'Ana Souza', de: 'Em preparação', para: 'Pronto', alterado: true },
      { id: comComprovante.id, numero: comComprovante.numero, cliente: 'Ana Souza', de: 'A preparar', para: 'Pronto', alterado: false, motivo: 'Aguardando confirmação do pagamento.' },
    ]);
    expect((await r.pedidos.obter(aguardando.id))?.situacaoDaEntrega).toBe('A preparar');
    expect((await r.pedidos.obter(comComprovante.id))?.situacaoDaEntrega).toBe('A preparar');
    // só o campo escolhido muda: pagamento, veículo, itens e comprovante continuam como estavam
    const depois = (await r.pedidos.obter(pago.id))!;
    expect(depois).toEqual({ ...pago, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });
  });

  it('pagamento: confirmar leva o pedido "A preparar" para "Em preparação", como na troca de um pedido só; o que já andou não volta', async () => {
    const { r, aguardando, comComprovante, pago } = await preparar();
    await r.pedidos.salvar({ ...(await r.pedidos.obter(pago.id))!, situacaoDaEntrega: 'Pronto' });
    const resultados = await r.pedidos.mudarEmLote({ ids: [aguardando.id, comComprovante.id, pago.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    expect(resultados.map((x) => [x.alterado, x.entregaTambem, x.motivo])).toEqual([
      [true, 'Em preparação', undefined],
      [true, 'Em preparação', undefined],
      [false, undefined, 'O pedido já está nessa situação.'],
    ]);
    expect((await r.pedidos.obter(aguardando.id))).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect((await r.pedidos.obter(pago.id))?.situacaoDaEntrega).toBe('Pronto');
    // "Em análise" não começa o preparo
    const analise = await r.pedidos.mudarEmLote({ ids: [pago.id], campo: 'situacaoDoPagamento', valor: 'Em análise' });
    expect(analise[0]).toMatchObject({ alterado: true, de: 'Confirmado', para: 'Em análise' });
    expect(analise[0].entregaTambem).toBeUndefined();
    expect((await r.pedidos.obter(pago.id))?.situacaoDaEntrega).toBe('Pronto');
  });

  it('pedido na lixeira, pedido que não existe e id repetido: ficam de fora com o motivo e não atrapalham os outros', async () => {
    const { r, aguardando, comComprovante } = await preparar();
    await r.pedidos.excluir(aguardando.id);
    const resultados = await r.pedidos.mudarEmLote({ ids: [aguardando.id, 'nao-existe', comComprovante.id, comComprovante.id], campo: 'situacaoDoPagamento', valor: 'Em análise' });
    expect(resultados.map((x) => [x.id, x.alterado, x.motivo])).toEqual([
      [aguardando.id, false, 'O pedido está na lixeira.'],
      ['nao-existe', false, 'Pedido não encontrado.'],
      [comComprovante.id, true, undefined],
    ]);
    expect((await r.pedidos.obter(aguardando.id))?.situacaoDoPagamento).toBe('Aguardando pagamento');
  });

  it('o comprovante guardado à parte continua no pedido depois da mudança em lote', async () => {
    const { r, comComprovante } = await preparar();
    await r.pedidos.mudarEmLote({ ids: [comComprovante.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    expect((await r.pedidos.obter(comComprovante.id))?.comprovante).toEqual(COMPROVANTE_DE_TESTE);
  });

  it('recusa campo ou situação que não existe, sem mudar nada', async () => {
    const { r, comComprovante } = await preparar();
    const invalidas = [
      { ids: [comComprovante.id], campo: 'total', valor: 'Confirmado' },
      { ids: [comComprovante.id], campo: 'situacaoDoPagamento', valor: 'Pago' },
      { ids: [comComprovante.id], campo: 'situacaoDaEntrega', valor: 'Confirmado' },
      { ids: 'todos', campo: 'situacaoDoPagamento', valor: 'Confirmado' },
    ];
    for (const mudanca of invalidas) await expect(r.pedidos.mudarEmLote(mudanca as never)).rejects.toBeInstanceOf(ErroDeAcesso);
    expect((await r.pedidos.obter(comComprovante.id))?.situacaoDoPagamento).toBe('Comprovante enviado');
  });

  it('pelo servidor: o lote é aplicado lá e volta um resultado por pedido', async () => {
    const { repos } = servidor();
    const a = await repos.pedidos.criar({ ...novo, itens: [] });
    const b = await repos.pedidos.criar({ ...novo, itens: [] });
    await repos.pedidos.mudarEmLote({ ids: [a.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    const resultados = await repos.pedidos.mudarEmLote({ ids: [a.id, b.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(resultados.map((x) => [x.numero, x.alterado, x.motivo ?? null])).toEqual([
      [5400, true, null],
      [5401, false, 'Aguardando confirmação do pagamento.'],
    ]);
    expect((await repos.pedidos.obter(a.id))?.situacaoDaEntrega).toBe('Em transporte');
    expect((await repos.pedidos.obter(b.id))?.situacaoDaEntrega).toBe('A preparar');
    await expect(repos.pedidos.mudarEmLote({ ids: [a.id], campo: 'situacaoDoPagamento', valor: 'Pago' as never })).rejects.toBeInstanceOf(ErroDeAcesso);
  });
});
