/**
 * As sessões por aba (16/10/2026, pedido da dona): no MESMO navegador, uma conta por aba — 5 entregadores, 5 da
 * cozinha, o administrador e a cliente — e nenhuma tira a outra. Aqui um navegador de teste só (o mesmo pote de
 * cookies) e cada "aba" manda a própria vaga (`X-Sessao-Da-Aba`) e a área da tela (`X-Area-Da-Tela`), como as telas.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { codificarCookieAntigo, COOKIE_ANTIGO_DA_EQUIPE, cookieDaSessao } from './sessoes';

type Navegador = ReturnType<typeof navegador>;
type Area = 'adm' | 'entregador' | 'cozinha' | 'cliente';

async function montar() {
  let agora = Date.parse('2026-10-16T10:00:00.000Z');
  const relogio = { avancar: (ms: number) => (agora += ms) };
  const falsa = criarAutenticacaoFalsa({ agora: () => agora });
  const app = criarAppDeTeste(criarArmazenamento(), { agora: () => agora, falsa });
  const dona = navegador(app);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', dona.buscar);
  for (let i = 1; i <= 5; i++) {
    await repos.usuarios.salvar({ nome: `Cozinha ${i}`, contato: '(11) 92222-3333', login: `cozinha${i}@equipe.com`, perfil: 'cozinha', senha: `cozinha${i}` });
    await repos.entregadores.salvar({ nome: `Entregador ${i}`, telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: `entregador${i}@equipe.com`, senha: `entrega${i}` });
  }
  await navegador(app).criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  return { app, falsa, relogio };
}

/** Uma aba do navegador `n`: a vaga e a área da tela vão em todo pedido. */
function aba(n: Navegador, vaga: string, area: Area) {
  const cabecalhos = { [CABECALHO_DA_ABA]: vaga, [CABECALHO_DA_AREA]: area };
  const postar = (endereco: string, corpo: unknown) =>
    n.buscar(endereco, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) });
  return {
    entrar: async (email: string, senha: string) => (await postar('/api/sessao/entrar', { email, senha })).status,
    sessao: async () =>
      (await (await n.buscar('/api/sessao', { headers: cabecalhos })).json()) as {
        adm: boolean;
        equipe: { nome: string; perfil: string } | null;
        cliente: { email: string } | null;
        contas?: { aba: string; nome: string; email: string }[];
      },
    chamar: async (grupo: string, metodo: string, ...args: unknown[]) => (await postar('/api/repositorio', { grupo, metodo, args })).status,
    sair: async (tipo: Area) => (await postar('/api/sessao/sair', { tipo })).status,
    usar: async (de: string) => (await postar('/api/sessao/usar', { de })).json() as Promise<{ usados: string[] }>,
  };
}

/** O que cada área consegue fazer (200) com a própria sessão. */
const DA_AREA: Record<Area, [string, string, ...unknown[]]> = {
  adm: ['pedidos', 'listar'],
  entregador: ['entregador', 'painel'],
  cozinha: ['tarefas', 'comandas'],
  cliente: ['pedidos', 'daConta', 'x'],
};

/** O navegador da dona com 12 abas: 5 entregadores, 5 da cozinha, o administrador e a cliente. */
async function dozeAbas(app: Parameters<typeof navegador>[0]) {
  const n = navegador(app);
  const abas: { vaga: string; area: Area; nome?: string; a: ReturnType<typeof aba> }[] = [];
  for (let i = 1; i <= 5; i++) {
    const e = aba(n, `aba-e${i}`, 'entregador');
    expect(await e.entrar(`entregador${i}@equipe.com`, `entrega${i}`)).toBe(200);
    abas.push({ vaga: `aba-e${i}`, area: 'entregador', nome: `Entregador ${i}`, a: e });
    const c = aba(n, `aba-c${i}`, 'cozinha');
    expect(await c.entrar(`cozinha${i}@equipe.com`, `cozinha${i}`)).toBe(200);
    abas.push({ vaga: `aba-c${i}`, area: 'cozinha', nome: `Cozinha ${i}`, a: c });
  }
  const adm = aba(n, 'aba-adm', 'adm');
  expect(await adm.entrar(ACESSO_ADM.email, ACESSO_ADM.senha)).toBe(200);
  abas.push({ vaga: 'aba-adm', area: 'adm', a: adm });
  const cli = aba(n, 'aba-cli', 'cliente');
  expect(await cli.entrar('ana@ex.com', 'segredo1')).toBe(200);
  abas.push({ vaga: 'aba-cli', area: 'cliente', a: cli });
  return { n, abas };
}

/** Todas as abas continuam com a própria conta (menos as de `fora`). */
async function conferirTodas(abas: Awaited<ReturnType<typeof dozeAbas>>['abas'], fora: string[] = []) {
  for (const { vaga, area, nome, a } of abas) {
    const esperado = fora.includes(vaga) ? 401 : 200;
    expect([vaga, await a.chamar(...DA_AREA[area])]).toEqual([vaga, esperado]);
    if (nome && !fora.includes(vaga)) expect((await a.sessao()).equipe?.nome, vaga).toBe(nome);
  }
}

