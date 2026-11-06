/**
 * O frete pela distância e o preço calculado pela API (como um navegador de verdade), com um medidor de distância de
 * mentira: quem pode calcular e configurar, o frete refeito no servidor ao criar o pedido, o retrato da regra guardado
 * no pedido e nunca mudado depois, e o preço calculado dos produtos cadastrados à mão.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import { custoDoProdutoNovo } from '@/dominio/cadastro-de-produto';
import type { Endereco } from '@/dominio/contas';
import { arredondar } from '@/dominio/dinheiro';
import { MENSAGEM_FRETE_MUDOU, REGRA_PADRAO_DO_FRETE, type FreteDoPedido, type MedidorDeDistancia } from '@/dominio/frete';
import type { Pedido } from '@/dominio/pedidos';
import type { Produto } from '@/dominio/produtos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { MENSAGEM_VITRINE_FECHADA } from '@/dominio/vitrine-aberta';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const CASA: Endereco = { cep: '04538-133', logradouro: 'Avenida Brigadeiro Faria Lima', numero: '3477', complemento: '', bairro: 'Itaim Bibi', cidade: 'São Paulo', uf: 'SP' };

/** Um medidor de mentira: 10 km para todo endereço (ou o que o teste mandar) e anota quem pediu. */
function medidorFalso() {
  const chamadas: { origem: Endereco; destino: Endereco; limitarPor?: string }[] = [];
  let resposta: Awaited<ReturnType<MedidorDeDistancia['medir']>> = { km: 10 };
  const medidor: MedidorDeDistancia = {
    medir: async (origem, destino, opcoes) => {
      chamadas.push({ origem, destino, limitarPor: opcoes?.limitarPor });
      return resposta;
    },
  };
  return { medidor, chamadas, responder: (r: typeof resposta) => (resposta = r) };
}

const pedido = (frete?: FreteDoPedido, tipo: 'entrega' | 'retirada' = 'entrega') => ({
  contaId: 'qualquer',
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 1, precoAplicado: 0.01, valor: 0.01 }],
  subtotal: 0.01,
  total: 0.01,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  ...(tipo === 'entrega' && { endereco: CASA }),
  entrega: { tipo },
  ...(frete && { frete }),
});

const LIGADO = { ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: true };

async function cenario() {
  const falso = medidorFalso();
  const app = criarAppDeTeste(criarArmazenamento(), { medidorDeDistancia: falso.medidor });
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  // o cálculo pela distância vem desligado de fábrica (16/10/2026): estes testes o ligam
  await repos.frete.salvar(LIGADO);
  const ana = navegador(app);
  const conta = ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { app, adm, repos, ana, conta, ...falso };
}

