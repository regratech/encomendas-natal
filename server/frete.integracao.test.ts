/**
 * O OpenRouteService de verdade. Só roda com a chave no ambiente (nunca no git):
 *
 *   ORS_API_KEY=<a chave> npx vitest run server/frete.integracao.test.ts
 *
 * Faz poucas consultas (3 buscas de endereço e 1 rota), sem cache em arquivo e sem tocar em dado nenhum do sistema.
 */
import { describe, expect, it } from 'vitest';
import type { Endereco } from '@/dominio/contas';
import { criarCacheDoFrete, criarClienteOrs, criarMedidorDeDistancia } from './frete';

const chave = process.env.ORS_API_KEY?.trim();

const MASP: Endereco = { cep: '01310-200', logradouro: 'Avenida Paulista', numero: '1578', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const IBIRAPUERA: Endereco = { cep: '04094-050', logradouro: 'Avenida Pedro Álvares Cabral', numero: '0', complemento: '', bairro: 'Vila Mariana', cidade: 'São Paulo', uf: 'SP' };

describe.skipIf(!chave)('OpenRouteService de verdade', () => {
  it('acha dois endereços de São Paulo e mede a ida pelas ruas, num valor plausível', async () => {
    const mapa = criarClienteOrs(chave!);
    const medidor = criarMedidorDeDistancia(mapa, criarCacheDoFrete());
    const medida = await medidor.medir(MASP, IBIRAPUERA);
    expect(medida).toHaveProperty('km');
    const km = (medida as { km: number }).km;
    // em linha reta são uns 3 km; pelas ruas, entre 2 e 10 km
    expect(km).toBeGreaterThan(2);
    expect(km).toBeLessThan(10);
  });

  it('um endereço inventado não vira um ponto qualquer longe dali', async () => {
    const ponto = await criarClienteOrs(chave!).achar('Rua Xyzwq Inexistente, 99999, Cidade Inventada Qwerty, ZZ, Brasil');
    // sem resultado ou com pouca confiança: null
    expect(ponto).toBeNull();
  });
});