describe('sessões por aba no mesmo navegador', () => {
  it('5 entregadores, 5 da cozinha, o administrador e a cliente ficam todos dentro; o cookie continua pequeno', async () => {
    const { app } = await montar();
    const { n, abas } = await dozeAbas(app);
    await conferirTodas(abas);
    expect(n.cookies.size).toBe(12);
    const cabecalho = [...n.cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
    expect(cabecalho.length).toBeLessThan(2048);
    // a aba do entregador não abre a cozinha nem o ADM (e vice-versa), mesmo com essas sessões no navegador
    const e1 = abas[0].a;
    expect(await aba(n, 'aba-e1', 'cozinha').chamar('tarefas', 'comandas')).toBe(401);
    expect(await aba(n, 'aba-c1', 'entregador').chamar('entregador', 'painel')).toBe(401);
    expect(await e1.chamar('tarefas', 'comandas')).toBe(403);
    expect(await e1.chamar('pedidos', 'listar')).toBe(403);
  });

  it('sair numa aba só tira aquela aba', async () => {
    const { app } = await montar();
    const { abas } = await dozeAbas(app);
    const c3 = abas.find((x) => x.vaga === 'aba-c3')!;
    const e5 = abas.find((x) => x.vaga === 'aba-e5')!;
    expect(await c3.a.sair('cozinha')).toBe(200);
    expect(await e5.a.sair('entregador')).toBe(200);
    await conferirTodas(abas, ['aba-c3', 'aba-e5']);
    // entrar com outra conta numa aba troca só a dela
    expect(await c3.a.entrar('cozinha1@equipe.com', 'cozinha1')).toBe(200);
    expect((await c3.a.sessao()).equipe?.nome).toBe('Cozinha 1');
    await conferirTodas(abas.filter((x) => x.vaga !== 'aba-c3'), ['aba-e5']);
  });

  it('a renovação do token de uma aba não mexe nas outras; dois pedidos juntos da mesma aba renovam uma vez só', async () => {
    const { app, relogio } = await montar();
    const { n, abas } = await dozeAbas(app);
    const antes = new Map(n.cookies);
    relogio.avancar(61 * 60 * 1000); // os tokens de acesso venceram (1 hora)
    const e2 = abas.find((x) => x.vaga === 'aba-e2')!.a;
    expect(await Promise.all([e2.chamar('entregador', 'painel'), e2.chamar('entregador', 'painel'), e2.sessao().then(() => 200)])).toEqual([200, 200, 200]);
    expect(new Map(n.cookies)).toEqual(antes);
    await conferirTodas(abas);
    relogio.avancar(61 * 60 * 1000);
    await conferirTodas(abas);
    // 12 horas depois do login, as sessões da equipe e do administrador acabam; a da cliente (90 dias sem voltar) continua
    relogio.avancar(12 * 60 * 60 * 1000);
    expect(await e2.chamar('entregador', 'painel')).toBe(401);
    expect(await abas.find((x) => x.vaga === 'aba-cli')!.a.chamar('pedidos', 'daConta', 'x')).toBe(200);
  });

  it('a aba nova usa a única sessão da área; com várias, a tela recebe a lista para escolher (só nome e e-mail) e usa a escolhida', async () => {
    const { app } = await montar();
    const { n, abas } = await dozeAbas(app);
    // uma sessão só do administrador: a aba nova continua dentro (como sempre)
    const outraDoAdm = aba(n, 'aba-nova-adm', 'adm');
    expect((await outraDoAdm.sessao()).adm).toBe(true);
    expect(n.cookies.get(cookieDaSessao('adm', 'aba-nova-adm'))).toBe(n.cookies.get(cookieDaSessao('adm', 'aba-adm')));
    // cinco entregadores: a aba nova não entra sozinha em nenhum
    const nova = aba(n, 'aba-nova', 'entregador');
    const lida = await nova.sessao();
    expect(lida.equipe).toBeNull();
    expect(lida.contas?.map((c) => c.nome).sort()).toEqual(['Entregador 1', 'Entregador 2', 'Entregador 3', 'Entregador 4', 'Entregador 5']);
    expect(lida.contas?.[0]).toEqual({ aba: expect.any(String), nome: expect.any(String), email: expect.stringMatching(/@equipe\.com$/) });
    expect(JSON.stringify(lida)).not.toMatch(/acesso-|renovacao-/);
    expect(await nova.chamar('entregador', 'painel')).toBe(401);
    // escolhe o Entregador 3
    const de = lida.contas!.find((c) => c.nome === 'Entregador 3')!.aba;
    expect((await nova.usar(de)).usados).toEqual(['entregador']);
    expect((await nova.sessao()).equipe?.nome).toBe('Entregador 3');
    expect(await nova.chamar('entregador', 'painel')).toBe(200);
    // sair na aba nova não tira a aba de onde a sessão veio (a mesma sessão, usada nas duas)
    expect(await nova.sair('entregador')).toBe(200);
    expect(await nova.chamar('entregador', 'painel')).toBe(401);
    await conferirTodas(abas);
    // a lista da cozinha, de uma aba de entregador, também não traz nenhuma conta de entregador
    const listaDaCozinha = (await (await n.buscar('/api/sessao/contas', { headers: { [CABECALHO_DA_ABA]: 'aba-e1', [CABECALHO_DA_AREA]: 'cozinha' } })).json()) as { contas: { nome: string }[] };
    expect(listaDaCozinha.contas.map((c) => c.nome).sort()).toEqual(['Cozinha 1', 'Cozinha 2', 'Cozinha 3', 'Cozinha 4', 'Cozinha 5']);
  });

  it('a aba duplicada ganha vaga nova com as mesmas sessões (todas) e entrar nela com outra conta não mexe na original', async () => {
    const { app } = await montar();
    const { n, abas } = await dozeAbas(app);
    const dup = aba(n, 'aba-dup', 'cozinha');
    const r = await n.buscar('/api/sessao/usar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [CABECALHO_DA_ABA]: 'aba-dup', [CABECALHO_DA_AREA]: 'cozinha' },
      body: JSON.stringify({ de: 'aba-c2', todas: true }),
    });
    expect(((await r.json()) as { usados: string[] }).usados).toEqual(['cozinha']);
    expect((await dup.sessao()).equipe?.nome).toBe('Cozinha 2');
    expect(await dup.entrar('cozinha4@equipe.com', 'cozinha4')).toBe(200);
    expect((await dup.sessao()).equipe?.nome).toBe('Cozinha 4');
    await conferirTodas(abas);
  });
});

