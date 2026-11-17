import { describe, expect, it } from 'vitest';
import {
  configuracaoDoRegramais,
  criarConferidorNaMemoria,
  criarConferidorSupabase,
  criarVinculosNaMemoria,
  ErroDoRegramaisForaDoAr,
  MENSAGEM_LOJA_JA_LIGADA,
  MENSAGEM_LOJA_NAO_ENCONTRADA,
  papelNasEncomendas,
  type EntradaDoRegramais,
} from './regramais';

const BIBLIOTECA = '00000000-0000-4000-8000-000000000002';

describe('vínculos do Regra+', () => {
  it('ligar e achar', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    expect(await v.lojaDoDono('d1')).toBe('b1');
    expect(await v.listar()).toEqual([{ donoId: 'd1', buffetId: 'b1' }]);
  });

  it('ligar de novo troca a loja do mesmo dono', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    await v.ligar('d1', 'b2');
    expect(await v.lojaDoDono('d1')).toBe('b2');
  });

  it('loja de outro dono é recusada', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    await expect(v.ligar('d2', 'b1')).rejects.toThrow(MENSAGEM_LOJA_JA_LIGADA);
  });

  it('loja que não existe ou a biblioteca é recusada', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await expect(v.ligar('d1', BIBLIOTECA)).rejects.toThrow(MENSAGEM_LOJA_NAO_ENCONTRADA);
    await expect(v.ligar('d1', 'x')).rejects.toThrow(MENSAGEM_LOJA_NAO_ENCONTRADA);
  });

  it('desligar', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1'] });
    await v.ligar('d1', 'b1');
    await v.desligar('d1');
    expect(await v.lojaDoDono('d1')).toBeUndefined();
  });

  it('administradora', async () => {
    const v = criarVinculosNaMemoria({ administradoras: ['u9'] });
    expect(await v.ehAdministradora('u9')).toBe(true);
    expect(await v.ehAdministradora('u1')).toBe(false);
  });
});

const ENTRADA: EntradaDoRegramais = { usuarioId: 'u1', email: 'a@b.com', donoId: 'd1', papel: 'editor', admin: false, temAba: true, bloqueado: null };
const CONFIG = { url: 'https://regramais.supabase.co', chavePublica: 'pub' };
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const falso = (f: (url: string, init: RequestInit) => Promise<Response>) => f as unknown as typeof fetch;

describe('configuração do Regra+', () => {
  it('sem as três variáveis não há configuração', () => {
    expect(configuracaoDoRegramais({})).toBeUndefined();
    expect(configuracaoDoRegramais({ REGRAMAIS_SUPABASE_URL: 'https://x', REGRAMAIS_SUPABASE_CHAVE_PUBLICA: 'k' })).toBeUndefined();
  });

  it('as origens perdem a barra do fim', () => {
    const c = configuracaoDoRegramais({ REGRAMAIS_SUPABASE_URL: 'https://x', REGRAMAIS_SUPABASE_CHAVE_PUBLICA: 'k', REGRAMAIS_ORIGENS: 'https://a.com/, https://b.com//' });
    expect(c?.origens).toEqual(['https://a.com', 'https://b.com']);
  });

  it('as origens vêm separadas por vírgula e sem espaços', () => {
    const c = configuracaoDoRegramais({ REGRAMAIS_SUPABASE_URL: 'https://x.supabase.co/', REGRAMAIS_SUPABASE_CHAVE_PUBLICA: 'k', REGRAMAIS_ORIGENS: ' https://a.com , https://b.com ' });
    expect(c).toEqual({ url: 'https://x.supabase.co', chavePublica: 'k', origens: ['https://a.com', 'https://b.com'] });
  });
});

