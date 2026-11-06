/**
 * Os cupons de desconto (pedido da dona de 04/11/2026), pela API como um navegador de verdade: só o administrador lista e
 * cria; a sacola confere um código (com ou sem conta) sem ver a lista; ao criar o pedido o servidor refaz o desconto (o
 * da tela não vale), conta o uso e confere o limite; dois pedidos ao mesmo tempo não passam do limite.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Conta } from '@/dados/repositorios';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Endereco } from '@/dominio/contas';
import { MENSAGEM_CUPOM_ESGOTADO, MENSAGEM_CUPOM_NAO_ENCONTRADO, mensagemDoPedidoMinimo, type Cupom } from '@/dominio/cupons';
import { arredondar } from '@/dominio/dinheiro';
import type { NovoPedido, Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { criarBancoNaMemoria } from './banco-de-chaves';
import { REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from './chaves-dos-metodos';
import { criarFonteSemEstado } from './fonte-de-dados';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

const cupom = (c: Partial<Cupom> = {}): Cupom => ({ id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0, ...c });

/** Um pedido de retirada, com o cupom que a tela mandar (os valores da tela não valem: o servidor refaz). */
const pedido = (extra: Record<string, unknown> = {}) => ({
  contaId: 'qualquer',
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 2, precoAplicado: 0.01, valor: 0.02 }],
  subtotal: 0.02,
  total: 0.02,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
  ...extra,
});

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  const ana = navegador(app);
  ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { app, ana, repos };
}

const erroDe = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  return { status: resposta.status, erro: ((await resposta.json()) as { erro?: string }).erro };
};

describe('cupons: quem pode', () => {
  it('o administrador lista, cria e edita (os usos ficam os guardados); cliente e visitante não listam nem criam', async () => {
    const { app, ana, repos } = await cenario();
    expect(await repos.cupons.salvar(cupom({ codigo: 'natal10' }))).toEqual(cupom());
    await repos.cupons.salvar(cupom({ id: 'c2', codigo: 'FRETE5', tipo: 'valor', desconto: 5, ativo: false }));
    // editar: o desconto muda, os usos que a tela mandar não valem
    await repos.cupons.salvar(cupom({ desconto: 12, usos: 99 }));
    expect(await repos.cupons.listar()).toEqual([cupom({ desconto: 12 }), cupom({ id: 'c2', codigo: 'FRETE5', tipo: 'valor', desconto: 5, ativo: false })]);
    // o código é único (sem diferença de maiúsculas)
    await expect(repos.cupons.salvar(cupom({ id: 'c3', codigo: 'Natal10' }))).rejects.toThrow('Já existe um cupom com esse código.');

    expect((await ana.chamar('cupons', 'listar')).status).toBe(403);
    expect((await ana.chamar('cupons', 'salvar', cupom({ id: 'c9', codigo: 'GRATIS', desconto: 100 }))).status).toBe(403);
    const visitante = navegador(app);
    expect((await visitante.chamar('cupons', 'listar')).status).toBe(401);
    expect((await visitante.chamar('cupons', 'salvar', cupom({ id: 'c9', codigo: 'GRATIS' }))).status).toBe(401);
    expect((await repos.cupons.listar()).map((c) => c.codigo)).toEqual(['NATAL10', 'FRETE5']);
  });

  it('a sacola confere um código, com ou sem conta: o desconto, ou a recusa (sem ver a lista)', async () => {
    const { app, ana, repos } = await cenario();
    await repos.cupons.salvar(cupom({ pedidoMinimo: 50 }));
    await repos.cupons.salvar(cupom({ id: 'c2', codigo: 'DESLIGADO', ativo: false }));
    const visitante = navegador(app);
    expect(await resultado(visitante.chamar('cupons', 'conferir', 'natal10', 200))).toEqual({ codigo: 'NATAL10', desconto: 20, porcentagem: 10 });
    expect(await resultado(ana.chamar('cupons', 'conferir', 'NATAL10', 100))).toEqual({ codigo: 'NATAL10', desconto: 10, porcentagem: 10 });
    expect(await erroDe(visitante.chamar('cupons', 'conferir', 'NATAL10', 49))).toEqual({ status: 400, erro: mensagemDoPedidoMinimo(50) });
    expect(await erroDe(visitante.chamar('cupons', 'conferir', 'DESLIGADO', 200))).toEqual({ status: 400, erro: MENSAGEM_CUPOM_NAO_ENCONTRADO });
    expect(await erroDe(visitante.chamar('cupons', 'conferir', 'NAOEXISTE', 200))).toEqual({ status: 400, erro: MENSAGEM_CUPOM_NAO_ENCONTRADO });
  });
});

