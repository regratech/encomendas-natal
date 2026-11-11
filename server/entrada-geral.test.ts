/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): na raiz do endereço principal o administrador entra só com o
 * e-mail e a senha, sem o nome do buffet depois da barra. O servidor acha a participação de administrador pelo e-mail
 * (em todos os buffets), confere a senha na conta daquele buffet e abre o ADM dele: em `/adm` (com o cookie assinado da
 * raiz) ou, no Regra 3, em `/regra3/adm`. Cliente, equipe e e-mail sem conta recebem a mesma resposta de senha errada; o
 * e-mail administrador em dois buffets é recusado (nunca escolhe um). "Esqueci minha senha" e "Criar senha" também.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../testes/navegador';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { criarApp, IDENTIDADE_DA_ISCA, MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS, MENSAGEM_ENTRADA_GERAL_INCORRETA, MENSAGEM_LINK_ENVIADO, MENSAGEM_MUITAS_TENTATIVAS } from './app';
import { ErroDeAutenticacao } from './autenticacao';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_BUFFET_INDISPONIVEL, REGRA_3 } from './buffets';
import type { CarteiroDeSenha, EmailDeSenha } from './carteiro-de-senha';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, criarMembrosSupabase, identidadeDoEmail } from './membros';
import { assinarBuffetDaRaiz, COOKIE_DA_RAIZ, lerBuffetDaRaiz } from './raiz';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const S = '00000000-0000-4000-8000-0000000000c3';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: A, subdominio: 'buffet-a' },
  { id: B, subdominio: 'buffet-b' },
  { id: S, subdominio: 'parado', situacao: 'suspenso' as const },
];
const SEGREDO = new Uint8Array(32).fill(9);
const PRODUCAO = configuracaoDosEnderecos({ NODE_ENV: 'production' });
const HOST = 'http://menu.festasalva.com.br';
const ANA = { email: 'ana@a.com', senha: 'senha-ana1' };
const RUI = { email: 'rui@r3.com', senha: 'senha-rui1' };
const CIDA = { email: 'cida@a.com', senha: 'senha-cida1' };
const DUDA = { email: 'duda@x.com', senha: 'senha-duda1' };
const SIL = { email: 'sil@s.com', senha: 'senha-sil1' };
/** A administradora da plataforma (Administração geral, 11/11/2026): administradora do Regra 3 e da plataforma. */
const DONA = { email: 'dona@r3.com', senha: 'senha-dona1' };

async function montar() {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const cartas: EmailDeSenha[] = [];
  const carteiro: CarteiroDeSenha = { enviar: async (e) => void cartas.push(e) };
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO },
    segredoDosCookies: SEGREDO,
    carteiro,
  });
  const adm = (buffetId: string, p: { email: string; senha: string }, nome: string) =>
    garantirUsuario(falsa.servico, { email: p.email, papel: 'adm', ativo: true, nome }, { senha: p.senha, buffet: { id: buffetId, membros } });
  await adm(A, ANA, 'Ana');
  await adm(REGRA_3, RUI, 'Rui');
  await adm(A, DUDA, 'Duda');
  await adm(B, DUDA, 'Duda');
  await adm(S, SIL, 'Sil');
  administradores.incluir((await adm(REGRA_3, DONA, 'Dona')).usuario.id);
  // os produtos do A (para saber de quem são os dados que a raiz abre)
  const doA = bancos.armazenamentoDe(A);
  doA.setItem('encomendas:produtos', JSON.stringify([{ ...PRODUTOS_DA_PLANILHA[0], id: 'torta-do-a', nome: 'Torta do A' }]));
  doA.setItem('encomendas:descricoes-semeadas', 'true');
  const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
  // a Cida é cliente do A (cria a conta pela loja do A)
  const r = await novo().postar('/buffet-a/api/sessao/cliente/nova', { nome: 'Cida', sobrenome: 'Silva', ...CIDA });
  expect(r.status).toBe(200);
  return { app, falsa, membros, cartas, novo };
}

