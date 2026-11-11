/**
 * Os e-mails de senha pelo Resend (pedido da dona de 29/10/2026): o pedido que vai ao Resend (remetente com o nome do
 * buffet, o link, sem a chave fora do cabeçalho), "Esqueci minha senha" em qualquer buffet (o link da conta DESTE
 * buffet, para o e-mail de verdade; o Supabase não manda nada) e o "Enviar link por e-mail" da ficha (convite para quem
 * nunca entrou, troca para quem já entrou; sem o domínio configurado, no endereço do pedido com o nome da loja depois da
 * barra, 03/11/2026).
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp, MENSAGEM_LINK_ENVIADO, MENSAGEM_LINK_SEM_ENVIO } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarEnviadoresResend } from './enviador-de-email';
import { criarCarteiroResend, montarEmail, REMETENTE_PADRAO, type CarteiroDeSenha, type EmailDeSenha } from './carteiro-de-senha';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, DOMINIO_DAS_IDENTIDADES } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const HOST_R3 = 'regra3.exemplo.test';
const HOST_B = 'buffet-b.exemplo.test';
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };

function montar(opcoes: { carteiro?: boolean; dominio?: boolean } = {}) {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const configuracao = configuracaoDosEnderecos({ ...(opcoes.dominio !== false && { DOMINIO_PRINCIPAL: 'exemplo.test' }), HOSTS_LEGADOS: `${HOST_R3}=regra3`, NODE_ENV: 'production' });
  const cartas: EmailDeSenha[] = [];
  const carteiro: CarteiroDeSenha = { enviar: async (e) => void cartas.push(e) };
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    ...(opcoes.carteiro !== false && { carteiro }),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  return { falsa, administradores, em, cartas };
}

/** A dona no Regra 3 com o buffet B criado pela plataforma. */
async function comBuffetB(opcoes: { carteiro?: boolean; dominio?: boolean } = {}) {
  const m = montar(opcoes);
  m.administradores.incluir(m.falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const n = m.em(HOST_R3);
  expect((await n.entrarComoAdm()).status).toBe(200);
  const r = await n.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO_B, produtos: [] });
  expect(r.status).toBe(200);
  const B = ((await r.json()) as { buffet: { id: string } }).buffet.id;
  const ficha = async () => ((await (await n.buscar(`/api/plataforma/buffets/${B}`)).json()) as { ficha: { administradores: { id: string }[] } }).ficha;
  return { ...m, n, B, ficha };
}

const tokenDo = (link: string) => new URL(link).searchParams.get('token_hash') ?? '';