describe('frete: quem pode', () => {
  it('o cliente calcula (a conta do limite é a da sessão); quem não entrou, não; a configuração é só do administrador', async () => {
    const { app, ana, conta, chamadas, repos } = await cenario();
    const frete = await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA, { limitarPor: 'outra-pessoa' }));
    // 10 km de carro: (12 + 6 × 2) × 1,3 = 31,20 → 31,50
    expect(frete).toMatchObject({ situacao: 'calculado', valor: 31.5, distanciaKm: 10 });
    expect(chamadas[0]).toMatchObject({ origem: RETIRADA, destino: CASA, limitarPor: conta.id });

    expect((await navegador(app).chamar('frete', 'calcular', CASA)).status).toBe(401);
    expect((await ana.chamar('frete', 'obter')).status).toBe(403);
    expect((await ana.chamar('frete', 'salvar', { ...REGRA_PADRAO_DO_FRETE, taxaDeSaida: 0 })).status).toBe(403);
    expect((await repos.frete.obter()).taxaDeSaida).toBe(12);
  });

  it('a configuração guarda o endereço de saída, que passa na frente da retirada; a tabela é a do sistema (04/11/2026)', async () => {
    const { repos, ana, chamadas } = await cenario();
    const saida = { ...RETIRADA, logradouro: 'Rua da Cozinha', numero: '5' };
    // os números que vierem não valem: a conta continua de carro, com a tabela do sistema
    await repos.frete.salvar({ ...LIGADO, veiculo: 'moto', taxaDeSaida: 50, saida });
    expect(await resultado(ana.chamar('frete', 'calcular', CASA))).toMatchObject({ situacao: 'calculado', valor: 31.5, regra: { taxaDeSaida: 12, veiculo: 'carro' } });
    expect(chamadas[0].origem).toMatchObject({ logradouro: 'Rua da Cozinha', numero: '5' });
    expect(await repos.frete.obter()).toMatchObject({ modo: 'sistema', taxaDeSaida: 12, veiculo: 'carro' });
  });

  it('frete próprio: cobra o valor fixo sem medir a distância (nem o mapa, nem a saída); valor inválido é recusado', async () => {
    const { repos, ana, chamadas } = await cenario();
    await expect(repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 0 })).rejects.toThrow('Use um valor maior que zero.');
    await expect(repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio' })).rejects.toThrow('Use um valor maior que zero.');
    expect((await repos.frete.obter()).modo).toBe('sistema');
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20, calcularPorDistancia: false });
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: { ...RETIRADA, logradouro: '', numero: '', cep: '' } });
    const frete = await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA));
    expect(frete).toMatchObject({ situacao: 'calculado', valor: 20 });
    expect(frete).not.toHaveProperty('distanciaKm');
    expect(frete).not.toHaveProperty('regra');
    expect(chamadas).toEqual([]);
    expect(await resultado(ana.chamar('frete', 'ligado'))).toBe(true);
  });

  it('desligado, sem saída, endereço incompleto, além do limite ou com o mapa fora: "a combinar" com o motivo', async () => {
    const { repos, ana, responder, chamadas } = await cenario();
    const calcular = () => resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA));
    expect(await resultado(ana.chamar('frete', 'calcular', { ...CASA, numero: '' }))).toMatchObject({ situacao: 'a-combinar', motivo: 'endereco-incompleto' });
    responder({ km: 45 });
    expect(await calcular()).toMatchObject({ situacao: 'a-combinar', motivo: 'acima-do-limite', distanciaKm: 45 });
    responder({ motivo: 'falha' });
    expect(await calcular()).toMatchObject({ situacao: 'a-combinar', motivo: 'falha' });
    responder({ km: 3 });
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: false });
    const antes = chamadas.length;
    expect(await calcular()).toMatchObject({ situacao: 'a-combinar', motivo: 'desligado' });
    // desligado, nada vai ao mapa; e qualquer pessoa sabe só se está ligado
    expect(chamadas.length).toBe(antes);
    expect(await resultado(ana.chamar('frete', 'ligado'))).toBe(false);
    await repos.frete.salvar(LIGADO);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: { ...RETIRADA, logradouro: '', numero: '', cep: '' } });
    expect(await calcular()).toMatchObject({ situacao: 'a-combinar', motivo: 'sem-saida' });
  });

  it('sem medidor (sem a chave do mapa), o frete fica a combinar', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const ana = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
    await repos.frete.salvar(LIGADO);
    expect(await resultado(ana.chamar('frete', 'calcular', CASA))).toMatchObject({ situacao: 'a-combinar', motivo: 'sem-servico' });
  });
});

describe('frete no pedido', () => {
  it('com a vitrine fechada, o pedido é recusado antes de calcular o frete (nenhuma consulta ao mapa)', async () => {
    const { ana, repos, chamadas } = await cenario();
    const fechado = { aberto: false, inicio: '', fim: '' };
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: false, automatico: false, dias: Array.from({ length: 7 }, () => fechado) } });
    const r = await ana.chamar('pedidos', 'criar', pedido({ situacao: 'calculado', valor: 31.5, distanciaKm: 10, calculadoEm: '' } as FreteDoPedido));
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erro?: string }).erro).toBe(MENSAGEM_VITRINE_FECHADA);
    expect(chamadas).toHaveLength(0);
  });

  it('o servidor refaz o frete: guarda a distância, o valor, a regra usada e quando, e soma no total', async () => {
    const { ana, repos } = await cenario();
    const mostrado = await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA));
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido(mostrado)));
    const guardado = (await repos.pedidos.obter(criado.id))!;
    expect(guardado.frete).toMatchObject({ situacao: 'calculado', valor: 31.5, distanciaKm: 10, regra: { taxaDeSaida: 12, kmIncluidos: 4, valorPorKm: 2, veiculo: 'carro', multiplicadorDoCarro: 1.3 } });
    expect(typeof guardado.frete!.calculadoEm).toBe('string');
    expect(guardado.total).toBe(arredondar(guardado.subtotal + 31.5));
  });

  it('o valor que a tela manda não vale: diferente do que o servidor calcula, a encomenda volta para conferir', async () => {
    const { ana, repos } = await cenario();
    const mostrado = await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA));
    const resposta = await ana.chamar('pedidos', 'criar', pedido({ ...mostrado, valor: 1 } as FreteDoPedido));
    expect(resposta.status).toBe(400);
    expect(((await resposta.json()) as { erro: string }).erro).toBe(MENSAGEM_FRETE_MUDOU);
    // a tela que diz "a combinar" com o frete calculável também volta
    expect((await ana.chamar('pedidos', 'criar', pedido())).status).toBe(400);
    expect(await repos.pedidos.listar()).toEqual([]);
  });

  it('frete próprio: o servidor refaz a conta; guarda o valor fixo, sem distância, e soma no total; outro valor da tela volta', async () => {
    const { ana, repos, chamadas } = await cenario();
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20 });
    const mostrado = await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA));
    const errado = await ana.chamar('pedidos', 'criar', pedido({ ...mostrado, valor: 1 } as FreteDoPedido));
    expect(((await errado.json()) as { erro: string }).erro).toBe(MENSAGEM_FRETE_MUDOU);
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido(mostrado)));
    const guardado = (await repos.pedidos.obter(criado.id))!;
    expect(guardado.frete).toMatchObject({ situacao: 'calculado', valor: 20 });
    expect(guardado.frete).not.toHaveProperty('distanciaKm');
    expect(guardado.total).toBe(arredondar(guardado.subtotal + 20));
    expect(chamadas).toEqual([]);
  });

  it('com o mapa fora do ar a encomenda segue, com o frete a combinar fora do total', async () => {
    const { ana, repos, responder } = await cenario();
    responder({ motivo: 'falha' });
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido()));
    const guardado = (await repos.pedidos.obter(criado.id))!;
    expect(guardado.frete).toMatchObject({ situacao: 'a-combinar', motivo: 'falha' });
    expect(guardado.total).toBe(guardado.subtotal);
  });

  it('na retirada não há frete', async () => {
    const { ana, repos, chamadas } = await cenario();
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido(undefined, 'retirada')));
    const guardado = (await repos.pedidos.obter(criado.id))!;
    expect(guardado).not.toHaveProperty('frete');
    expect(guardado.total).toBe(guardado.subtotal);
    expect(chamadas).toEqual([]);
  });

  it('o frete de um pedido feito nunca muda: nem com a regra nova, nem pelo que uma tela grava', async () => {
    const { ana, repos } = await cenario();
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido(await resultado<FreteDoPedido>(ana.chamar('frete', 'calcular', CASA)))));
    await repos.frete.salvar({ ...LIGADO, taxaDeSaida: 50 });
    const antes = (await repos.pedidos.obter(criado.id))!;
    await repos.pedidos.salvar({ ...antes, frete: { ...(antes.frete as Extract<FreteDoPedido, { situacao: 'calculado' }>), valor: 999 } });
    await repos.pedidos.salvar({ ...antes, frete: undefined });
    await repos.pedidos.mudarEmLote({ ids: [criado.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    expect((await repos.pedidos.obter(criado.id))!.frete).toEqual(antes.frete);
  });

  it('os pedidos de antes do frete continuam sem o campo ("A combinar")', async () => {
    const { repos } = await cenario();
    const antigo = await repos.pedidos.criar({ ...(pedido() as unknown as Parameters<typeof repos.pedidos.criar>[0]) });
    await repos.pedidos.salvar({ ...antigo, observacoes: 'sem castanhas' });
    expect((await repos.pedidos.obter(antigo.id))!).not.toHaveProperty('frete');
  });
});

