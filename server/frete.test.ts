/**
 * O medidor do frete com um mapa de mentira (nada sai para a internet): cache, limite por conta, endereço não
 * encontrado, falha do serviço e o cliente do OpenRouteService com um `fetch` falso.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Endereco } from '@/dominio/contas';
import { clienteDeMapasDoAmbiente, criarCacheDoFrete, criarClienteGoogle, criarClienteOrs, criarMedidorDeDistancia, LIMITE_DE_CONSULTAS, VALIDADE_DO_CACHE, type ClienteDeMapas, type Ponto } from './frete';

const SAIDA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const CLIENTE: Endereco = { cep: '04538-133', logradouro: 'Avenida Brigadeiro Faria Lima', numero: '3477', complemento: 'Sala 1', bairro: 'Itaim Bibi', cidade: 'São Paulo', uf: 'SP' };

/** Um mapa de mentira que conta as perguntas. */
function mapaFalso(respostas: { achar?: (texto: string) => Ponto | null; metros?: number | null; falhar?: boolean } = {}) {
  const perguntas: string[] = [];
  const mapa: ClienteDeMapas = {
    achar: async (texto) => {
      perguntas.push(`achar:${texto}`);
      if (respostas.falhar) throw new Error('fora do ar');
      return respostas.achar ? respostas.achar(texto) : [-46.65, -23.56];
    },
    medirIda: async () => {
      perguntas.push('medir');
      return respostas.metros === undefined ? 5234 : respostas.metros;
    },
  };
  return { mapa, perguntas };
}

describe('o medidor do frete', () => {
  it('mede a ida em km (uma casa) e guarda: o mesmo endereço, escrito de outro jeito, não pergunta de novo', async () => {
    const { mapa, perguntas } = mapaFalso();
    const medidor = criarMedidorDeDistancia(mapa, criarCacheDoFrete());
    expect(await medidor.medir(SAIDA, CLIENTE)).toEqual({ km: 5.2 });
    expect(perguntas).toEqual([
      'achar:Avenida Paulista, 1000, Bela Vista, São Paulo, SP, 01310-100, Brasil',
      'achar:Avenida Brigadeiro Faria Lima, 3477, Itaim Bibi, São Paulo, SP, 04538-133, Brasil',
      'medir',
    ]);
    expect(await medidor.medir(SAIDA, { ...CLIENTE, logradouro: 'AVENIDA BRIGADEIRO  FARIA LIMA', complemento: 'outro' })).toEqual({ km: 5.2 });
    expect(perguntas).toHaveLength(3);
    // outro cliente: a saída já está no cache, só o endereço novo e a rota
    await medidor.medir(SAIDA, { ...CLIENTE, numero: '100' });
    expect(perguntas).toHaveLength(5);
  });

  it('o cache vence em 30 dias', async () => {
    let agora = 0;
    const { mapa, perguntas } = mapaFalso();
    const medidor = criarMedidorDeDistancia(mapa, criarCacheDoFrete(undefined, () => agora), () => agora);
    await medidor.medir(SAIDA, CLIENTE);
    agora += VALIDADE_DO_CACHE - 1;
    await medidor.medir(SAIDA, CLIENTE);
    expect(perguntas).toHaveLength(3);
    agora += 2;
    await medidor.medir(SAIDA, CLIENTE);
    expect(perguntas).toHaveLength(6);
  });

  it('endereço não encontrado: tenta sem o número e, sem resultado, diz "não encontrado" (guardado por um dia)', async () => {
    const { mapa, perguntas } = mapaFalso({ achar: (t) => (t.includes('Faria Lima') ? null : [-46.65, -23.56]) });
    const medidor = criarMedidorDeDistancia(mapa, criarCacheDoFrete());
    expect(await medidor.medir(SAIDA, CLIENTE)).toEqual({ motivo: 'nao-encontrado' });
    expect(perguntas.filter((p) => p.includes('Faria Lima'))).toEqual([
      'achar:Avenida Brigadeiro Faria Lima, 3477, Itaim Bibi, São Paulo, SP, 04538-133, Brasil',
      'achar:Avenida Brigadeiro Faria Lima, Itaim Bibi, São Paulo, SP, 04538-133, Brasil',
    ]);
    await medidor.medir(SAIDA, CLIENTE);
    expect(perguntas.filter((p) => p.includes('Faria Lima'))).toHaveLength(2);
  });

  it('sem caminho pelas ruas: "sem rota"; o mapa fora do ar: "falha" (e nada fica guardado)', async () => {
    expect(await criarMedidorDeDistancia(mapaFalso({ metros: null }).mapa, criarCacheDoFrete()).medir(SAIDA, CLIENTE)).toEqual({ motivo: 'sem-rota' });
    const fora = mapaFalso({ falhar: true });
    const medidor = criarMedidorDeDistancia(fora.mapa, criarCacheDoFrete());
    expect(await medidor.medir(SAIDA, CLIENTE)).toEqual({ motivo: 'falha' });
    expect(await medidor.medir(SAIDA, CLIENTE)).toEqual({ motivo: 'falha' });
    expect(fora.perguntas).toHaveLength(2); // perguntou de novo: a falha não foi guardada
  });

  it('limita as consultas novas ao mapa por conta (o que vem do cache não conta); sem conta, não limita', async () => {
    let agora = 0;
    const { mapa } = mapaFalso();
    const medidor = criarMedidorDeDistancia(mapa, criarCacheDoFrete(undefined, () => agora), () => agora);
    for (let i = 0; i < LIMITE_DE_CONSULTAS; i++) expect(await medidor.medir(SAIDA, { ...CLIENTE, numero: String(i) }, { limitarPor: 'ana' })).toEqual({ km: 5.2 });
    expect(await medidor.medir(SAIDA, { ...CLIENTE, numero: 'novo' }, { limitarPor: 'ana' })).toEqual({ motivo: 'muitas-consultas' });
    // do cache, passa; outra conta, passa; sem conta (o pedido sendo gravado), passa
    expect(await medidor.medir(SAIDA, { ...CLIENTE, numero: '0' }, { limitarPor: 'ana' })).toEqual({ km: 5.2 });
    expect(await medidor.medir(SAIDA, { ...CLIENTE, numero: 'novo' }, { limitarPor: 'bruno' })).toEqual({ km: 5.2 });
    // depois de 10 minutos, a Ana volta a consultar
    agora += 10 * 60 * 1000 + 1;
    expect(await medidor.medir(SAIDA, { ...CLIENTE, numero: 'outro' }, { limitarPor: 'ana' })).toEqual({ km: 5.2 });
  });
});