type Navegador = ReturnType<typeof navegadorComCaminhos>;
const entrar = async (n: Navegador, corpo: Record<string, unknown>, endereco = '/api/sessao/entrar') => {
  const r = await n.postar(endereco, corpo);
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown>, cookies: r.headers.getSetCookie() };
};
const sessao = async (n: Navegador, endereco = '/api/sessao') => (await (await n.buscar(endereco, { headers: { 'X-Area-Da-Tela': 'adm' } })).json()) as Record<string, unknown>;
const semCookieDeSessao = (cookies: string[]) => expect(cookies.filter((l) => l.startsWith('ens_'))).toEqual([]);

describe('entrar geral na raiz', () => {
  it('administradora de um buffet entra pela raiz e vai para /adm', async () => {
    const { novo } = await montar();
    const n = novo();
    const r = await entrar(n, { email: ' ANA@a.com ', senha: ANA.senha });
    expect(r).toMatchObject({ status: 200, corpo: { papel: 'adm', destino: '/adm/pedidos' } });
    expect(n.cookieEm('/api', COOKIE_DA_RAIZ)).toBeDefined();
    expect(n.cookieEm('/api', 'ens_adm_0')).toBeDefined();
    expect(await sessao(n)).toMatchObject({ adm: true, raiz: true });
    const produtos = await n.chamar('produtos', 'listar');
    expect(produtos.status).toBe(200);
    expect(((await produtos.json()) as { resultado: { nome: string }[] }).resultado.map((p) => p.nome)).toEqual(['Torta do A']);
  });

  it('o cookie da raiz: HttpOnly, SameSite=Strict, só em /api, Secure no https e Max-Age só com "lembrar"', async () => {
    const { novo } = await montar();
    const linhaDaRaiz = (cookies: string[]) => cookies.find((l) => l.startsWith(`${COOKIE_DA_RAIZ}=`)) ?? '';
    const lembrando = linhaDaRaiz((await entrar(novo(), { ...ANA }, `${HOST.replace('http:', 'https:')}/api/sessao/entrar`)).cookies);
    expect(lembrando).toMatch(/; HttpOnly(;|$)/);
    expect(lembrando).toMatch(/; SameSite=Strict(;|$)/);
    expect(lembrando).toMatch(/; Path=\/api(;|$)/);
    expect(lembrando).toMatch(/; Secure(;|$)/);
    expect(lembrando).toMatch(/; Max-Age=\d+/);
    const n = novo();
    const atras = await n.buscar('/api/sessao/entrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ ...ANA, lembrar: false }),
    });
    const semLembrar = linhaDaRaiz(atras.headers.getSetCookie());
    expect(semLembrar).toMatch(/; Secure(;|$)/);
    expect(semLembrar).not.toMatch(/Max-Age/i);
    expect(linhaDaRaiz((await entrar(novo(), { ...ANA })).cookies)).not.toMatch(/; Secure/);
  });

  it('o Max-Age do cookie da raiz segue o relógio do app', async () => {
    const bancos = criarBancosNaMemoria();
    const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
    const relogio = Date.now() + 5 * 24 * 60 * 60 * 1000;
    const falsa = criarAutenticacaoFalsa({ agora: () => relogio });
    const membros = criarMembrosNaMemoria();
    const app = criarApp(fonte, { autenticacao: falsa.servico, membros, agora: () => relogio, buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO }, segredoDosCookies: SEGREDO });
    await garantirUsuario(falsa.servico, { email: ANA.email, papel: 'adm', ativo: true, nome: 'Ana' }, { senha: ANA.senha, buffet: { id: A, membros } });
    const r = await app.request(`${HOST}/api/sessao/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ANA) });
    expect(r.status).toBe(200);
    const linha = r.headers.getSetCookie().find((l) => l.startsWith(`${COOKIE_DA_RAIZ}=`)) ?? '';
    expect(Number(/Max-Age=(\d+)/.exec(linha)?.[1])).toBe(12 * 60 * 60);
  });

  it('um login novo na raiz sempre grava um cookie da raiz novo, do buffet achado', async () => {
    const { novo } = await montar();
    const n = novo();
    n.definir('/api', COOKIE_DA_RAIZ, assinarBuffetDaRaiz(SEGREDO, { buffetId: B, ate: Date.now() + 3_600_000 }));
    expect((await entrar(n, { ...ANA })).status).toBe(200);
    expect(lerBuffetDaRaiz(SEGREDO, n.cookieEm('/api', COOKIE_DA_RAIZ), Date.now())?.buffetId).toBe(A);
    expect(await sessao(n)).toMatchObject({ adm: true, raiz: true });
  });

  it('administrador do Regra 3 vai para /regra3/adm', async () => {
    const { novo } = await montar();
    const n = novo();
    const r = await entrar(n, { ...RUI });
    expect(r).toMatchObject({ status: 200, corpo: { papel: 'adm', destino: '/regra3/adm/pedidos' } });
    expect(r.cookies.find((l) => l.startsWith('ens_adm_0='))).toMatch(/; Path=\/regra3\/api(;|$)/);
    expect(n.cookieEm('/regra3/api', 'ens_adm_0')).toBeDefined();
    expect(n.cookieEm('/api', COOKIE_DA_RAIZ)).toBeUndefined();
    expect(await sessao(n, '/regra3/api/sessao')).toMatchObject({ adm: true });
    expect(await sessao(n)).toMatchObject({ adm: false, raiz: true });
  });

  it('a administradora da plataforma vai para a Administração geral (/regra3/adm/geral); o voltar do ADM continua valendo', async () => {
    const { novo } = await montar();
    const n = novo();
    expect(await entrar(n, { ...DONA })).toMatchObject({ status: 200, corpo: { papel: 'adm', destino: '/regra3/adm/geral' } });
    expect(await sessao(n, '/regra3/api/sessao')).toMatchObject({ adm: true, outrosBuffets: true });
    expect((await entrar(novo(), { ...DONA, voltar: '/adm/produtos' })).corpo.destino).toBe('/regra3/adm/produtos');
    expect((await entrar(novo(), { ...DONA, voltar: '//mal.site' })).corpo.destino).toBe('/regra3/adm/geral');
  });

  it('senha errada, cliente e e-mail sem conta: a mesma mensagem', async () => {
    const { novo } = await montar();
    for (const corpo of [{ email: ANA.email, senha: 'errada-123' }, { ...CIDA }, { email: 'ninguem@x.com', senha: 'senha-qualquer' }]) {
      const n = novo();
      const r = await entrar(n, corpo);
      expect(r.status, corpo.email).toBe(400);
      expect(r.corpo, corpo.email).toEqual({ erro: MENSAGEM_ENTRADA_GERAL_INCORRETA, acesso: true });
      semCookieDeSessao(r.cookies);
    }
    expect(MENSAGEM_ENTRADA_GERAL_INCORRETA).toBe('E-mail ou senha incorretos. Se você é cliente ou da equipe de uma loja, entre pelo endereço da loja.');
  });

  it('e-mail administrador em dois buffets: recusado depois da senha certa, sem escolher', async () => {
    const { novo } = await montar();
    const certa = await entrar(novo(), { ...DUDA });
    expect(certa.status).toBe(400);
    expect(certa.corpo).toEqual({ erro: MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS, acesso: true });
    semCookieDeSessao(certa.cookies);
    const errada = await entrar(novo(), { email: DUDA.email, senha: 'errada-123' });
    expect(errada.corpo).toEqual({ erro: MENSAGEM_ENTRADA_GERAL_INCORRETA, acesso: true });
    expect(MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS).toBe('Este e-mail é administrador de mais de uma loja. Fale com a administradora da plataforma para corrigir.');
  });

  it('e-mail sem administrador: o Auth é chamado do mesmo jeito (com a isca), e o limite responde igual', async () => {
    const { novo, falsa } = await montar();
    const entrarDeVerdade = falsa.servico.entrar;
    const chamadas: string[] = [];
    falsa.servico.entrar = async (identidade, senha) => (chamadas.push(identidade), entrarDeVerdade(identidade, senha));
    for (const corpo of [{ email: 'ninguem@x.com', senha: 'senha-qualquer' }, { ...CIDA }]) {
      expect((await entrar(novo(), corpo)).corpo).toEqual({ erro: MENSAGEM_ENTRADA_GERAL_INCORRETA, acesso: true });
    }
    expect(chamadas).toEqual([IDENTIDADE_DA_ISCA, IDENTIDADE_DA_ISCA]);
    expect(IDENTIDADE_DA_ISCA).toBe('entrada-geral-isca@contas.encomendas.invalid');
    falsa.servico.entrar = async () => {
      throw new ErroDeAutenticacao('limite', 'Too many requests');
    };
    for (const email of ['ninguem@x.com', ANA.email]) {
      const r = await entrar(novo(), { email, senha: 'senha-qualquer' });
      expect(r.status, email).toBe(429);
      expect(r.corpo, email).toEqual({ erro: MENSAGEM_MUITAS_TENTATIVAS, acesso: true });
    }
  });

  it('entrar com um buffet suspenso não fecha a sessão que já estava aberta', async () => {
    const { novo } = await montar();
    const n = novo();
    expect((await entrar(n, { ...ANA })).status).toBe(200);
    expect((await entrar(n, { ...SIL })).corpo).toEqual({ erro: MENSAGEM_BUFFET_INDISPONIVEL, acesso: true });
    expect(await sessao(n)).toMatchObject({ adm: true, raiz: true });
    expect(lerBuffetDaRaiz(SEGREDO, n.cookieEm('/api', COOKIE_DA_RAIZ), Date.now())?.buffetId).toBe(A);
  });

  it('entrar no Regra 3 pela raiz encerra a sessão do outro buffet e tira o cookie da raiz', async () => {
    const { novo } = await montar();
    const n = novo();
    expect((await entrar(n, { ...ANA })).status).toBe(200);
    const raizDaAna = n.cookieEm('/api', COOKIE_DA_RAIZ)!;
    expect((await entrar(n, { ...RUI })).status).toBe(200);
    expect(n.cookieEm('/api', COOKIE_DA_RAIZ)).toBeUndefined();
    expect(await sessao(n, '/regra3/api/sessao')).toMatchObject({ adm: true });
    // mesmo com o cookie da raiz de volta, a sessão da Ana no A acabou
    n.definir('/api', COOKIE_DA_RAIZ, raizDaAna);
    expect(await sessao(n)).toMatchObject({ adm: false });
  });

  it('buffet suspenso', async () => {
    const { novo } = await montar();
    const r = await entrar(novo(), { ...SIL });
    expect(r.status).toBe(400);
    expect(r.corpo).toEqual({ erro: MENSAGEM_BUFFET_INDISPONIVEL, acesso: true });
    semCookieDeSessao(r.cookies);
  });

  it('voltar só dentro do ADM', async () => {
    const { novo } = await montar();
    expect((await entrar(novo(), { ...ANA, voltar: '/adm/produtos' })).corpo.destino).toBe('/adm/produtos');
    for (const voltar of ['//mal.site', 'https://mal.site/adm', '/fulano/adm']) {
      expect((await entrar(novo(), { ...ANA, voltar })).corpo.destino, voltar).toBe('/adm/pedidos');
    }
    expect((await entrar(novo(), { ...RUI, voltar: '/adm/produtos' })).corpo.destino).toBe('/regra3/adm/produtos');
  });
});

describe('Esqueci minha senha e Criar senha na raiz', () => {
  it('Esqueci minha senha na raiz: sempre a mesma resposta', async () => {
    const { novo, cartas } = await montar();
    const pedir = async (email: string) => {
      const r = await novo().postar('/api/sessao/esqueci', { email });
      return { status: r.status, corpo: (await r.json()) as Record<string, unknown>, cookies: r.headers.getSetCookie() };
    };
    const daAna = await pedir(ANA.email);
    expect(daAna).toMatchObject({ status: 200, corpo: { mensagem: MENSAGEM_LINK_ENVIADO } });
    semCookieDeSessao(daAna.cookies);
    expect(cartas).toHaveLength(1);
    expect(cartas[0].para).toBe(ANA.email);
    expect(cartas[0].link.startsWith(`${HOST}/criar-senha?token_hash=`)).toBe(true);
    for (const email of ['ninguem@x.com', CIDA.email, DUDA.email]) {
      expect(await pedir(email), email).toMatchObject({ status: 200, corpo: { mensagem: MENSAGEM_LINK_ENVIADO } });
    }
    expect(cartas).toHaveLength(1);
    expect(await pedir('nao-e-email')).toMatchObject({ status: 400, corpo: { erro: 'E-mail inválido.' } });
  });

  it('Criar senha pela raiz abre o ADM do buffet', async () => {
    const { novo, falsa } = await montar();
    const criar = async (n: Navegador, identidade: string) => {
      const tokenHash = (await falsa.servico.admin.gerarLinkDeSenha(identidade))!;
      return entrar(n, { tokenHash, tipo: 'recovery', senha: 'senha-nova-1' }, '/api/sessao/criar-senha');
    };
    const n = novo();
    expect((await criar(n, identidadeDoEmail(A, ANA.email))).corpo).toEqual({ papel: 'adm', destino: '/adm/pedidos' });
    expect(n.cookieEm('/api', COOKIE_DA_RAIZ)).toBeDefined();
    expect(await sessao(n)).toMatchObject({ adm: true, raiz: true });
    expect((await criar(novo(), identidadeDoEmail(REGRA_3, RUI.email))).corpo).toEqual({ papel: 'adm', destino: '/regra3/adm/pedidos' });
    // a administradora da plataforma: a Administração geral
    expect((await criar(novo(), identidadeDoEmail(REGRA_3, DONA.email))).corpo).toEqual({ papel: 'adm', destino: '/regra3/adm/geral' });
    const daCida = await criar(novo(), identidadeDoEmail(A, CIDA.email));
    expect(daCida.corpo).toEqual({ papel: null });
    semCookieDeSessao(daCida.cookies);
    // a senha nova da Cida vale na loja dela
    expect((await novo().postar('/buffet-a/api/sessao/cliente', { email: CIDA.email, senha: 'senha-nova-1' })).status).toBe(200);
  });
});

describe('administradoresPorEmail', () => {
  it('na memória: as participações de administrador do e-mail em todos os buffets', async () => {
    const { membros } = await montar();
    const duda = await membros.administradoresPorEmail(' DUDA@x.com');
    expect(duda.map((m) => m.buffetId).sort()).toEqual([A, B].sort());
    expect(duda.every((m) => m.papel === 'adm' && m.email === DUDA.email)).toBe(true);
    expect(await membros.administradoresPorEmail(CIDA.email)).toEqual([]);
  });

  it('no Supabase: pelo e-mail e pelo papel, sem filtro de buffet', async () => {
    const chamadas: unknown[][] = [];
    const linhas = [
      { buffet_id: A, usuario_id: 'u1', email: DUDA.email, papel: 'adm', conta_id: null, ativo: true },
      { buffet_id: B, usuario_id: 'u2', email: DUDA.email, papel: 'adm', conta_id: null, ativo: false },
    ];
    const cadeia: Record<string, unknown> = {
      select: (...a: unknown[]) => (chamadas.push(['select', ...a]), cadeia),
      eq: (...a: unknown[]) => (chamadas.push(['eq', ...a]), cadeia),
      then: (ok: (r: unknown) => unknown) => ok({ data: linhas, error: null }),
    };
    const cliente = { from: (t: string) => (chamadas.push(['from', t]), cadeia) } as unknown as SupabaseClient;
    const lista = await criarMembrosSupabase(cliente).administradoresPorEmail(' DUDA@x.com');
    expect(lista).toEqual([
      { buffetId: A, usuarioId: 'u1', email: DUDA.email, papel: 'adm', ativo: true },
      { buffetId: B, usuarioId: 'u2', email: DUDA.email, papel: 'adm', ativo: false },
    ]);
    expect(chamadas).toContainEqual(['from', 'membros_dos_buffets']);
    expect(chamadas).toContainEqual(['eq', 'email', 'duda@x.com']);
    expect(chamadas).toContainEqual(['eq', 'papel', 'adm']);
    expect(chamadas.some((c) => c[0] === 'eq' && c[1] === 'buffet_id')).toBe(false);
  });
});
