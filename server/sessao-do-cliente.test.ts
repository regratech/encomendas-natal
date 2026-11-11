/**
 * A sessão do cliente que fica (11/11/2026, pedido da dona): quem criou a conta ou entrou numa loja não precisa entrar
 * de novo cada vez que volta. A sessão do cliente vale enquanto ele volta pelo menos uma vez a cada 90 dias (a janela
 * anda a cada uso, no máximo uma vez por dia) e acaba de vez 1 ano depois de entrar. "Lembrar de mim" continua marcado
 * de fábrica. Sair da loja tira a sessão de TODAS as abas deste navegador (inclusive dos cookies de abas já fechadas),
 * para ninguém continuar dentro sem querer. As sessões da equipe e do administrador não mudam (12 horas, por aba).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { REGRA_3 } from './buffets';
import { cookieDaSessao, criarCofreNaMemoria, criarCofresNaMemoria, criarCofreSupabase, DURACAO_DA_SESSAO, JANELA_SEM_USO } from './sessoes';

const DIA = 24 * 60 * 60 * 1000;
type Navegador = ReturnType<typeof navegador>;

async function montar() {
  let agora = Date.parse('2026-11-11T10:00:00.000Z');
  const relogio = { avancar: (ms: number) => (agora += ms) };
  const falsa = criarAutenticacaoFalsa({ agora: () => agora });
  const app = criarAppDeTeste(criarArmazenamento(), { agora: () => agora, falsa });
  const ana = navegador(app);
  expect((await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).status).toBe(200);
  return { app, relogio, ana };
}

/** Uma aba do navegador `n` na loja (a vaga e a área da tela vão em todo pedido, como nas telas). */
const naAba = (n: Navegador, vaga: string) => {
  const headers = { [CABECALHO_DA_ABA]: vaga, [CABECALHO_DA_AREA]: 'cliente', 'Content-Type': 'application/json' };
  return {
    sessao: async () => ((await (await n.buscar('/api/sessao', { headers })).json()) as { cliente: { email: string } | null; contas?: unknown[] }).cliente?.email ?? null,
    buscar: () => n.buscar('/api/sessao', { headers }),
    entrar: async (email: string, senha: string) => (await n.buscar('/api/sessao/entrar', { method: 'POST', headers, body: JSON.stringify({ email, senha }) })).status,
    sair: async () => (await n.buscar('/api/sessao/sair', { method: 'POST', headers, body: JSON.stringify({ tipo: 'cliente' }) })).status,
  };
};
const maxAge = (r: Response, nome: string) => Number(/Max-Age=(\d+)/i.exec(r.headers.getSetCookie().find((l) => l.startsWith(`${nome}=`)) ?? '')?.[1] ?? NaN);

describe('a sessão do cliente', () => {
  it('90 dias sem voltar e 1 ano no máximo; a equipe e o administrador continuam com 12 horas', () => {
    expect(JANELA_SEM_USO.cliente).toBe(90 * DIA);
    expect(DURACAO_DA_SESSAO.cliente).toBe(365 * DIA);
    expect(JANELA_SEM_USO.adm).toBeUndefined();
    expect(DURACAO_DA_SESSAO.adm).toBe(12 * 60 * 60 * 1000);
  });

  it('criar a conta já deixa o cookie de 90 dias; voltando antes disso, continua dentro e a janela anda', async () => {
    const { app, relogio } = await montar();
    const nova = await navegador(app).postar('/api/sessao/cliente/nova', { nome: 'Bia', sobrenome: 'Lima', email: 'bia@ex.com', senha: 'segredo1' });
    expect(maxAge(nova, cookieDaSessao('cliente'))).toBe(90 * 24 * 60 * 60);

    const bia = navegador(app);
    expect((await bia.postar('/api/sessao/entrar', { email: 'bia@ex.com', senha: 'segredo1' })).status).toBe(200);
    const loja = naAba(bia, '0');
    // de 80 em 80 dias, por 400 dias... até 1 ano desde que entrou
    for (let dias = 80; dias < 365; dias += 80) {
      relogio.avancar(80 * DIA);
      const r = await loja.buscar();
      expect(((await r.json()) as { cliente: { email: string } | null }).cliente?.email, `dia ${dias}`).toBe('bia@ex.com');
      // o cookie foi renovado com a janela nova (90 dias a partir de agora, ou o que falta para 1 ano)
      expect(maxAge(r, cookieDaSessao('cliente')), `dia ${dias}`).toBe(Math.min(90, 365 - dias) * 24 * 60 * 60);
    }
    relogio.avancar(80 * DIA); // 400 dias desde que entrou
    expect(await loja.sessao()).toBeNull();
  });

  it('a janela anda no máximo uma vez por dia (não grava a cada pedido)', async () => {
    const { relogio, ana } = await montar();
    relogio.avancar(60 * 60 * 1000);
    const r = await naAba(ana, '0').buscar();
    expect(r.headers.getSetCookie().filter((l) => l.startsWith('ens_cliente_'))).toEqual([]);
  });

  it('mais de 90 dias sem voltar: entra de novo', async () => {
    const { relogio, ana } = await montar();
    relogio.avancar(91 * DIA);
    expect(await naAba(ana, '0').sessao()).toBeNull();
  });

  it('aba nova (outro dia, outra aba) já abre com a conta, mesmo com a mesma conta aberta em duas abas', async () => {
    const { relogio, ana } = await montar();
    // a mesma cliente entra de novo em outra aba (fica com duas sessões da mesma conta neste navegador)
    expect(await naAba(ana, 'aba-dois').entrar('ana@ex.com', 'segredo1')).toBe(200);
    expect(ana.cookies.get(cookieDaSessao('cliente', 'aba-dois'))).not.toBe(ana.cookies.get(cookieDaSessao('cliente')));
    relogio.avancar(3 * DIA);
    expect(await naAba(ana, 'aba-nova').sessao()).toBe('ana@ex.com');
  });

  it('sair tira a conta de todas as abas deste navegador (as abas fechadas não deixam a conta para trás)', async () => {
    const { app, ana } = await montar();
    // outra aba que usou a mesma sessão (depois fechada: o cookie dela fica no navegador)
    expect(await naAba(ana, 'aba-velha').sessao()).toBe('ana@ex.com');
    expect(ana.cookies.has(cookieDaSessao('cliente', 'aba-velha'))).toBe(true);
    // outro navegador da mesma cliente continua dentro
    const celular = navegador(app);
    expect((await celular.postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'segredo1' })).status).toBe(200);

    expect(await naAba(ana, '0').sair()).toBe(200);
    expect([...ana.cookies.keys()].filter((n) => n.startsWith('ens_cliente_'))).toEqual([]);
    expect(await naAba(ana, 'aba-nova').sessao()).toBeNull();
    expect(await naAba(ana, 'aba-velha').sessao()).toBeNull();
    expect(await naAba(celular, '0').sessao()).toBe('ana@ex.com');
  });
});