describe('o pedido ao Resend', () => {
  it('sem a chave, não há carteiro; com ela, o remetente leva o nome do buffet e a chave vai só no cabeçalho', async () => {
    expect(criarCarteiroResend({})).toBeUndefined();
    const pedidos: { url: string; init: RequestInit }[] = [];
    const buscar = (async (url: string, init: RequestInit) => (pedidos.push({ url, init }), new Response('{}', { status: 200 }))) as unknown as typeof fetch;
    const carteiro = criarCarteiroResend({ EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    await carteiro.enviar({ para: 'ana@ex.com', nomeDoBuffet: 'Buffet "B" <x>', link: 'https://b.exemplo.test/criar-senha?token_hash=t1&type=recovery', tipo: 'troca' });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].url).toBe('https://api.resend.com/emails');
    expect((pedidos[0].init.headers as Record<string, string>).Authorization).toBe('Bearer re_teste');
    const corpo = JSON.parse(String(pedidos[0].init.body)) as { from: string; to: string[]; subject: string; html: string; text: string };
    expect(corpo.from).toBe(`Buffet B x <${REMETENTE_PADRAO}>`);
    expect(corpo.to).toEqual(['ana@ex.com']);
    expect(corpo.text).toContain('https://b.exemplo.test/criar-senha?token_hash=t1&type=recovery');
    expect(JSON.stringify(corpo)).not.toContain('re_teste');
  });

  it('o Resend recusa: erro (quem chama decide o que responder)', async () => {
    const buscar = (async () => new Response('domínio não verificado', { status: 403 })) as unknown as typeof fetch;
    const carteiro = criarCarteiroResend({ EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    await expect(carteiro.enviar({ para: 'a@ex.com', nomeDoBuffet: 'B', link: 'https://x', tipo: 'troca' })).rejects.toThrow(/403/);
  });

  it('o nome do buffet e o link vão escapados no HTML', () => {
    const { html, assunto } = montarEmail({ para: 'a@ex.com', nomeDoBuffet: '<b>Buffet</b>', link: 'https://x/?a=1&b="2"', tipo: 'convite' });
    expect(html).not.toContain('<b>Buffet</b>');
    expect(html).toContain('https://x/?a=1&#38;b=&#34;2&#34;');
    expect(assunto).toBe('Seu acesso à loja <b>Buffet</b>');
  });
});

describe('"Esqueci minha senha" com o Resend', () => {
  it('no outro buffet: o link da conta de B, com o nome de B e o endereço de B, para o e-mail de verdade; a senha nova entra só em B', async () => {
    const { em, cartas, falsa } = await comBuffetB();
    const r = await em(HOST_B).postar('/api/sessao/esqueci', { email: DONO_B.email });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ mensagem: MENSAGEM_LINK_ENVIADO });
    expect(cartas).toHaveLength(1);
    expect(cartas[0]).toMatchObject({ para: DONO_B.email, nomeDoBuffet: 'Buffet B', tipo: 'troca' });
    expect(cartas[0].link.startsWith(`http://${HOST_B}/criar-senha?token_hash=`)).toBe(true);
    expect(cartas[0].link).not.toContain(DOMINIO_DAS_IDENTIDADES);
    // o Supabase não mandou nada
    expect(falsa.enviados).toEqual([]);

    const n = em(HOST_B);
    expect((await n.postar('/api/sessao/criar-senha', { tokenHash: tokenDo(cartas[0].link), tipo: 'recovery', senha: 'senha-nova-b' })).status).toBe(200);
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: DONO_B.email, senha: 'senha-nova-b' })).status).toBe(200);
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(400);
  });

  it('e-mail sem conta no buffet (mesmo com conta em outro buffet): a mesma resposta e nada sai', async () => {
    const { em, cartas } = await comBuffetB();
    // o e-mail da dona tem conta no Regra 3, não em B
    expect(await (await em(HOST_B).postar('/api/sessao/esqueci', { email: ACESSO_ADM.email })).json()).toEqual({ mensagem: MENSAGEM_LINK_ENVIADO });
    expect(await (await em(HOST_B).postar('/api/sessao/esqueci', { email: 'ninguem@ex.com' })).json()).toEqual({ mensagem: MENSAGEM_LINK_ENVIADO });
    expect(cartas).toEqual([]);
  });

  it('no Regra 3: também pelo Resend, com o nome do Regra 3', async () => {
    const { em, cartas, falsa } = montar();
    expect((await em(HOST_R3).postar('/api/sessao/esqueci', { email: ACESSO_ADM.email })).status).toBe(200);
    expect(cartas).toHaveLength(1);
    expect(cartas[0]).toMatchObject({ para: ACESSO_ADM.email, nomeDoBuffet: 'Regra 3', tipo: 'troca' });
    expect(falsa.enviados).toEqual([]);
  });

  it('pela loja com barra (03/11/2026): o link leva o nome da loja depois da barra', async () => {
    const { em, cartas } = await comBuffetB();
    const r = await em(HOST_R3).postar('/buffet-b/api/sessao/esqueci', { email: DONO_B.email });
    expect(await r.json()).toEqual({ mensagem: MENSAGEM_LINK_ENVIADO });
    expect(cartas).toHaveLength(1);
    expect(cartas[0]).toMatchObject({ para: DONO_B.email, nomeDoBuffet: 'Buffet B' });
    expect(cartas[0].link.startsWith(`http://${HOST_R3}/buffet-b/criar-senha?token_hash=`)).toBe(true);
  });

  it('pela loja com barra sem o Resend (o Supabase manda): a página Criar Senha leva o nome da loja', async () => {
    const { em, falsa } = montar({ carteiro: false });
    expect((await em(HOST_R3).postar('/regra3/api/sessao/esqueci', { email: ACESSO_ADM.email })).status).toBe(200);
    expect(falsa.enviados.at(-1)?.endereco).toBe(`http://${HOST_R3}/regra3/criar-senha`);
  });
});

