/**
 * O projeto de testes `sem-estado`: os testes da API rodam pela fonte sem estado (ver `criarAppDeTeste`). Com
 * `ENCOMENDAS_APRENDER_CHAVES=<arquivo>`, as chaves lidas fora do previsto de cada método são acrescentadas ao arquivo
 * (uma linha JSON por arquivo de teste), para montar o mapa de `server/chaves-dos-metodos.ts`.
 */
import { appendFileSync } from 'node:fs';
import { afterAll } from 'vitest';
import type { FonteDeDados } from '../server/fonte-de-dados';

const fontes: FonteDeDados[] = [];
(globalThis as Record<string, unknown>).__fontesDeTeste = fontes;

afterAll(() => {
  const arquivo = process.env.ENCOMENDAS_APRENDER_CHAVES;
  if (!arquivo) return;
  const juntas: Record<string, string[]> = {};
  for (const f of fontes)
    for (const [rotulo, chaves] of f.imprevistas ?? []) juntas[rotulo] = [...new Set([...(juntas[rotulo] ?? []), ...chaves])];
  if (Object.keys(juntas).length) appendFileSync(arquivo, JSON.stringify(juntas) + '\n');
});
