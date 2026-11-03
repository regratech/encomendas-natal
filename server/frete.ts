/**
 * O medidor de distância do frete (decisão da dona de 15/10/2026), chamado SÓ daqui do servidor: desde 03/11/2026, o
 * Google Maps com a chave `GOOGLE_MAPS_CHAVE_DA_API`; sem ela, o OpenRouteService com a `ORS_API_KEY` (no ambiente ou
 * no arquivo `.env`, como as chaves do Supabase). A chave nunca vai para o navegador.
 *
 *   1. acha o endereço no mapa (geocode/search, só no Brasil, perto da saída das entregas): rua, número, bairro,
 *      cidade, UF e CEP; sem resultado, tenta de novo sem o número;
 *   2. mede o caminho de carro pelas ruas, SÓ A IDA (v2/directions/driving-car).
 *
 * Cache: cada endereço achado e cada distância ficam guardados 30 dias (o endereço não encontrado, 1 dia), num arquivo
 * próprio (`dados/frete.cache`, fora das chaves do sistema: gravar nele não faz as telas relerem nada); na API sem estado
 * (Vercel), na tabela `cache_do_frete`, e o limite, na `consultas_do_frete`. Limite: cada
 * conta faz no máximo `LIMITE_DE_CONSULTAS` consultas novas ao mapa a cada 10 minutos (o que vem do cache não conta).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Endereco } from '@/dominio/contas';
import { chaveDoEnderecoDoFrete, textoParaOMapa, type MedidorDeDistancia } from '@/dominio/frete';
import { exigirBuffet } from './banco-de-chaves';

export const ENDERECO_DO_ORS = 'https://api.openrouteservice.org';
const DIA = 24 * 60 * 60 * 1000;
export const VALIDADE_DO_CACHE = 30 * DIA;
export const VALIDADE_DO_NAO_ENCONTRADO = DIA;
export const LIMITE_DE_CONSULTAS = 15;
export const JANELA_DO_LIMITE = 10 * 60 * 1000;
const ESPERA_MAXIMA = 8_000;
/** O resultado do mapa abaixo desta confiança (0 a 1) conta como não encontrado. */
export const CONFIANCA_MINIMA = 0.5;

export type Ponto = [longitude: number, latitude: number];

/** As duas perguntas ao mapa; `null` = não achou (endereço) ou não há caminho (rota). Falha de rede ou cota: lança. */
export interface ClienteDeMapas {
  achar(texto: string, perto?: Ponto): Promise<Ponto | null>;
  medirIda(de: Ponto, ate: Ponto): Promise<number | null>; // metros
}

export type Buscar = (endereco: string, opcoes?: RequestInit) => Promise<Response>;

/** O cliente do OpenRouteService. A chave vai no cabeçalho `Authorization` (nunca no endereço, que aparece em logs). */
export function criarClienteOrs(chave: string, buscar: Buscar = (e, o) => globalThis.fetch(e, o)): ClienteDeMapas {
  const cabecalhos = { Authorization: chave, Accept: 'application/json, application/geo+json' };
  return {
    async achar(texto, perto) {
      const parametros = new URLSearchParams({ text: texto, 'boundary.country': 'BR', size: '1' });
      if (perto) {
        parametros.set('focus.point.lon', String(perto[0]));
        parametros.set('focus.point.lat', String(perto[1]));
      }
      const resposta = await buscar(`${ENDERECO_DO_ORS}/geocode/search?${parametros}`, { headers: cabecalhos, signal: AbortSignal.timeout(ESPERA_MAXIMA) });
      if (!resposta.ok) throw new Error(`Mapa respondeu ${resposta.status} ao procurar o endereço.`);
      const corpo = (await resposta.json()) as { features?: { geometry?: { coordinates?: unknown }; properties?: { confidence?: unknown } }[] };
      const achado = corpo.features?.[0];
      const c = achado?.geometry?.coordinates;
      if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') return null;
      const confianca = achado?.properties?.confidence;
      if (typeof confianca === 'number' && confianca < CONFIANCA_MINIMA) return null;
      return [c[0], c[1]];
    },
    async medirIda(de, ate) {
      const resposta = await buscar(`${ENDERECO_DO_ORS}/v2/directions/driving-car`, {
        method: 'POST',
        headers: { ...cabecalhos, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: [de, ate] }),
        signal: AbortSignal.timeout(ESPERA_MAXIMA),
      });
      if (resposta.status === 404) return null; // ponto fora das ruas ou sem caminho (códigos 2009/2010 do ORS)
      if (!resposta.ok) throw new Error(`Mapa respondeu ${resposta.status} ao medir o caminho.`);
      const corpo = (await resposta.json()) as { routes?: { summary?: { distance?: unknown } }[] };
      const rota = corpo.routes?.[0];
      if (!rota) return null;
      const metros = rota.summary?.distance;
      return typeof metros === 'number' ? metros : 0; // origem e destino no mesmo ponto: o ORS não manda a distância
    },
  };
}

