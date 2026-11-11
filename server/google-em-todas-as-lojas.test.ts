/**
 * Entrar com Google em TODAS as lojas (11/11/2026, pedido da dona). O mesmo e-mail em duas lojas são duas contas sem
 * ligação nenhuma: fora do Regra 3 o Google só prova o e-mail, e a conta é a DESTA loja (criada no primeiro Google
 * aqui, com o nome e o telefone confirmados). A conta de outra loja nunca abre; a do Regra 3 do mesmo e-mail fica como
 * era (sem a ligação automática do Supabase). O cliente desta loja com senha e o mesmo e-mail confirmado pelo Google
 * entra na conta dele, só aqui; a equipe e o administrador, nunca; e-mail não confirmado, nunca.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAcessoNoBuffet, criarAutenticacaoFalsa, type AutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria, DOMINIO_DAS_IDENTIDADES, identidadeDoEmail } from './membros';

const OUTRO = '00000000-0000-4000-8000-0000000000b2';
const TERCEIRO = '00000000-0000-4000-8000-0000000000d4';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: OUTRO, subdominio: 'outro', nome: 'Outro buffet' },
  { id: TERCEIRO, subdominio: 'terceiro', nome: 'Terceiro buffet' },
];
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_A = 'regra3.exemplo.test';
const HOST_B = 'outro.exemplo.test';
const HOST_C = 'terceiro.exemplo.test';
const NINA = { nome: 'Nina', sobrenome: 'Nova', whatsapp: '(11) 98888-7777' };

function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO } });
  const respostas: string[] = [];
  const noHost = (host: string) => ({
    request: async (e: string, o?: RequestInit) => {
      const r = await app.request(e.startsWith('http') ? e : `http://${host}${e}`, o);
      respostas.push(`${[...r.clone().headers].map(([k, v]) => `${k}: ${v}`).join('\n')}\n${await r.clone().text()}`);
      return r;
    },
  });
  /** Um navegador num endereço (os cookies de um host não vão para outro, como no navegador de verdade). */
  const em = (host: string) => navegador(noHost(host));
  return { falsa, membros, em, respostas };
}

type Navegador = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
const clienteDe = async (n: Navegador) => (await corpo<{ cliente: { email: string; nome: string; dados?: { whatsapp: string } } | null }>(n.buscar('/api/sessao', { headers: { [CABECALHO_DA_AREA]: 'cliente' } }))).cliente;

/** Entra pelo Google como um navegador faria: o servidor dá o endereço, a pessoa escolhe a conta e volta (o `Location`). */
async function peloGoogle(n: Navegador, falsa: AutenticacaoFalsa, escolha: Parameters<AutenticacaoFalsa['escolherNoGoogle']>[1], voltar?: string) {
  const inicio = await corpo<{ url: string }>(n.postar('/api/sessao/google/entrar', voltar ? { voltar } : {}));
  const volta = new URL(falsa.escolherNoGoogle(inicio.url, escolha));
  const resposta = await n.buscar(`${volta.pathname}${volta.search}`);
  expect(resposta.status).toBe(302);
  return resposta.headers.get('Location') ?? '';
}