describe('o cookie antigo da equipe (de antes da troca)', () => {
  it('continua valendo para o papel dele, vira a sessão da aba e sai; nunca abre a outra área', async () => {
    const { app, falsa } = await montar();
    const tokens = await falsa.servico.entrar('cozinha2@equipe.com', 'cozinha2');
    const n = navegador(app);
    n.cookies.set(COOKIE_ANTIGO_DA_EQUIPE, codificarCookieAntigo(tokens));
    // da tela do entregador: o cookie é da cozinha, não serve (e passa a ser a sessão da cozinha desta aba)
    expect(await aba(n, 'aba-1', 'entregador').chamar('entregador', 'painel')).toBe(401);
    expect(n.cookies.has(COOKIE_ANTIGO_DA_EQUIPE)).toBe(false);
    const cozinha = aba(n, 'aba-1', 'cozinha');
    expect(await cozinha.chamar('tarefas', 'comandas')).toBe(200);
    expect((await cozinha.sessao()).equipe?.nome).toBe('Cozinha 2');
    // a dona entra como Entregador 1 em outra aba: a cozinha continua
    const entregador = aba(n, 'aba-2', 'entregador');
    expect(await entregador.entrar('entregador1@equipe.com', 'entrega1')).toBe(200);
    expect(await cozinha.chamar('tarefas', 'comandas')).toBe(200);
    expect(await entregador.chamar('entregador', 'painel')).toBe(200);
  });

  it('as telas de antes (sem a vaga da aba) continuam: o cookie antigo vale na tela do papel dele', async () => {
    const { app, falsa } = await montar();
    const tokens = await falsa.servico.entrar('entregador1@equipe.com', 'entrega1');
    const n = navegador(app);
    n.cookies.set(COOKIE_ANTIGO_DA_EQUIPE, codificarCookieAntigo(tokens, false));
    const antiga = (area: string) => n.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: area }, body: JSON.stringify({ grupo: 'entregador', metodo: 'painel', args: [] }) });
    const r = await antiga('equipe');
    expect(r.status).toBe(200);
    // "Lembrar de Mim" desmarcado continua: o cookie novo também é do navegador (sem Max-Age)
    expect(r.headers.getSetCookie().find((l) => l.startsWith(`${cookieDaSessao('entregador')}=`))).not.toMatch(/Max-Age/i);
    expect(n.cookies.has(COOKIE_ANTIGO_DA_EQUIPE)).toBe(false);
    expect((await antiga('entregador')).status).toBe(200);
    // sair (da tela antiga, `equipe`) acaba a sessão
    await n.sair('equipe');
    expect((await antiga('entregador')).status).toBe(401);
    const copia = navegador(app);
    copia.cookies.set(COOKIE_ANTIGO_DA_EQUIPE, codificarCookieAntigo(tokens));
    expect((await copia.chamar('entregador', 'painel')).status).toBe(401); // a sessão acabou
  });

  it('sair da área do papel dele também acaba o cookie antigo', async () => {
    const { app, falsa } = await montar();
    const tokens = await falsa.servico.entrar('cozinha1@equipe.com', 'cozinha1');
    const n = navegador(app);
    n.cookies.set(COOKIE_ANTIGO_DA_EQUIPE, codificarCookieAntigo(tokens));
    expect(await aba(n, 'aba-1', 'cozinha').sair('cozinha')).toBe(200);
    expect(n.cookies.size).toBe(0);
    expect(await aba(n, 'aba-1', 'cozinha').chamar('tarefas', 'comandas')).toBe(401);
  });
});