describe('conferidor Supabase', () => {
  it('chama a função do Regra+ com o token', async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const buscar = falso(async (url, init) => {
      chamadas.push({ url, init });
      return resposta({ usuario_id: 'u1', email: 'a@b.com', dono_id: 'd1', papel: 'editor', admin: false, tem_aba: true, bloqueado: null });
    });
    expect(await criarConferidorSupabase(CONFIG, buscar).conferir('t1')).toEqual(ENTRADA);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toBe('https://regramais.supabase.co/rest/v1/rpc/minha_entrada_nas_encomendas');
    expect(chamadas[0].init.method).toBe('POST');
    expect(chamadas[0].init.headers).toMatchObject({ apikey: 'pub', Authorization: 'Bearer t1', 'Content-Profile': 'calendario', 'Accept-Profile': 'calendario' });
  });

  it('token que não vale dá undefined', async () => {
    expect(await criarConferidorSupabase(CONFIG, falso(async () => resposta({ message: 'JWT expired' }, 401))).conferir('t')).toBeUndefined();
    expect(await criarConferidorSupabase(CONFIG, falso(async () => resposta(null))).conferir('t')).toBeUndefined();
  });

  it('manda um limite de tempo e, estourado, o Regra+ conta como fora do ar', async () => {
    let sinal: AbortSignal | null | undefined;
    const lento = falso(async (_u, init) => {
      sinal = init?.signal;
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    await expect(criarConferidorSupabase(CONFIG, lento).conferir('t')).rejects.toBeInstanceOf(ErroDoRegramaisForaDoAr);
    expect(sinal).toBeInstanceOf(AbortSignal);
  });

  it('Regra+ fora do ar', async () => {
    await expect(criarConferidorSupabase(CONFIG, falso(async () => { throw new Error('rede'); })).conferir('t')).rejects.toBeInstanceOf(ErroDoRegramaisForaDoAr);
    await expect(criarConferidorSupabase(CONFIG, falso(async () => resposta({}, 500))).conferir('t')).rejects.toBeInstanceOf(ErroDoRegramaisForaDoAr);
  });

  it('resposta 200 malformada é resposta ruim, não token inválido', async () => {
    const boa = { usuario_id: 'u1', email: 'a@b.com', dono_id: 'd1', papel: 'editor', admin: false, tem_aba: true, bloqueado: null };
    const ruins: unknown[] = ['texto', [boa], { ...boa, papel: 'root' }, { ...boa, admin: 'false' }, { ...boa, dono_id: undefined }, { ...boa, bloqueado: 5 }];
    for (const corpo of ruins) {
      await expect(criarConferidorSupabase(CONFIG, falso(async () => resposta(corpo))).conferir('t')).rejects.toBeInstanceOf(ErroDoRegramaisForaDoAr);
    }
  });

  it('token vazio não chama a rede', async () => {
    let chamou = false;
    const c = criarConferidorSupabase(CONFIG, falso(async () => { chamou = true; return resposta(null); }));
    expect(await c.conferir('')).toBeUndefined();
    expect(await c.conferir('   ')).toBeUndefined();
    expect(chamou).toBe(false);
  });

  it('o conferidor na memória acha por token', async () => {
    const c = criarConferidorNaMemoria({ t1: ENTRADA });
    expect(await c.conferir('t1')).toEqual(ENTRADA);
    expect(await c.conferir('x')).toBeUndefined();
  });
});

describe('papel nas Encomendas', () => {
  it('só a leitura fica de leitura', () => {
    expect(papelNasEncomendas({ ...ENTRADA, papel: 'dono' })).toBe('adm');
    expect(papelNasEncomendas({ ...ENTRADA, papel: 'admin_equipe' })).toBe('adm');
    expect(papelNasEncomendas({ ...ENTRADA, papel: 'editor' })).toBe('adm');
    expect(papelNasEncomendas({ ...ENTRADA, papel: 'leitura' })).toBe('leitura');
    expect(papelNasEncomendas({ ...ENTRADA, papel: 'root' as never })).toBe('leitura');
  });
});