export const ENDERECO_DO_GEOCODING = 'https://maps.googleapis.com/maps/api/geocode/json';
export const ENDERECO_DAS_ROTAS = 'https://routes.googleapis.com/directions/v2:computeRoutes';

/**
 * O cliente do Google Maps (pedido da dona de 03/11/2026: acha melhor os endereços do Brasil, com o número da casa).
 *  - achar: Geocoding API, só no Brasil. O resultado só aproximado (o centro do CEP, do bairro ou da cidade) conta como
 *    não encontrado, como a confiança baixa do ORS. A chave vai no endereço (a Geocoding API só aceita assim): por isso
 *    o endereço da consulta nunca vai para os logs nem para as mensagens de erro.
 *  - medirIda: Routes API, de carro, sem trânsito (o preço básico), só os metros; a chave vai no cabeçalho.
 */
export function criarClienteGoogle(chave: string, buscar: Buscar = (e, o) => globalThis.fetch(e, o)): ClienteDeMapas {
  return {
    async achar(texto) {
      const parametros = new URLSearchParams({ address: texto, components: 'country:BR', region: 'br', language: 'pt-BR', key: chave });
      const resposta = await buscar(`${ENDERECO_DO_GEOCODING}?${parametros}`, { signal: AbortSignal.timeout(ESPERA_MAXIMA) });
      if (!resposta.ok) throw new Error(`Mapa respondeu ${resposta.status} ao procurar o endereço.`);
      const corpo = (await resposta.json()) as { status?: string; results?: { geometry?: { location?: { lat?: unknown; lng?: unknown }; location_type?: unknown } }[] };
      if (corpo.status === 'ZERO_RESULTS') return null;
      if (corpo.status !== 'OK') throw new Error(`Mapa respondeu ${corpo.status ?? 'sem situação'} ao procurar o endereço.`);
      const geometria = corpo.results?.[0]?.geometry;
      const { lat, lng } = geometria?.location ?? {};
      if (typeof lat !== 'number' || typeof lng !== 'number' || geometria?.location_type === 'APPROXIMATE') return null;
      return [lng, lat];
    },
    async medirIda(de, ate) {
      const ponto = ([longitude, latitude]: Ponto) => ({ location: { latLng: { latitude, longitude } } });
      const resposta = await buscar(ENDERECO_DAS_ROTAS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': 'routes.distanceMeters' },
        body: JSON.stringify({ origin: ponto(de), destination: ponto(ate), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
        signal: AbortSignal.timeout(ESPERA_MAXIMA),
      });
      if (!resposta.ok) throw new Error(`Mapa respondeu ${resposta.status} ao medir o caminho.`);
      const corpo = (await resposta.json()) as { routes?: { distanceMeters?: unknown }[] };
      const rota = corpo.routes?.[0];
      if (!rota) return null; // sem caminho de carro entre os dois pontos
      return typeof rota.distanceMeters === 'number' ? rota.distanceMeters : 0; // o mesmo ponto: o Google não manda os metros
    },
  };
}

/** Guarda valores com validade (na memória/arquivo, ou no banco na API sem estado). */
export interface CacheDoFrete {
  ler(chave: string): unknown;
  gravar(chave: string, valor: unknown, validadeMs: number): void | Promise<void>;
}

/** O limite de consultas novas ao mapa por conta (na memória, ou no banco na API sem estado). */
export interface LimiteDoFrete {
  /** Mais uma consulta nova desta conta cabe no limite? (Se cabe, já conta.) */
  cabe(conta: string): boolean | Promise<boolean>;
}

/** O limite na memória deste processo (um servidor só). */
export function criarLimiteNaMemoria(agora: () => number = Date.now): LimiteDoFrete {
  const consultas = new Map<string, number[]>();
  return {
    cabe(conta) {
      const t = agora();
      const recentes = (consultas.get(conta) ?? []).filter((x) => x > t - JANELA_DO_LIMITE);
      if (recentes.length >= LIMITE_DE_CONSULTAS) {
        consultas.set(conta, recentes);
        return false;
      }
      consultas.set(conta, [...recentes, t]);
      return true;
    },
  };
}

/**
 * O cache e o limite no banco (tabelas `cache_do_frete` e `consultas_do_frete`, migração da API sem estado): valem para
 * todas as instâncias. Uma falha do banco aqui nunca derruba o frete: o cache só deixa de ajudar e o limite deixa passar.
 * Vários buffets (F0): o cache e o limite são de cada buffet (`buffetId`; os ids das contas são de cada buffet).
 */
export function cacheDoFreteNoBanco(cliente: SupabaseClient, buffetId: string, agora: () => number = Date.now): CacheDoFrete {
  const buffet = exigirBuffet(buffetId);
  return {
    async ler(chave) {
      const { data, error } = await cliente
        .from('cache_do_frete')
        .select('valor')
        .eq('buffet_id', buffet)
        .eq('chave', chave)
        .gt('expira_em', new Date(agora()).toISOString())
        .maybeSingle();
      if (error || !data) return undefined;
      return (data as { valor: unknown }).valor;
    },
    async gravar(chave, valor, validadeMs) {
      const { error } = await cliente
        .from('cache_do_frete')
        .upsert({ buffet_id: buffet, chave, valor, expira_em: new Date(agora() + validadeMs).toISOString() }, { onConflict: 'buffet_id,chave' });
      if (error) console.error('Não foi possível gravar o cache do frete.', error.message);
    },
  };
}

export function limiteDoFreteNoBanco(cliente: SupabaseClient, buffetId: string): LimiteDoFrete {
  const buffet = exigirBuffet(buffetId);
  return {
    async cabe(conta) {
      const { data, error } = await cliente.rpc('registrar_consulta_do_frete', { p_buffet: buffet, p_conta: conta, p_limite: LIMITE_DE_CONSULTAS, p_janela_ms: JANELA_DO_LIMITE });
      if (error) {
        console.error('Limite do frete não conferido.', error.message);
        return true;
      }
      return data !== false;
    },
  };
}

/** O cache na memória; com `arquivo`, lido ao ligar e gravado a cada mudança (o vencido sai ao gravar). */
export function criarCacheDoFrete(arquivo?: string, agora: () => number = Date.now): CacheDoFrete {
  let itens: Record<string, { valor: unknown; expiraEm: number }> = {};
  if (arquivo) {
    try {
      itens = JSON.parse(readFileSync(arquivo, 'utf8')) as typeof itens;
    } catch {
      itens = {}; // sem arquivo ainda (ou estragado): começa vazio
    }
  }
  return {
    ler(chave) {
      const item = Object.hasOwn(itens, chave) ? itens[chave] : undefined;
      return item && item.expiraEm > agora() ? item.valor : undefined;
    },
    gravar(chave, valor, validadeMs) {
      const t = agora();
      itens = Object.fromEntries(Object.entries(itens).filter(([, i]) => i.expiraEm > t));
      itens[chave] = { valor, expiraEm: t + validadeMs };
      if (!arquivo) return;
      try {
        mkdirSync(dirname(arquivo), { recursive: true });
        writeFileSync(`${arquivo}.tmp`, JSON.stringify(itens), 'utf8');
        renameSync(`${arquivo}.tmp`, arquivo);
      } catch (erro) {
        console.error('Não foi possível gravar o cache do frete.', erro instanceof Error ? erro.message : erro);
      }
    },
  };
}

/** O medidor do frete: o cliente do mapa, o cache e o limite por conta. */
export function criarMedidorDeDistancia(mapa: ClienteDeMapas, cache: CacheDoFrete, agora: () => number = Date.now, limite: LimiteDoFrete = criarLimiteNaMemoria(agora)): MedidorDeDistancia {
  /** Mais uma consulta nova desta conta cabe no limite? (Conta a consulta.) */
  const cabeNoLimite = async (conta: string | undefined) => !conta || (await limite.cabe(conta));

  /** O ponto do endereço no mapa (do cache ou do mapa); `null` = não encontrado. */
  async function ponto(e: Endereco, perto?: Ponto): Promise<Ponto | null> {
    const chave = `ponto:${chaveDoEnderecoDoFrete(e)}`;
    const guardado = await cache.ler(chave);
    if (guardado !== undefined) return guardado as Ponto | null;
    const achado = (await mapa.achar(textoParaOMapa(e), perto)) ?? (await mapa.achar(textoParaOMapa(e, false), perto));
    await cache.gravar(chave, achado, achado ? VALIDADE_DO_CACHE : VALIDADE_DO_NAO_ENCONTRADO);
    return achado;
  }

  return {
    async medir(origem, destino, opcoes = {}) {
      const chave = `ida:${chaveDoEnderecoDoFrete(origem)}>${chaveDoEnderecoDoFrete(destino)}`;
      const guardada = await cache.ler(chave);
      if (typeof guardada === 'number') return { km: guardada };
      if (guardada === null) return { motivo: 'sem-rota' };
      if (!(await cabeNoLimite(opcoes.limitarPor))) return { motivo: 'muitas-consultas' };
      try {
        const de = await ponto(origem);
        if (!de) return { motivo: 'falha' }; // a saída das entregas não está no mapa: o problema é da configuração
        const ate = await ponto(destino, de);
        if (!ate) return { motivo: 'nao-encontrado' };
        const metros = await mapa.medirIda(de, ate);
        const km = metros === null ? null : Math.round(metros / 100) / 10;
        await cache.gravar(chave, km, km === null ? VALIDADE_DO_NAO_ENCONTRADO : VALIDADE_DO_CACHE);
        return km === null ? { motivo: 'sem-rota' } : { km };
      } catch (erro) {
        console.error('Frete: o mapa não respondeu.', erro instanceof Error ? erro.message : erro);
        return { motivo: 'falha' };
      }
    },
  };
}

/**
 * O mapa das chaves do ambiente: o Google Maps (`GOOGLE_MAPS_CHAVE_DA_API`, desde 03/11/2026) quando houver; senão o
 * OpenRouteService (`ORS_API_KEY`); sem nenhuma, nenhum (o frete fica "A Combinar").
 */
export function clienteDeMapasDoAmbiente(ambiente: NodeJS.ProcessEnv = process.env): ClienteDeMapas | undefined {
  const google = ambiente.GOOGLE_MAPS_CHAVE_DA_API?.trim();
  if (google) return criarClienteGoogle(google);
  const ors = ambiente.ORS_API_KEY?.trim();
  if (ors) return criarClienteOrs(ors);
  console.log('Frete por distância desligado: falta GOOGLE_MAPS_CHAVE_DA_API. As entregas ficam com o frete a combinar.');
  return undefined;
}

/**
 * O medidor do dia a dia (um processo, um buffet: o Regra 3 do computador), com o mapa das chaves do ambiente; sem
 * elas, nenhum (o frete fica "A Combinar"). O cache fica na memória e no arquivo `arquivoDoCache`.
 */
export function medidorDoAmbiente(arquivoDoCache?: string): MedidorDeDistancia | undefined {
  const mapa = clienteDeMapasDoAmbiente();
  return mapa && criarMedidorDeDistancia(mapa, criarCacheDoFrete(arquivoDoCache));
}

/** Na API sem estado: um medidor por buffet, com o cache e o limite no banco, separados por buffet. */
export function medidoresNoBanco(cliente: SupabaseClient): ((buffetId: string) => MedidorDeDistancia) | undefined {
  const mapa = clienteDeMapasDoAmbiente();
  if (!mapa) return undefined;
  return (buffetId) => criarMedidorDeDistancia(mapa, cacheDoFreteNoBanco(cliente, buffetId), Date.now, limiteDoFreteNoBanco(cliente, buffetId));
}