describe('entrar com Google numa loja que não é o Regra 3', () => {
  it('o botão aparece (disponível) em todas as lojas', async () => {
    const { em } = montar();
    for (const host of [HOST_A, HOST_B, HOST_C]) expect(await corpo(em(host).buscar('/api/sessao/google'))).toEqual({ disponivel: true });
  });

  it('primeira vez: confirma o nome e o telefone e a conta nasce NESTA loja (e-mail interno, participação daqui); da próxima vez entra direto', async () => {
    const { falsa, membros, em, respostas } = montar();
    const b = em(HOST_B);
    expect(await peloGoogle(b, falsa, { email: 'Nina@Gmail.com', nome: 'Nina Nova' }, '/finalizar')).toBe('/completar-cadastro');
    // o usuário que o Google abriu só provou o e-mail: sumiu, e nenhuma sessão abriu
    expect(falsa.usuarioPorEmail('nina@gmail.com')).toBeUndefined();
    expect([...b.cookies.keys()].filter((k) => k.startsWith('ens_'))).toEqual([]);
    expect(await corpo(b.buscar('/api/sessao/google/pendente'))).toEqual({ email: 'nina@gmail.com', nome: 'Nina Nova' });
    const feito = await corpo<{ papel: string; destino: string; cliente: { email: string; resumoDaSenha: string } }>(b.postar('/api/sessao/google/concluir', NINA));
    expect(feito).toMatchObject({ papel: 'cliente', destino: '/finalizar', cliente: { email: 'nina@gmail.com', resumoDaSenha: '' } });
    expect((await clienteDe(b))?.dados?.whatsapp).toBe('(11) 98888-7777');
    const daLoja = await membros.porEmail(OUTRO, 'nina@gmail.com');
    expect(daLoja).toMatchObject({ buffetId: OUTRO, papel: 'cliente', ativo: true });
    expect(falsa.usuarioPorEmail(identidadeDoEmail(OUTRO, 'nina@gmail.com'))?.id).toBe(daLoja!.usuarioId);
    // nada no Regra 3 nem na terceira loja
    expect(await membros.porEmail(REGRA_3, 'nina@gmail.com')).toBeUndefined();
    expect(await membros.porEmail(TERCEIRO, 'nina@gmail.com')).toBeUndefined();

    // outro aparelho: entra direto na conta desta loja
    const outro = em(HOST_B);
    expect(await peloGoogle(outro, falsa, { email: 'nina@gmail.com' })).toBe('/');
    expect((await clienteDe(outro))?.email).toBe('nina@gmail.com');
    // o e-mail interno nunca sai numa resposta
    expect(respostas.join('\n')).not.toContain(DOMINIO_DAS_IDENTIDADES);
  });

  it('a mesma pessoa com conta no Regra 3 (senha): a conta desta loja é outra; a do Regra 3 fica igual e não entra aqui nem lá', async () => {
    const { falsa, membros, em } = montar();
    const a = em(HOST_A);
    expect((await a.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@gmail.com', senha: 'senha-do-regra3' })).status).toBe(200);
    const doRegra3 = falsa.usuarioPorEmail('ana@gmail.com')!;

    const b = em(HOST_B);
    expect(await peloGoogle(b, falsa, { email: 'ana@gmail.com', nome: 'Ana S' })).toBe('/completar-cadastro');
    // a ligação automática do Supabase (o mesmo e-mail) foi desfeita: a conta do Regra 3 está como era
    const depois = falsa.usuarioPorEmail('ana@gmail.com')!;
    expect(depois.id).toBe(doRegra3.id);
    expect(depois.provedores).toEqual(['email']);
    expect(depois.appMetadata.google_conectado).toBeUndefined();
    expect((await b.postar('/api/sessao/google/concluir', { ...NINA, nome: 'Ana' })).status).toBe(200);
    expect((await membros.porEmail(OUTRO, 'ana@gmail.com'))?.usuarioId).not.toBe(doRegra3.id);
    // cada conta com a sua sessão: a loja B não abre o Regra 3 e o Regra 3 continua com a senha de lá
    expect((await clienteDe(b))?.nome).toBe('Ana');
    expect((await clienteDe(em(HOST_A)))).toBeNull();
    expect((await em(HOST_A).postar('/api/sessao/entrar', { email: 'ana@gmail.com', senha: 'senha-do-regra3' })).status).toBe(200);
    // e a senha do Regra 3 não entra na loja B (a conta de lá não tem senha)
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: 'ana@gmail.com', senha: 'senha-do-regra3' })).status).toBe(400);
  });

  it('o cliente desta loja com senha e o mesmo e-mail confirmado pelo Google: entra na conta dele, só aqui', async () => {
    const { falsa, em } = montar();
    const b = em(HOST_B);
    expect((await b.criarConta({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@gmail.com', senha: 'senha-da-b' })).status).toBe(200);
    const outro = em(HOST_B);
    expect(await peloGoogle(outro, falsa, { email: 'bia@gmail.com' }, '/meus-pedidos')).toBe('/meus-pedidos');
    expect((await clienteDe(outro))?.email).toBe('bia@gmail.com');
    expect(falsa.entradasPeloServidor).toEqual([identidadeDoEmail(OUTRO, 'bia@gmail.com')]);
    // nada nasceu para o e-mail de verdade (o usuário do Google sumiu)
    expect(falsa.usuarioPorEmail('bia@gmail.com')).toBeUndefined();
    // o e-mail nunca tinha sido provado: a senha de antes não vale mais (revisão de segurança, ver revisao-clientes-por-loja)
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: 'bia@gmail.com', senha: 'senha-da-b' })).status).toBe(400);
    // na terceira loja, o mesmo Google leva a criar outra conta (nunca abre a desta)
    expect(await peloGoogle(em(HOST_C), falsa, { email: 'bia@gmail.com' })).toBe('/completar-cadastro');
  });

  it('e-mail que o Google não confirmou: recusado, sem sessão e sem conta nova', async () => {
    const { falsa, membros, em } = montar();
    const b = em(HOST_B);
    expect((await b.criarConta({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@ex.com', senha: 'senha-da-b' })).status).toBe(200);
    for (const email of ['bia@ex.com', 'nova@ex.com']) {
      const n = em(HOST_B);
      expect(await peloGoogle(n, falsa, { email, verificado: false })).toBe('/entrar?google=nao-verificado');
      expect([...n.cookies.keys()].filter((k) => k.startsWith('ens_'))).toEqual([]);
    }
    expect(falsa.entradasPeloServidor).toEqual([]);
    expect(await membros.porEmail(OUTRO, 'nova@ex.com')).toBeUndefined();
    expect(falsa.usuarioPorEmail('nova@ex.com')).toBeUndefined();
  });

  it('o e-mail do administrador ou da equipe desta loja: recusado (entra com a senha)', async () => {
    const { falsa, membros, em } = montar();
    await criarAcessoNoBuffet(falsa, membros, OUTRO, { email: 'dono@gmail.com', senha: 'senha-do-dono' });
    await criarAcessoNoBuffet(falsa, membros, OUTRO, { email: 'cozinha@gmail.com', senha: 'senha-da-cozinha', papel: 'cozinha', contaId: 'c1' });
    for (const email of ['dono@gmail.com', 'cozinha@gmail.com']) {
      const n = em(HOST_B);
      expect(await peloGoogle(n, falsa, { email })).toBe('/entrar?google=nao-conectado');
      expect([...n.cookies.keys()].filter((k) => k.startsWith('ens_'))).toEqual([]);
    }
    expect(falsa.entradasPeloServidor).toEqual([]);
  });

  it('a conta desativada desta loja não entra', async () => {
    const { falsa, membros, em } = montar();
    const b = em(HOST_B);
    expect((await b.criarConta({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@gmail.com', senha: 'senha-da-b' })).status).toBe(200);
    const m = (await membros.porEmail(OUTRO, 'bia@gmail.com'))!;
    await membros.gravar({ ...m, ativo: false });
    expect(await peloGoogle(em(HOST_B), falsa, { email: 'bia@gmail.com' })).toBe('/entrar?google=desativada');
  });

  it('o fluxo e a confirmação são de uma loja só: levados a outra, não valem', async () => {
    const { falsa, em, membros } = montar();
    // começou na loja B e voltou na C
    const b = em(HOST_B);
    const { url } = await corpo<{ url: string }>(b.postar('/api/sessao/google/entrar', {}));
    const volta = new URL(falsa.escolherNoGoogle(url, { email: 'nina@gmail.com' }));
    const c = em(HOST_C);
    for (const [k, v] of b.cookies) c.cookies.set(k, v);
    const r = await c.buscar(`${volta.pathname}${volta.search}`);
    expect(r.headers.get('Location')).toBe('/entrar?google=expirou');
    // a confirmação pendente da loja B levada à C (e ao Regra 3)
    const b2 = em(HOST_B);
    expect(await peloGoogle(b2, falsa, { email: 'nina@gmail.com' })).toBe('/completar-cadastro');
    for (const host of [HOST_C, HOST_A]) {
      const outra = em(host);
      for (const [k, v] of b2.cookies) outra.cookies.set(k, v);
      expect((await outra.buscar('/api/sessao/google/pendente')).status, host).toBe(404);
      expect((await outra.postar('/api/sessao/google/concluir', NINA)).status, host).toBe(400);
    }
    expect(membros.todos().filter((m) => m.email === 'nina@gmail.com')).toEqual([]);
  });

  it('desistir na confirmação: nada fica', async () => {
    const { falsa, em, membros } = montar();
    const b = em(HOST_B);
    expect(await peloGoogle(b, falsa, { email: 'nina@gmail.com' })).toBe('/completar-cadastro');
    expect(await corpo(b.postar('/api/sessao/google/cancelar', {}))).toEqual({ cancelado: true });
    expect((await b.buscar('/api/sessao/google/pendente')).status).toBe(404);
    expect(membros.todos()).toEqual([]);
    expect(falsa.usuarioPorEmail('nina@gmail.com')).toBeUndefined();
  });
});

describe('entrar com Google no Regra 3 (a regra da conta que já existe, 11/11/2026)', () => {
  it('a cliente com senha e o mesmo e-mail confirmado pelo Google entra na conta dela; a ligação fica', async () => {
    const { falsa, em } = montar();
    expect((await em(HOST_A).criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@gmail.com', senha: 'segredo1' })).status).toBe(200);
    const n = em(HOST_A);
    expect(await peloGoogle(n, falsa, { email: 'ana@gmail.com' }, '/finalizar')).toBe('/finalizar');
    expect((await clienteDe(n))?.email).toBe('ana@gmail.com');
    expect(falsa.usuarioPorEmail('ana@gmail.com')?.appMetadata.google_conectado).toBe(true);
    // na loja B, o mesmo Google não abre a conta do Regra 3 (e a ligação de lá, feita de propósito, fica)
    expect(await peloGoogle(em(HOST_B), falsa, { email: 'ana@gmail.com' })).toBe('/completar-cadastro');
    expect(falsa.usuarioPorEmail('ana@gmail.com')?.provedores).toContain('google');
  });

  it('o administrador e a equipe do Regra 3 continuam nunca entrando pelo Google', async () => {
    const { falsa, em } = montar();
    expect(await peloGoogle(em(HOST_A), falsa, { email: ACESSO_ADM.email })).toBe('/entrar?google=nao-conectado');
    expect(falsa.usuarioPorEmail(ACESSO_ADM.email)?.provedores).toEqual(['email']);
    // e o Google do administrador do Regra 3 numa loja B: só prova o e-mail (vai criar uma conta de cliente lá)
    expect(await peloGoogle(em(HOST_B), falsa, { email: ACESSO_ADM.email })).toBe('/completar-cadastro');
    expect(falsa.usuarioPorEmail(ACESSO_ADM.email)?.provedores).toEqual(['email']);
    expect(falsa.usuarioPorEmail(ACESSO_ADM.email)?.appMetadata.papel).toBe('adm');
  });
});