describe('"Enviar link por e-mail" na ficha do buffet', () => {
  it('quem nunca entrou recebe o convite, no endereço de B; depois de entrar, a troca; registrado', async () => {
    const { n, B, ficha, cartas, em } = await comBuffetB();
    const adm = (await ficha()).administradores[0];
    const r = await n.postar(`/api/plataforma/buffets/${B}/administradores/${adm.id}/link`, {});
    expect(r.status).toBe(200);
    expect(cartas[0]).toMatchObject({ para: DONO_B.email, nomeDoBuffet: 'Buffet B', tipo: 'convite' });
    expect(cartas[0].link.startsWith(`https://${HOST_B}/criar-senha?token_hash=`)).toBe(true);

    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    await n.postar(`/api/plataforma/buffets/${B}/administradores/${adm.id}/link`, {});
    expect(cartas[1].tipo).toBe('troca');
  });

  it('sem o domínio (03/11/2026): o link vai para o endereço do pedido com o nome da loja depois da barra', async () => {
    const { n, B, ficha, cartas } = await comBuffetB({ dominio: false });
    const adm = (await ficha()).administradores[0];
    const r = await n.postar(`/api/plataforma/buffets/${B}/administradores/${adm.id}/link`, {});
    expect(r.status).toBe(200);
    expect(cartas).toHaveLength(1);
    expect(cartas[0]).toMatchObject({ para: DONO_B.email, nomeDoBuffet: 'Buffet B', tipo: 'convite' });
    expect(cartas[0].link.startsWith(`http://${HOST_R3}/buffet-b/criar-senha?token_hash=`)).toBe(true);
  });

  it('sem o envio configurado: a recusa explica e nada sai', async () => {
    const semEnvio = await comBuffetB({ carteiro: false });
    const adm2 = (await semEnvio.ficha()).administradores[0];
    const r2 = await semEnvio.n.postar(`/api/plataforma/buffets/${semEnvio.B}/administradores/${adm2.id}/link`, {});
    expect(await r2.json()).toEqual({ erro: MENSAGEM_LINK_SEM_ENVIO, acesso: true });
  });

  it('só a administradora da plataforma: o administrador de B não manda link pela API', async () => {
    const { em, B, ficha } = await comBuffetB();
    const adm = (await ficha()).administradores[0];
    const b = em(HOST_B);
    expect((await b.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    expect((await b.postar(`/api/plataforma/buffets/${B}/administradores/${adm.id}/link`, {})).status).toBeGreaterThanOrEqual(400);
  });
});

describe('os avisos do pedido ao cliente pelo Resend (29/10/2026)', () => {
  it('sem a chave, nada; com ela, cada buffet manda com o próprio nome, o texto e o mesmo texto em HTML', async () => {
    expect(criarEnviadoresResend(async () => 'X', {})).toBeUndefined();
    const corpos: { from: string; to: string[]; subject: string; html: string; text: string }[] = [];
    const buscar = (async (_url: string, init: RequestInit) => (corpos.push(JSON.parse(String(init.body))), new Response('{}'))) as unknown as typeof fetch;
    const nomes: Record<string, string> = { b1: 'Buffet Bela' };
    const doBuffet = criarEnviadoresResend(async (id) => nomes[id], { EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    const texto = 'Olá, Ana.\n\nSeu pedido 5400 está em transporte.\n\nEntrega em:\nRua A, 1';
    expect(await doBuffet('b1').enviar({ para: 'ana@ex.com', nome: 'Ana', assunto: 'Pedido 5400: em transporte', texto })).toEqual({ enviado: true });
    expect(corpos[0]).toMatchObject({ from: `Buffet Bela <${REMETENTE_PADRAO}>`, to: ['ana@ex.com'], subject: 'Pedido 5400: em transporte', text: texto });
    expect(corpos[0].html).toContain('Entrega em:<br>Rua A, 1');
    // sem nome no catálogo: o Regra 3 pelo nome dele
    await doBuffet(REGRA_3).enviar({ para: 'ana@ex.com', nome: 'Ana', assunto: 'A', texto: 'B' });
    expect(corpos[1].from).toBe(`Regra 3 <${REMETENTE_PADRAO}>`);
    // pedido sem e-mail: não tenta
    expect(await doBuffet('b1').enviar({ para: '', nome: '', assunto: 'A', texto: 'B' })).toEqual({ enviado: false, motivo: 'Pedido sem e-mail do cliente' });
    expect(corpos).toHaveLength(2);
  });
});