describe('cupom no pedido', () => {
  it('o servidor refaz o desconto (o da tela não vale), guarda código e desconto e conta o uso', async () => {
    const { ana, repos } = await cenario();
    await repos.cupons.salvar(cupom());
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'natal10', desconto: 999 }, total: 0 })));
    const desconto = arredondar(feito.subtotal * 0.1);
    expect(feito.cupom).toEqual({ codigo: 'NATAL10', desconto, porcentagem: 10 });
    expect(feito.total).toBe(arredondar(feito.subtotal - desconto));
    expect((await repos.cupons.listar())[0].usos).toBe(1);
    // uma gravação do ADM depois não troca nem tira o cupom do pedido
    await repos.pedidos.salvar({ ...feito, cupom: undefined });
    expect((await repos.pedidos.obter(feito.id))?.cupom).toEqual({ codigo: 'NATAL10', desconto, porcentagem: 10 });
  });

  it('um código trocado na tela (desligado ou que não existe) é recusado: nada é gravado e o uso não conta', async () => {
    const { ana, repos } = await cenario();
    await repos.cupons.salvar(cupom({ ativo: false }));
    for (const codigo of ['NATAL10', 'OUTRO']) {
      expect(await erroDe(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo, desconto: 5 } })))).toEqual({ status: 400, erro: MENSAGEM_CUPOM_NAO_ENCONTRADO });
    }
    expect(await repos.pedidos.listar()).toEqual([]);
    expect((await repos.cupons.listar())[0].usos).toBe(0);
  });

  it('o limite de usos é conferido ao criar o pedido', async () => {
    const { ana, repos } = await cenario();
    await repos.cupons.salvar(cupom({ limiteDeUsos: 1 }));
    await resultado(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } })));
    expect(await erroDe(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } })))).toEqual({ status: 400, erro: MENSAGEM_CUPOM_ESGOTADO });
    expect((await repos.pedidos.listar()).length).toBe(1);
    expect((await repos.cupons.listar())[0].usos).toBe(1);
  });
});

describe('cancelar e reabrir um pedido com cupom (decisão da dona de 04/11/2026)', () => {
  const usos = async (repos: Awaited<ReturnType<typeof cenario>>['repos']) => (await repos.cupons.listar())[0].usos;

  it('cancelar devolve o uso (uma vez só, mesmo cancelando de novo); reabrir conta de novo', async () => {
    const { ana, repos } = await cenario();
    await repos.cupons.salvar(cupom());
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } })));
    expect(await usos(repos)).toBe(1);
    await repos.pedidos.cancelar(feito.id, { motivo: 'Desistiu' });
    expect(await usos(repos)).toBe(0);
    await repos.pedidos.cancelar(feito.id, { motivo: 'Outra vez' });
    expect(await usos(repos)).toBe(0);
    await repos.pedidos.reabrir(feito.id);
    expect(await usos(repos)).toBe(1);
    expect((await repos.pedidos.obter(feito.id))?.cancelamento).toBeUndefined();
  });

  it('reabrir é recusado quando o cupom não tem mais uso: o pedido fica cancelado', async () => {
    const { ana, repos } = await cenario();
    await repos.cupons.salvar(cupom({ limiteDeUsos: 1 }));
    const primeiro = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } })));
    await repos.pedidos.cancelar(primeiro.id);
    // com o uso devolvido, outro pedido usa o cupom até o limite
    await resultado(ana.chamar('pedidos', 'criar', pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } })));
    expect(await usos(repos)).toBe(1);
    await expect(repos.pedidos.reabrir(primeiro.id)).rejects.toThrow(MENSAGEM_CUPOM_ESGOTADO);
    expect((await repos.pedidos.obter(primeiro.id))?.cancelamento).toBeDefined();
    expect(await usos(repos)).toBe(1);
  });

  it('o uso nunca fica abaixo de zero; o cupom apagado nesse meio-tempo não impede reabrir', async () => {
    const armazenamento = criarArmazenamento();
    const local = criarRepositoriosLocais(armazenamento);
    await local.cupons.salvar(cupom());
    const feito = await local.pedidos.criar(pedido({ cupom: { codigo: 'NATAL10', desconto: 0 } }) as unknown as NovoPedido);
    // os usos zerados por fora (dado antigo): cancelar não deixa negativo
    armazenamento.setItem('encomendas:cupons', JSON.stringify([cupom({ usos: 0 })]));
    await local.pedidos.cancelar(feito.id);
    expect((await local.cupons.listar())[0].usos).toBe(0);
    armazenamento.setItem('encomendas:cupons', JSON.stringify([]));
    expect((await local.pedidos.reabrir(feito.id)).cancelamento).toBeUndefined();
    expect(await local.cupons.listar()).toEqual([]);
  });
});

describe('dois pedidos ao mesmo tempo (API sem estado)', () => {
  it('com o limite de 1 uso, só um dos dois leva o cupom', async () => {
    const armazenamento = criarArmazenamento();
    await criarRepositoriosLocais(armazenamento).cupons.salvar(cupom({ tipo: 'valor', desconto: 5, limiteDeUsos: 1 }));
    const fonte = criarFonteSemEstado(criarBancoNaMemoria(armazenamento), { estrito: true, avisar: () => undefined, esperar: async () => undefined });
    const novo = {
      contaId: 'c',
      itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
      subtotal: 100,
      total: 100,
      formaDePagamento: 'a-combinar',
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana', email: 'a@ex.com', whatsapp: '' },
      cupom: { codigo: 'NATAL10', desconto: 0 },
    } as NovoPedido;
    const criar = async () => {
      const exec = fonte.abrir(REGRA_3);
      exec.rotulo = 'pedidos.criar';
      await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chavesPrevistas('pedidos', 'criar', [])]);
      return exec.executar((repos) => repos.pedidos.criar(novo));
    };
    const resultados = await Promise.allSettled([criar(), criar()]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const recusa = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((recusa.reason as Error).message).toBe(MENSAGEM_CUPOM_ESGOTADO);
    const depois = criarRepositoriosLocais(armazenamento);
    expect((await depois.cupons.listar())[0].usos).toBe(1);
    expect((await depois.pedidos.listar()).map((p) => p.total)).toEqual([95]);
  });
});
