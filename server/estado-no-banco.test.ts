/**
 * O que ficava na memória do servidor e, na Vercel, fica no banco (várias instâncias ao mesmo tempo): as sessões
 * encerradas e as marcas dos usuários, o cache e o limite do frete. Aqui com bancos de mentira.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Endereco } from '@/dominio/contas';
import { criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { cacheDoFreteNoBanco, criarMedidorDeDistancia, LIMITE_DE_CONSULTAS, limiteDoFreteNoBanco, type ClienteDeMapas } from './frete';
import { cookieDaSessao, criarCofreNaMemoria, criarCofreSupabase, criarRegistroNaMemoria, criarRegistroSupabase } from './sessoes';
import { REGRA_3 } from './buffets';

/** Um `rpc` de mentira que anota as chamadas e responde o que o teste mandar. */
function rpcFalso(responder: (funcao: string, args?: Record<string, unknown>) => unknown) {
  const chamadas: { funcao: string; args?: Record<string, unknown> }[] = [];
  return {
    chamadas,
    rpc: async (funcao: string, args?: Record<string, unknown>) => {
      chamadas.push({ funcao, args });
      return { data: responder(funcao, args), error: null };
    },
  };
}

describe('sessões em várias instâncias', () => {
  it('sair numa instância vale na outra (o token de acesso ainda assinado é recusado)', async () => {
    const falsa = criarAutenticacaoFalsa();
    const registro = criarRegistroNaMemoria();
    const cofre = criarCofreNaMemoria();
    const a = criarAppDeTeste(criarArmazenamento(), { falsa, registroDeSessoes: registro, cofreDeSessoes: cofre });
    const b = criarAppDeTeste(criarArmazenamento(), { falsa, registroDeSessoes: registro, cofreDeSessoes: cofre });
    const n = navegador(a);
    expect((await n.entrarComoAdm()).status).toBe(200);
    const cookie = `${cookieDaSessao('adm')}=${n.cookies.get(cookieDaSessao('adm'))}`;
    const naOutra = async () => ((await (await b.request('/api/sessao', { headers: { Cookie: cookie } })).json()) as { adm: boolean }).adm;
    expect(await naOutra()).toBe(true);
    await n.sair('adm');
    expect(await naOutra()).toBe(false);
  });

  it('o registro na memória: encerrada, válida desde e Google recém-conectado', async () => {
    let agora = 1_000_000;
    const r = criarRegistroNaMemoria(() => agora);
    await r.conferir(['s1'], ['u1']); // a sessão s1 do usuário u1 foi vista
    await r.encerrar('s2', agora + 1000);
    await r.marcarGoogle('u1', agora + 1000);
    let c = await r.conferir(['s2'], ['u1']);
    expect([...c.encerradas]).toEqual(['s2']);
    expect(c.google.has('u1')).toBe(true);
    await r.encerrarDoUsuario('u1', 999);
    c = await r.conferir(['s1'], ['u1']);
    expect(c.encerradas.has('s1')).toBe(true); // vista antes: encerrada junto
    expect(c.validoDesde.get('u1')).toBe(999);
    agora += 5000;
    expect((await r.conferir(['s2'], ['u1'])).google.has('u1')).toBe(false);
  });

  it('o cofre das sessões das abas: na memória, a troca dos tokens só vale com a versão lida; no banco, chama as funções da migração', async () => {
    let agora = 1_000_000;
    const m = criarCofreNaMemoria(() => agora);
    const tokens = { tokenDeAcesso: 'a1', tokenDeRenovacao: 'r1' };
    await m.guardar('k', { tipo: 'cozinha', tokens, lembrar: false, expiraEm: agora + 1000 });
    expect((await m.ler(['k', 'outra'])).get('k')).toEqual({ tipo: 'cozinha', tokens, lembrar: false, expiraEm: agora + 1000, versao: 1 });
    expect(await m.trocar('k', 1, { tokenDeAcesso: 'a2', tokenDeRenovacao: 'r2' })).toBe(true);
    expect(await m.trocar('k', 1, { tokenDeAcesso: 'a3', tokenDeRenovacao: 'r3' })).toBe(false); // outro pedido trocou antes
    expect((await m.ler(['k'])).get('k')?.tokens.tokenDeAcesso).toBe('a2');
    agora += 1000;
    expect((await m.ler(['k'])).size).toBe(0); // venceu

    const falso = rpcFalso((funcao) =>
      funcao === 'ler_sessoes_das_abas'
        ? [{ chave: 'k', tipo: 'adm', token_de_acesso: 'a', token_de_renovacao: 'r', versao: 3, lembrar: true, expira_em: '2026-10-16T22:00:00.000Z' }]
        : funcao === 'trocar_tokens_da_aba',
    );
    const b = criarCofreSupabase(falso).doBuffet(REGRA_3);
    expect((await b.ler(['k'])).get('k')).toEqual({ tipo: 'adm', tokens: { tokenDeAcesso: 'a', tokenDeRenovacao: 'r' }, versao: 3, lembrar: true, expiraEm: Date.parse('2026-10-16T22:00:00.000Z') });
    await b.guardar('k2', { tipo: 'cliente', tokens, lembrar: true, expiraEm: Date.UTC(2026, 9, 16) });
    expect(await b.trocar('k', 3, tokens)).toBe(true);
    await b.apagar('k');
    expect(falso.chamadas.map((x) => x.funcao)).toEqual(['ler_sessoes_das_abas', 'guardar_sessao_da_aba', 'trocar_tokens_da_aba', 'apagar_sessao_da_aba']);
    expect(falso.chamadas[0].args).toEqual({ p_buffet: REGRA_3, p_chaves: ['k'] });
    expect(falso.chamadas[3].args).toEqual({ p_buffet: REGRA_3, p_chave: 'k' });
    expect(falso.chamadas[1].args).toEqual({ p_buffet: REGRA_3, p_chave: 'k2', p_tipo: 'cliente', p_token_de_acesso: 'a1', p_token_de_renovacao: 'r1', p_lembrar: true, p_expira_em: '2026-10-16T00:00:00.000Z' });
    expect(falso.chamadas[2].args).toEqual({ p_buffet: REGRA_3, p_chave: 'k', p_versao: 3, p_token_de_acesso: 'a1', p_token_de_renovacao: 'r1' });
  });

  it('o registro no banco chama as funções da migração e lê a resposta', async () => {
    const falso = rpcFalso((funcao) =>
      funcao === 'conferir_sessoes' ? { encerradas: ['s9'], marcas: { u1: { validoDesde: 123, google: true }, u2: { validoDesde: null, google: false } } } : null,
    );
    const r = criarRegistroSupabase(falso);
    const c = await r.conferir(['s9', ''], ['u1', 'u2']);
    expect([...c.encerradas]).toEqual(['s9']);
    expect([...c.validoDesde]).toEqual([['u1', 123]]);
    expect([...c.google]).toEqual(['u1']);
    await r.encerrar('s1', Date.UTC(2026, 9, 16));
    await r.encerrarDoUsuario('u1', 500);
    await r.marcarGoogle('u1', Date.UTC(2026, 9, 16));
    expect(falso.chamadas.map((x) => x.funcao)).toEqual(['conferir_sessoes', 'encerrar_sessao', 'marcar_usuario', 'marcar_usuario']);
    expect(falso.chamadas[0].args).toEqual({ p_sessoes: ['s9'], p_usuarios: ['u1', 'u2'] });
    expect(falso.chamadas[1].args).toEqual({ p_sessao: 's1', p_ate: '2026-10-16T00:00:00.000Z' });
    expect(falso.chamadas[2].args).toEqual({ p_usuario: 'u1', p_valido_desde: 500, p_google_ate: null });
  });
});

