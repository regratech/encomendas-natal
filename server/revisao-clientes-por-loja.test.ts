/**
 * A revisão de segurança dos clientes por loja (11/11/2026):
 *  - a conta criada com o e-mail de OUTRA pessoa (ninguém confere o e-mail ao criar a conta com senha): a primeira vez
 *    que o Google, com o e-mail confirmado, entra numa conta cujo e-mail nunca foi provado, a senha vira uma sorteada e
 *    todas as sessões de antes acabam; a marca `email_provado` fica (só acontece uma vez). O link de senha usado também
 *    prova o e-mail; as contas que nascem pelo Google já nascem provadas. Vale nas lojas e no Regra 3;
 *  - Sair acaba TODAS as sessões da mesma conta neste navegador (também a de outra aba onde ela entrou de novo);
 *  - a sessão do usuário que o Google abriu acaba sempre, mesmo com uma falha no meio;
 *  - a sessão aberta pelo servidor precisa ser da conta desta loja.
 */
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAppDeTeste, criarAutenticacaoFalsa, type AutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import type { User } from '@supabase/supabase-js';
import { criarApp } from './app';
import { identidadeGoogle } from './autenticacao-supabase';
import { criarArmazenamento } from './armazenamento';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria, identidadeDoEmail } from './membros';
import { cookieDaSessao } from './sessoes';

const OUTRO = '00000000-0000-4000-8000-0000000000b2';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: OUTRO, subdominio: 'outro', nome: 'Outro buffet' },
];
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_A = 'regra3.exemplo.test';
const HOST_B = 'outro.exemplo.test';
const NINA = { nome: 'Nina', sobrenome: 'Nova', whatsapp: '(11) 98888-7777' };

function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO } });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('http') ? e : `http://${host}${e}`, o) });
  return { falsa, membros, em };
}

type Navegador = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
const clienteDe = async (n: Navegador) => (await corpo<{ cliente: { email: string } | null }>(n.buscar('/api/sessao', { headers: { [CABECALHO_DA_AREA]: 'cliente' } }))).cliente;

async function peloGoogle(n: Navegador, falsa: AutenticacaoFalsa, escolha: Parameters<AutenticacaoFalsa['escolherNoGoogle']>[1]) {
  const inicio = await corpo<{ url: string }>(n.postar('/api/sessao/google/entrar', {}));
  const volta = new URL(falsa.escolherNoGoogle(inicio.url, escolha));
  const resposta = await n.buscar(`${volta.pathname}${volta.search}`);
  expect(resposta.status).toBe(302);
  return resposta.headers.get('Location') ?? '';
}

const LUGARES: [string, string][] = [
  ['outra loja', HOST_B],
  ['Regra 3', HOST_A],
];