describe('preço calculado de um produto cadastrado à mão', () => {
  it('a loja e o pedido cobram custo da receita ÷ (1 − % de venda) + embalagem', async () => {
    const { ana, repos } = await cenario();
    const novo = await repos.produtos.criar({
      nome: 'Torta da Casa',
      categoria: 'Tortas',
      disponibilidade: 'a-venda',
      embalagemId: 'embalagem-da-planilha',
      receitaId: 'torta-mousse-de-alho-poro',
      modoDePreco: 'calculado',
      percentualVenda: 40,
    });
    const [insumos, preparos, receitas] = await Promise.all([repos.insumos.listar(), repos.preparos.listar(), repos.receitas.listar()]);
    const custo = custoDoProdutoNovo(novo, { insumos, preparos, receitas });
    expect(custo).toBeGreaterThan(0);
    const esperado = custo / (1 - 0.4) + 10;
    const vitrine = await resultado<Produto[]>(ana.chamar('produtos', 'listar'));
    expect(vitrine.find((p) => p.id === novo.id)!.precoInformado).toBeCloseTo(esperado, 10);
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', { ...pedido(undefined, 'retirada'), itens: [{ produtoId: novo.id, nome: 'x', modo: 'unidades', quantidade: 2, precoAplicado: 0, valor: 0 }] }));
    expect(criado.itens[0]).toMatchObject({ precoAplicado: arredondar(esperado), valor: arredondar(arredondar(esperado) * 2) });
  });

  it('sem custo (a receita ligada saiu do cadastro), não aparece na loja e o pedido é recusado', async () => {
    const { ana, repos } = await cenario();
    const novo = await repos.produtos.criar({ nome: 'Sem Custo', categoria: 'Tortas', disponibilidade: 'a-venda', embalagemId: '', receitaId: 'receita-que-nao-existe', modoDePreco: 'calculado' });
    const vitrine = await resultado<Produto[]>(ana.chamar('produtos', 'listar'));
    expect(vitrine.find((p) => p.id === novo.id)).not.toHaveProperty('precoInformado');
    const resposta = await ana.chamar('pedidos', 'criar', { ...pedido(undefined, 'retirada'), itens: [{ produtoId: novo.id, nome: 'x', modo: 'unidades', quantidade: 1, precoAplicado: 0, valor: 0 }] });
    expect(resposta.status).toBe(409);
  });
});