describe('o cache em arquivo', () => {
  let pasta = '';
  afterEach(() => pasta && rmSync(pasta, { recursive: true, force: true }));

  it('grava num arquivo à parte e lê de novo ao religar', async () => {
    pasta = mkdtempSync(join(tmpdir(), 'frete-'));
    const arquivo = join(pasta, 'dados', 'frete.cache');
    const primeiro = mapaFalso();
    await criarMedidorDeDistancia(primeiro.mapa, criarCacheDoFrete(arquivo)).medir(SAIDA, CLIENTE);
    expect(Object.keys(JSON.parse(readFileSync(arquivo, 'utf8')) as object)).toHaveLength(3);
    const depois = mapaFalso();
    expect(await criarMedidorDeDistancia(depois.mapa, criarCacheDoFrete(arquivo)).medir(SAIDA, CLIENTE)).toEqual({ km: 5.2 });
    expect(depois.perguntas).toEqual([]);
  });
});

describe('o cliente do OpenRouteService', () => {
  function fetchFalso(resposta: (endereco: string, opcoes?: RequestInit) => Response) {
    const pedidos: { endereco: string; opcoes?: RequestInit }[] = [];
    return {
      pedidos,
      buscar: async (endereco: string, opcoes?: RequestInit) => {
        pedidos.push({ endereco, opcoes });
        return resposta(endereco, opcoes);
      },
    };
  }
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

  it('procura o endereço no Brasil, perto da saída, com a chave no cabeçalho (nunca no endereço)', async () => {
    const f = fetchFalso(() => json({ features: [{ geometry: { coordinates: [-46.68, -23.58] }, properties: { confidence: 0.9 } }] }));
    const ponto = await criarClienteOrs('chave-secreta', f.buscar).achar('Rua A, 10, São Paulo', [-46.65, -23.56]);
    expect(ponto).toEqual([-46.68, -23.58]);
    const url = new URL(f.pedidos[0].endereco);
    expect(url.origin + url.pathname).toBe('https://api.openrouteservice.org/geocode/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({ text: 'Rua A, 10, São Paulo', 'boundary.country': 'BR', size: '1', 'focus.point.lon': '-46.65', 'focus.point.lat': '-23.56' });
    expect(f.pedidos[0].endereco).not.toContain('chave-secreta');
    expect((f.pedidos[0].opcoes?.headers as Record<string, string>).Authorization).toBe('chave-secreta');
  });

  it('resultado com pouca confiança ou sem resultado: não encontrado; erro do serviço: lança', async () => {
    expect(await criarClienteOrs('k', fetchFalso(() => json({ features: [{ geometry: { coordinates: [1, 2] }, properties: { confidence: 0.3 } }] })).buscar).achar('x')).toBeNull();
    expect(await criarClienteOrs('k', fetchFalso(() => json({ features: [] })).buscar).achar('x')).toBeNull();
    await expect(criarClienteOrs('k', fetchFalso(() => json({ error: 'quota' }, 403)).buscar).achar('x')).rejects.toThrow();
  });

  it('mede a ida de carro (directions driving-car) e lê os metros; sem caminho (404), null', async () => {
    const f = fetchFalso(() => json({ routes: [{ summary: { distance: 5234.5, duration: 600 } }] }));
    expect(await criarClienteOrs('k', f.buscar).medirIda([-46.65, -23.56], [-46.68, -23.58])).toBe(5234.5);
    expect(f.pedidos[0].endereco).toBe('https://api.openrouteservice.org/v2/directions/driving-car');
    expect(f.pedidos[0].opcoes?.method).toBe('POST');
    expect(JSON.parse(String(f.pedidos[0].opcoes?.body))).toEqual({ coordinates: [[-46.65, -23.56], [-46.68, -23.58]] });
    expect(await criarClienteOrs('k', fetchFalso(() => json({ error: { code: 2010 } }, 404)).buscar).medirIda([0, 0], [1, 1])).toBeNull();
    await expect(criarClienteOrs('k', fetchFalso(() => json({}, 500)).buscar).medirIda([0, 0], [1, 1])).rejects.toThrow();
  });
});

describe('o cliente do Google Maps', () => {
  function fetchFalso(resposta: (endereco: string, opcoes?: RequestInit) => Response) {
    const pedidos: { endereco: string; opcoes?: RequestInit }[] = [];
    return {
      pedidos,
      buscar: async (endereco: string, opcoes?: RequestInit) => {
        pedidos.push({ endereco, opcoes });
        return resposta(endereco, opcoes);
      },
    };
  }
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
  const achado = (location_type: string) => json({ status: 'OK', results: [{ geometry: { location: { lat: -23.58, lng: -46.68 }, location_type } }] });

  it('procura o endereço só no Brasil e devolve o ponto como [longitude, latitude]', async () => {
    const f = fetchFalso(() => achado('ROOFTOP'));
    expect(await criarClienteGoogle('chave-secreta', f.buscar).achar('Rua A, 10, São Paulo')).toEqual([-46.68, -23.58]);
    const url = new URL(f.pedidos[0].endereco);
    expect(url.origin + url.pathname).toBe('https://maps.googleapis.com/maps/api/geocode/json');
    expect(Object.fromEntries(url.searchParams)).toEqual({ address: 'Rua A, 10, São Paulo', components: 'country:BR', region: 'br', language: 'pt-BR', key: 'chave-secreta' });
  });

  it('resultado só aproximado ou sem resultado: não encontrado; cota, chave recusada ou erro: lança sem mostrar a chave', async () => {
    expect(await criarClienteGoogle('k', fetchFalso(() => achado('RANGE_INTERPOLATED')).buscar).achar('x')).toEqual([-46.68, -23.58]);
    expect(await criarClienteGoogle('k', fetchFalso(() => achado('APPROXIMATE')).buscar).achar('x')).toBeNull();
    expect(await criarClienteGoogle('k', fetchFalso(() => json({ status: 'ZERO_RESULTS', results: [] })).buscar).achar('x')).toBeNull();
    await expect(criarClienteGoogle('chave-secreta', fetchFalso(() => json({ status: 'REQUEST_DENIED' })).buscar).achar('x')).rejects.toThrow(/^(?!.*chave-secreta).*REQUEST_DENIED/);
    await expect(criarClienteGoogle('k', fetchFalso(() => json({}, 500)).buscar).achar('x')).rejects.toThrow();
  });

  it('mede a ida de carro, sem trânsito, com a chave no cabeçalho; sem caminho, null', async () => {
    const f = fetchFalso(() => json({ routes: [{ distanceMeters: 5234 }] }));
    expect(await criarClienteGoogle('chave-secreta', f.buscar).medirIda([-46.65, -23.56], [-46.68, -23.58])).toBe(5234);
    expect(f.pedidos[0].endereco).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(f.pedidos[0].opcoes?.method).toBe('POST');
    expect(f.pedidos[0].opcoes?.headers).toMatchObject({ 'X-Goog-Api-Key': 'chave-secreta', 'X-Goog-FieldMask': 'routes.distanceMeters' });
    expect(JSON.parse(String(f.pedidos[0].opcoes?.body))).toEqual({
      origin: { location: { latLng: { latitude: -23.56, longitude: -46.65 } } },
      destination: { location: { latLng: { latitude: -23.58, longitude: -46.68 } } },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_UNAWARE',
    });
    expect(await criarClienteGoogle('k', fetchFalso(() => json({})).buscar).medirIda([0, 0], [1, 1])).toBeNull();
    expect(await criarClienteGoogle('k', fetchFalso(() => json({ routes: [{}] })).buscar).medirIda([0, 0], [0, 0])).toBe(0);
    await expect(criarClienteGoogle('k', fetchFalso(() => json({}, 403)).buscar).medirIda([0, 0], [1, 1])).rejects.toThrow();
  });

  it('a chave do Google vale antes da do OpenRouteService; sem nenhuma, sem mapa', async () => {
    const f = fetchFalso(() => achado('ROOFTOP'));
    const original = globalThis.fetch;
    globalThis.fetch = f.buscar as typeof fetch;
    try {
      await clienteDeMapasDoAmbiente({ GOOGLE_MAPS_CHAVE_DA_API: 'g', ORS_API_KEY: 'o' })!.achar('x');
      expect(f.pedidos[0].endereco).toContain('maps.googleapis.com');
    } finally {
      globalThis.fetch = original;
    }
    expect(clienteDeMapasDoAmbiente({ ORS_API_KEY: 'o' })).toBeDefined();
    expect(clienteDeMapasDoAmbiente({})).toBeUndefined();
  });
});