describe('a conta criada com o e-mail de outra pessoa', () => {
  for (const [nome, host] of LUGARES) {
    it(`${nome}: a primeira vez do Google troca a senha e acaba as sessões de antes; o atacante perde o acesso; só uma vez`, async () => {
      const { falsa, em } = montar();
      const atacante = em(host);
      expect((await atacante.criarConta({ nome: 'Vit', sobrenome: 'Ima', email: 'vitima@gmail.com', senha: 'senha-do-atacante' })).status).toBe(200);
      expect((await clienteDe(atacante))?.email).toBe('vitima@gmail.com');
      const vitima = em(host);
      expect(await peloGoogle(vitima, falsa, { email: 'vitima@gmail.com' })).toBe('/');
      expect((await clienteDe(vitima))?.email).toBe('vitima@gmail.com');
      expect(await clienteDe(atacante)).toBeNull();
      expect((await em(host).postar('/api/sessao/entrar', { email: 'vitima@gmail.com', senha: 'senha-do-atacante' })).status).toBe(400);
      const identidade = host === HOST_A ? 'vitima@gmail.com' : identidadeDoEmail(OUTRO, 'vitima@gmail.com');
      const usuario = falsa.usuarioPorEmail(identidade)!;
      expect(usuario.appMetadata.email_provado).toBe(true);
      // a vítima cria a senha dela; o próximo Google não troca de novo nem tira quem está dentro
      await falsa.servico.admin.atualizar(usuario.id, { senha: 'senha-da-vitima' });
      expect(await peloGoogle(em(host), falsa, { email: 'vitima@gmail.com' })).toBe('/');
      expect((await em(host).postar('/api/sessao/entrar', { email: 'vitima@gmail.com', senha: 'senha-da-vitima' })).status).toBe(200);
      expect((await clienteDe(vitima))?.email).toBe('vitima@gmail.com');
    });
  }

  it('o link de senha usado prova o e-mail: o Google depois não troca a senha nem acaba a sessão', async () => {
    const { falsa, em } = montar();
    expect((await em(HOST_A).criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@gmail.com', senha: 'segredo1' })).status).toBe(200);
    expect((await em(HOST_A).postar('/api/sessao/esqueci', { email: 'ana@gmail.com' })).status).toBe(200);
    const { tokenHash } = falsa.enviados.at(-1)!;
    expect((await em(HOST_A).postar('/api/sessao/criar-senha', { tokenHash, senha: 'senha-nova1' })).status).toBe(200);
    expect(falsa.usuarioPorEmail('ana@gmail.com')?.appMetadata.email_provado).toBe(true);
    const ja = em(HOST_A);
    expect((await ja.postar('/api/sessao/entrar', { email: 'ana@gmail.com', senha: 'senha-nova1' })).status).toBe(200);
    expect(await peloGoogle(em(HOST_A), falsa, { email: 'ana@gmail.com' })).toBe('/');
    expect((await clienteDe(ja))?.email).toBe('ana@gmail.com');
    expect((await em(HOST_A).postar('/api/sessao/entrar', { email: 'ana@gmail.com', senha: 'senha-nova1' })).status).toBe(200);
  });

  it('as contas que nascem pelo Google já nascem com o e-mail provado', async () => {
    const { falsa, em } = montar();
    for (const host of [HOST_A, HOST_B]) {
      const n = em(host);
      expect(await peloGoogle(n, falsa, { email: 'nina@gmail.com' })).toBe('/completar-cadastro');
      expect((await n.postar('/api/sessao/google/concluir', NINA)).status).toBe(200);
    }
    expect(falsa.usuarioPorEmail('nina@gmail.com')?.appMetadata.email_provado).toBe(true);
    expect(falsa.usuarioPorEmail(identidadeDoEmail(OUTRO, 'nina@gmail.com'))?.appMetadata.email_provado).toBe(true);
  });
});

describe('o usuário do Google nunca fica para trás', () => {
  it('uma falha ao conferir a participação não deixa a sessão do Google aberta', async () => {
    const { falsa, membros, em } = montar();
    const original = membros.doUsuario.bind(membros);
    let falhar = false;
    membros.doUsuario = async (id) => {
      if (falhar) throw new Error('banco fora');
      return original(id);
    };
    const n = em(HOST_B);
    const { url } = await corpo<{ url: string }>(n.postar('/api/sessao/google/entrar', {}));
    const volta = new URL(falsa.escolherNoGoogle(url, { email: 'nina@gmail.com' }));
    falhar = true;
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await n.buscar(`${volta.pathname}${volta.search}`);
    erro.mockRestore();
    expect(falsa.sessoesAtivasDe('nina@gmail.com')).toBe(0);
    expect([...n.cookies.keys()].filter((k) => k.startsWith('ens_'))).toEqual([]);
  });

  it('a sessão aberta pelo servidor precisa ser da conta desta loja', async () => {
    const { falsa, em } = montar();
    expect((await em(HOST_B).criarConta({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@gmail.com', senha: 'senha-da-b' })).status).toBe(200);
    const intrusa = await falsa.servico.admin.criar({ email: 'outra@ex.com', senha: 'outra123', appMetadata: {} });
    const original = falsa.servico.admin.entrarPeloServidor;
    falsa.servico.admin.entrarPeloServidor = async () => original(intrusa.id);
    const n = em(HOST_B);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await peloGoogle(n, falsa, { email: 'bia@gmail.com' })).toBe('/entrar?google=sem-conta');
    erro.mockRestore();
    expect(await clienteDe(n)).toBeNull();
    expect(falsa.sessoesAtivasDe('outra@ex.com')).toBe(0);
  });
});

describe('Sair com a mesma conta aberta duas vezes no navegador', () => {
  it('as duas sessões da conta acabam; a outra conta, em outra aba, fica', async () => {
    const falsa = criarAutenticacaoFalsa();
    const app = criarAppDeTeste(criarArmazenamento(), { falsa });
    for (const [nome, email, senha] of [
      ['Ana', 'ana@ex.com', 'segredo1'],
      ['Bia', 'bia@ex.com', 'segredo2'],
    ])
      expect((await navegador(app).criarConta({ nome, sobrenome: 'Souza', email, senha })).status).toBe(200);
    const n = navegador(app);
    const naAba = (vaga: string) => {
      const headers = { [CABECALHO_DA_ABA]: vaga, [CABECALHO_DA_AREA]: 'cliente', 'Content-Type': 'application/json' };
      return {
        entrar: async (email: string, senha: string) => (await n.buscar('/api/sessao/entrar', { method: 'POST', headers, body: JSON.stringify({ email, senha }) })).status,
        sair: async () => (await n.buscar('/api/sessao/sair', { method: 'POST', headers, body: JSON.stringify({ tipo: 'cliente' }) })).status,
        sessao: async () => ((await (await n.buscar('/api/sessao', { headers })).json()) as { cliente: { email: string } | null }).cliente?.email ?? null,
      };
    };
    expect(await naAba('aba-um').entrar('ana@ex.com', 'segredo1')).toBe(200);
    expect(await naAba('aba-dois').entrar('ana@ex.com', 'segredo1')).toBe(200);
    expect(await naAba('aba-tres').entrar('bia@ex.com', 'segredo2')).toBe(200);
    const codigoDois = n.cookies.get(cookieDaSessao('cliente', 'aba-dois'))!;
    expect(codigoDois).not.toBe(n.cookies.get(cookieDaSessao('cliente', 'aba-um')));
    expect(await naAba('aba-um').sair()).toBe(200);
    expect(n.cookies.has(cookieDaSessao('cliente', 'aba-dois'))).toBe(false);
    // a aba-dois não tem mais a Ana (a única sessão que sobrou no navegador é a da Bia)
    expect(await naAba('aba-dois').sessao()).not.toBe('ana@ex.com');
    expect(await naAba('aba-tres').sessao()).toBe('bia@ex.com');
    // o código da outra aba, copiado antes, não vale mais
    const copia = navegador(app);
    copia.cookies.set(cookieDaSessao('cliente'), codigoDois);
    expect(((await (await copia.buscar('/api/sessao')).json()) as { cliente: unknown }).cliente).toBeNull();
  });
});

describe('a identidade Google desta entrada', () => {
  it('com duas contas Google ligadas, vale a da entrada mais recente', () => {
    const identidade = (email: string, quando: string, verificado: boolean) => ({ provider: 'google', last_sign_in_at: quando, identity_data: { email, email_verified: verificado, full_name: email } });
    const usuario = {
      id: 'u',
      identities: [identidade('velha@gmail.com', '2026-01-01T00:00:00Z', true), { provider: 'email', identity_data: {} }, identidade('nova@gmail.com', '2026-11-11T00:00:00Z', false)],
    } as unknown as User;
    expect(identidadeGoogle(usuario)).toEqual({ email: 'nova@gmail.com', verificado: false, nome: 'nova@gmail.com' });
  });
});
