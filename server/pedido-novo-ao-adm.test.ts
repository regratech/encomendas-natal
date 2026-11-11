/**
 * O e-mail de pedido novo ao administrador (pedido da dona de 04/11/2026), pela API como um navegador de verdade: cada
 * administrador ativo do buffet recebe, no e-mail de verdade da participação (nunca a identidade interna); o cliente não
 * recebe; sem o envio (sem o Resend) ou com o envio falhando, o pedido é criado do mesmo jeito.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EnviadorDeEmail, MensagemDeEmail } from '@/dominio/notificacoes';
import type { Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarEnviadoresResend } from './enviador-de-email';
import { criarMembrosNaMemoria, DOMINIO_DAS_IDENTIDADES, type Membro } from './membros';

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

const adm = (usuarioId: string, email: string, mais: Partial<Membro> = {}): Membro => ({ buffetId: REGRA_3, usuarioId, email, papel: 'adm', ativo: true, ...mais });

/** Duas administradoras ativas, uma desativada, uma da equipe e uma de outro buffet. */
const MEMBROS = [
  adm('u1', 'dona@buffet.com'),
  adm('u2', 'socia@buffet.com'),
  adm('u3', 'antiga@buffet.com', { ativo: false }),
  adm('u4', 'cozinha@buffet.com', { papel: 'cozinha' }),
  adm('u5', 'outra@buffet.com', { buffetId: 'outro' }),
];

function enviadorQueGuarda(enviar?: EnviadorDeEmail['enviar']) {
  const enviadas: MensagemDeEmail[] = [];
  const enviador: EnviadorDeEmail = {
    ligado: true,
    enviar: async (m) => {
      enviadas.push(m);
      return enviar ? enviar(m) : { enviado: true };
    },
  };
  return { enviadas, enviadorDoAdm: () => enviador };
}

async function cenario(opcoes: Parameters<typeof criarAppDeTeste>[1] = {}) {
  const app = criarAppDeTeste(criarArmazenamento(), { membros: criarMembrosNaMemoria(MEMBROS), ...opcoes });
  const ana = navegador(app);
  await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  return ana;
}

afterEach(() => vi.restoreAllMocks());

describe('o e-mail de pedido novo ao administrador', () => {
  it('as duas administradoras ativas recebem o resumo com o link do pedido; o cliente e os outros não recebem', async () => {
    const { enviadas, enviadorDoAdm } = enviadorQueGuarda();
    const ana = await cenario({ enviadorDoAdm });
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido));
    expect(enviadas.map((m) => m.para).sort()).toEqual(['dona@buffet.com', 'socia@buffet.com']);
    expect(enviadas.map((m) => m.para)).not.toContain('ana@ex.com');
    for (const m of enviadas) {
      expect(m.assunto).toBe(`Novo pedido #${feito.numero} de Ana Souza`);
      expect(m.texto).toContain('Um novo pedido foi recebido na loja Regra 3.');
      expect(m.texto).toContain('Itens:\n2 x Beef Wellington');
      expect(m.botao).toEqual({ rotulo: 'Abrir pedido', link: `http://localhost/adm/pedidos/${feito.id}` });
    }
  });

  it('nunca manda para a identidade interna de um buffet (só para o e-mail de verdade)', async () => {
    const { enviadas, enviadorDoAdm } = enviadorQueGuarda();
    const interna = `${'a'.repeat(40)}@${DOMINIO_DAS_IDENTIDADES}`;
    const app = criarAppDeTeste(criarArmazenamento(), { membros: criarMembrosNaMemoria([adm('u1', 'dona@buffet.com'), adm('u9', interna)]), enviadorDoAdm });
    const ana = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await resultado(ana.chamar('pedidos', 'criar', pedido));
    expect(enviadas.map((m) => m.para)).toEqual(['dona@buffet.com']);
  });

  it('sem o Resend, o pedido é criado do mesmo jeito (e nada é enviado)', async () => {
    const ana = await cenario();
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido));
    expect(feito.id).toBeTruthy();
    const semChave = criarEnviadoresResend(async () => 'Regra 3', {});
    expect(semChave).toBeUndefined();
  });

  it('com o envio falhando, o pedido é criado do mesmo jeito', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { enviadas, enviadorDoAdm } = enviadorQueGuarda(async () => Promise.reject(new Error('Resend fora do ar')));
    const ana = await cenario({ enviadorDoAdm });
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido));
    expect(feito.id).toBeTruthy();
    expect(enviadas).toHaveLength(2);
    expect(erro).toHaveBeenCalled();
  });

  it('pela loja com barra (/<nome>/api): o link leva o nome da loja', async () => {
    const { enviadas, enviadorDoAdm } = enviadorQueGuarda();
    const VERCEL = 'http://encomendas-natal.vercel.app';
    const app = criarAppDeTeste(criarArmazenamento(), {
      membros: criarMembrosNaMemoria(MEMBROS),
      enviadorDoAdm,
      buffets: { catalogo: criarCatalogoNaMemoria([{ id: REGRA_3, subdominio: 'regra3' }]), configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
    });
    const ana = navegador(app);
    expect((await ana.postar(`${VERCEL}/regra3/api/sessao/cliente/nova`, { nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).status).toBe(200);
    const feito = await resultado<Pedido>(ana.postar(`${VERCEL}/regra3/api/repositorio`, { grupo: 'pedidos', metodo: 'criar', args: [pedido] }));
    expect(enviadas).toHaveLength(2);
    for (const m of enviadas) expect(m.botao?.link).toBe(`${VERCEL}/regra3/adm/pedidos/${feito.id}`);
  });

  it('o administrador lançando um pedido não recebe o aviso', async () => {
    const { enviadas, enviadorDoAdm } = enviadorQueGuarda();
    const app = criarAppDeTeste(criarArmazenamento(), { membros: criarMembrosNaMemoria(MEMBROS), enviadorDoAdm });
    const dona = navegador(app);
    await dona.entrarComoAdm();
    await resultado(dona.chamar('pedidos', 'criar', pedido));
    expect(enviadas).toEqual([]);
  });

  it('pelo Resend: o botão "Abrir pedido" no HTML (escapado) e o link no texto simples', async () => {
    const corpos: { html: string; text: string; to: string[] }[] = [];
    const buscar = (async (_url: string, init: RequestInit) => {
      corpos.push(JSON.parse(String(init.body)));
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const enviador = criarEnviadoresResend(async () => 'Buffet <da> Ana', { EMAIL_CHAVE_DA_API: 'chave-de-teste' }, buscar)!('b1');
    await enviador.enviar({ para: 'dona@buffet.com', nome: '', assunto: 'Novo pedido', texto: 'Pedido #5400', botao: { rotulo: 'Abrir pedido', link: 'https://loja.com/adm/pedidos/a&b' } });
    expect(corpos[0].to).toEqual(['dona@buffet.com']);
    expect(corpos[0].html).toContain('<a href="https://loja.com/adm/pedidos/a&#38;b"');
    expect(corpos[0].html).toContain('>Abrir pedido</a>');
    expect(corpos[0].html).toContain('Buffet &#60;da&#62; Ana');
    expect(corpos[0].text).toBe('Pedido #5400\n\nAbrir pedido: https://loja.com/adm/pedidos/a&b');
  });
});
