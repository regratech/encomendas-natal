/**
 * A vitrine aberta ou fechada (pedido da dona de 06/11/2026), pela API como um navegador de verdade: o administrador
 * grava a chave e o horário; a leitura pública traz a vitrine; com a vitrine fechada (pela chave ou pelo horário de
 * agora), o servidor recusa pedido novo, mesmo que a tela tente.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Conta } from '@/dados/repositorios';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Endereco } from '@/dominio/contas';
import { MENSAGEM_VITRINE_FECHADA } from '@/dominio/vitrine-aberta';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

const pedido = {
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
};

const fechado = { aberto: false, inicio: '', fim: '' };
/** Só a sexta-feira, das 09:00 às 18:00. */
const SO_SEXTA = Array.from({ length: 7 }, (_, i) => (i === 5 ? { aberto: true, inicio: '09:00', fim: '18:00' } : fechado));

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  const ana = navegador(app);
  ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { app, ana, repos, visitante: navegador(app) };
}

const erroDe = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  return { status: resposta.status, erro: ((await resposta.json()) as { erro?: string }).erro };
};

describe('servidor: a vitrine aberta ou fechada', () => {
  afterEach(() => vi.useRealTimers());

  it('de fábrica (nada configurado): o pedido entra, como sempre', async () => {
    const { ana } = await cenario();
    expect((await ana.chamar('pedidos', 'criar', pedido)).status).toBe(200);
  });

  it('a chave desligada: a leitura pública traz a vitrine fechada e o pedido é recusado', async () => {
    const { ana, repos, visitante } = await cenario();
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: false, automatico: false, dias: SO_SEXTA } });
    const publica = await resultado<Record<string, unknown>>(visitante.chamar('configuracao', 'obter'));
    expect(publica.vitrineAberta).toEqual({ ligada: false, automatico: false, dias: SO_SEXTA });
    expect(await erroDe(ana.chamar('pedidos', 'criar', pedido))).toEqual({ status: 400, erro: MENSAGEM_VITRINE_FECHADA });
    expect(await repos.pedidos.listar()).toEqual([]);
  });

  it('pelo horário: fora dele, recusado; dentro dele, o pedido entra (o horário de São Paulo, na hora do pedido)', async () => {
    const { ana, repos } = await cenario();
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: true, automatico: true, dias: SO_SEXTA } });
    vi.useFakeTimers({ toFake: ['Date'] });
    // sexta-feira, 06/11/2026, 08:59 em São Paulo
    vi.setSystemTime(new Date('2026-11-06T08:59:00-03:00'));
    expect(await erroDe(ana.chamar('pedidos', 'criar', pedido))).toEqual({ status: 400, erro: MENSAGEM_VITRINE_FECHADA });
    vi.setSystemTime(new Date('2026-11-06T09:00:00-03:00'));
    expect((await ana.chamar('pedidos', 'criar', pedido)).status).toBe(200);
  });

  it('o administrador não grava uma vitrine com hora fora do formato', async () => {
    const { repos } = await cenario();
    const errado = SO_SEXTA.map((d, i) => (i === 5 ? { aberto: true, inicio: '9h', fim: '18:00' } : d));
    await expect(repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: true, automatico: true, dias: errado } })).rejects.toThrow(
      'Sexta-Feira: informe o início e o fim no formato 09:00.',
    );
  });

  it('pelo horário que passa da meia-noite: sexta 18:00 → 02:00 aceita pedido no sábado à 01:00 e recusa às 02:00', async () => {
    const { ana, repos } = await cenario();
    const noite = SO_SEXTA.map((d, i) => (i === 5 ? { aberto: true, inicio: '18:00', fim: '02:00' } : d));
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: true, automatico: true, dias: noite } });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T01:00:00-03:00'));
    expect((await ana.chamar('pedidos', 'criar', pedido)).status).toBe(200);
    vi.setSystemTime(new Date('2026-11-07T02:00:00-03:00'));
    expect(await erroDe(ana.chamar('pedidos', 'criar', pedido))).toEqual({ status: 400, erro: MENSAGEM_VITRINE_FECHADA });
  });
});