describe('o cofre estende a validade', () => {
  it('só da sessão que existe e ainda vale', async () => {
    let agora = 1_000;
    const cofre = criarCofreNaMemoria(() => agora);
    await cofre.guardar('k', { tipo: 'cliente', tokens: { tokenDeAcesso: 'a', tokenDeRenovacao: 'r' }, lembrar: true, expiraEm: 5_000 });
    expect(await cofre.estender!('k', 9_000)).toBe(true);
    expect((await cofre.ler(['k'])).get('k')?.expiraEm).toBe(9_000);
    expect(await cofre.estender!('outra', 9_000)).toBe(false);
    agora = 10_000;
    expect(await cofre.estender!('k', 20_000)).toBe(false);
  });
});

describe('a janela no banco', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261111120000_janela-da-sessao-do-cliente.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const codigo = sql
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('--'))
    .join('\n');

  it('a migração muda só a validade de uma sessão do buffet que ainda vale, só para mais; só o service_role; pode rodar de novo', () => {
    expect(codigo).toContain('create or replace function public.estender_sessao_da_aba(p_buffet uuid, p_chave text, p_expira_em timestamptz)');
    expect(codigo).toMatch(/if p_buffet is null then\s+raise exception/);
    expect(codigo).toMatch(/set expira_em = p_expira_em\s+where s\.buffet_id = p_buffet and s\.chave = p_chave and s\.expira_em > now\(\) and p_expira_em > s\.expira_em;/);
    expect(codigo).not.toMatch(/token_de_|versao =|delete|drop|truncate/i);
    expect(codigo).toContain('revoke execute on function public.estender_sessao_da_aba(uuid, text, timestamptz) from public, anon, authenticated;');
    expect(codigo).toContain('grant execute on function public.estender_sessao_da_aba(uuid, text, timestamptz) to service_role;');
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
  });

  it('o cofre no banco chama a função com o buffet; sem a migração, a sessão segue (só não anda) e não tenta a cada pedido', async () => {
    const chamadas: { funcao: string; args?: Record<string, unknown> }[] = [];
    const cofre = criarCofreSupabase({
      rpc: async (funcao: string, args?: Record<string, unknown>) => {
        chamadas.push({ funcao, args });
        return { data: true, error: null };
      },
    }).doBuffet(REGRA_3);
    expect(await cofre.estender!('k', Date.UTC(2027, 0, 1))).toBe(true);
    expect(chamadas).toEqual([{ funcao: 'estender_sessao_da_aba', args: { p_buffet: REGRA_3, p_chave: 'k', p_expira_em: '2027-01-01T00:00:00.000Z' } }]);
  });

  it('sem a migração (a função não existe), a cliente continua dentro', async () => {
    let agora = Date.parse('2026-11-11T10:00:00.000Z');
    const falsa = criarAutenticacaoFalsa({ agora: () => agora });
    const base = criarCofresNaMemoria(() => agora);
    let tentativas = 0;
    const semFuncao = {
      doBuffet: (id: string) => ({
        ...base.doBuffet(id),
        estender: async () => {
          tentativas++;
          throw new Error('Could not find the function public.estender_sessao_da_aba');
        },
      }),
    };
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = criarAppDeTeste(criarArmazenamento(), { agora: () => agora, falsa, cofreDeSessoes: semFuncao });
    const ana = navegador(app);
    expect((await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).status).toBe(200);
    agora += 30 * DIA;
    for (let i = 0; i < 3; i++) expect(await naAba(ana, '0').sessao()).toBe('ana@ex.com');
    expect(tentativas).toBe(1);
    erro.mockRestore();
  });
});
