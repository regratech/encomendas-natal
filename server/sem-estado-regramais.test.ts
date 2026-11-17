/**
 * A ponte do Regra+ na API sem estado (Vercel): liga sozinha com as três variáveis `REGRAMAIS_*` e fica desligada sem
 * elas. Valores falsos e nenhuma chamada de rede: o preflight `OPTIONS` não chega ao banco.
 */
import { describe, expect, it } from 'vitest';
import { criarAppSemEstado } from './sem-estado';

const ORIGEM = 'https://regramais.exemplo.test';
const BASE = {
  SUPABASE_URL: 'https://falso.supabase.test',
  SUPABASE_SECRET_KEY: 'chave-secreta-falsa',
  SUPABASE_PUBLISHABLE_KEY: 'chave-publica-falsa',
};
const REGRAMAIS = {
  REGRAMAIS_SUPABASE_URL: 'https://regramais-falso.supabase.test',
  REGRAMAIS_SUPABASE_CHAVE_PUBLICA: 'chave-publica-do-regramais-falsa',
  REGRAMAIS_ORIGENS: ORIGEM,
};

const preflight = (ambiente: NodeJS.ProcessEnv) =>
  criarAppSemEstado(ambiente)!.request('/api/regramais/entrada', {
    method: 'OPTIONS',
    headers: { Origin: ORIGEM, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  });

describe('a ponte do Regra+ na API sem estado', () => {
  it('com as três variáveis, o preflight libera a origem do Regra+', async () => {
    const r = await preflight({ ...BASE, ...REGRAMAIS });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGEM);
  });

  it('sem as variáveis, não há CORS', async () => {
    const r = await preflight({ ...BASE });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('com só parte das variáveis, continua desligada', async () => {
    const { REGRAMAIS_ORIGENS: _, ...faltaUma } = REGRAMAIS;
    const r = await preflight({ ...BASE, ...faltaUma });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