describe('frete com o cache e o limite no banco', () => {
  const SAIDA = { cep: '01310100', logradouro: 'Avenida Paulista', numero: '1000', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' } as Endereco;
  const CLIENTE = { ...SAIDA, numero: '2000' } as Endereco;

  /** Uma tabela `cache_do_frete` de mentira (select … eq … eq … gt … maybeSingle e upsert), separada por buffet. */
  function clienteFalso(cabe: () => boolean) {
    const linhas = new Map<string, { buffet_id: string; valor: unknown; expira_em: string }>();
    const rpc = rpcFalso(() => cabe());
    const cliente = {
      rpc: rpc.rpc,
      from: () => ({
        select: () => {
          const filtros: Record<string, string> = {};
          const consulta = {
            eq: (coluna: string, valor: string) => ((filtros[coluna] = valor), consulta),
            gt: (coluna: string, valor: string) => ((filtros[`>${coluna}`] = valor), consulta),
            maybeSingle: async () => {
              const l = linhas.get(filtros.chave);
              const vale = l && l.buffet_id === filtros.buffet_id && l.expira_em > filtros['>expira_em'];
              return { data: vale ? { valor: l.valor } : null, error: null };
            },
          };
          return consulta;
        },
        upsert: async (l: { buffet_id: string; chave: string; valor: unknown; expira_em: string }, o?: { onConflict?: string }) => {
          expect(o?.onConflict).toBe('buffet_id,chave');
          linhas.set(l.chave, l);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;
    return { cliente, linhas, rpc };
  }

  it('a distância medida fica no cache do banco (outra instância não pergunta ao mapa de novo)', async () => {
    let perguntas = 0;
    const mapa: ClienteDeMapas = { achar: async () => (perguntas++, [-46.65, -23.56]), medirIda: async () => (perguntas++, 5200) };
    const { cliente, linhas } = clienteFalso(() => true);
    const uma = criarMedidorDeDistancia(mapa, cacheDoFreteNoBanco(cliente, REGRA_3), Date.now, limiteDoFreteNoBanco(cliente, REGRA_3));
    expect(await uma.medir(SAIDA, CLIENTE, { limitarPor: 'c1' })).toEqual({ km: 5.2 });
    const feitas = perguntas;
    const outra = criarMedidorDeDistancia(mapa, cacheDoFreteNoBanco(cliente, REGRA_3), Date.now, limiteDoFreteNoBanco(cliente, REGRA_3));
    expect(await outra.medir(SAIDA, CLIENTE, { limitarPor: 'c1' })).toEqual({ km: 5.2 });
    expect(perguntas).toBe(feitas);
    expect([...linhas.keys()].some((k) => k.startsWith('ida:'))).toBe(true);
  });

  it('o limite por conta vem do banco (registrar_consulta_do_frete) e vale para todas as instâncias', async () => {
    const mapa: ClienteDeMapas = { achar: async () => [-46.65, -23.56], medirIda: async () => 5200 };
    const { cliente, rpc } = clienteFalso(() => false);
    const medidor = criarMedidorDeDistancia(mapa, cacheDoFreteNoBanco(cliente, REGRA_3), Date.now, limiteDoFreteNoBanco(cliente, REGRA_3));
    expect(await medidor.medir(SAIDA, CLIENTE, { limitarPor: 'c1' })).toEqual({ motivo: 'muitas-consultas' });
    expect(rpc.chamadas[0]).toEqual({ funcao: 'registrar_consulta_do_frete', args: { p_buffet: REGRA_3, p_conta: 'c1', p_limite: LIMITE_DE_CONSULTAS, p_janela_ms: 600000 } });
  });
});
