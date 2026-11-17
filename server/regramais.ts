/**
 * Regra+ parte 1 (17/11/2026): a ponte entre o Regra+ e as Encomendas. Quem entra no Regra+ é reconhecido aqui como
 * administrador da loja ligada ao buffet dele. Este arquivo guarda os vínculos (dono do Regra+ -> loja) e quem é
 * administradora da plataforma no Regra+ (migração `20261117120000_regramais-parte-1.sql`; só o service_role).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { BIBLIOTECA } from './buffets';

export const MENSAGEM_LOJA_JA_LIGADA = 'Esta loja já está ligada a outro buffet.';
export const MENSAGEM_LOJA_NAO_ENCONTRADA = 'Loja não encontrada.';
/** As respostas da ponte (`app.ts`) a quem chega do Regra+ com o token dele (textos provisórios, para a aprovação da dona). */
export const MENSAGEM_REGRAMAIS_SEM_SESSAO = 'Sua sessão do Regra+ terminou. Entre de novo.';
export const MENSAGEM_REGRAMAIS_SEM_VINCULO = 'Esta conta ainda não está ligada a uma loja de Encomendas. Fale com a Regra 3.';
export const MENSAGEM_REGRAMAIS_BLOQUEADO = 'A aba Encomendas está bloqueada para esta conta.';
export const MENSAGEM_REGRAMAIS_SEM_ABA = 'A aba Encomendas não está liberada para esta conta.';
export const MENSAGEM_REGRAMAIS_FORA_DO_AR = 'Não foi possível conferir o acesso agora. Tente de novo em instantes.';

export class ErroDeVinculo extends Error {}

export interface VinculoDoRegramais {
  donoId: string;
  buffetId: string;
}

export interface VinculosDoRegramais {
  /** A loja ligada ao dono (usuário do Regra+), se houver. */
  lojaDoDono(donoId: string): Promise<string | undefined>;
  listar(): Promise<VinculoDoRegramais[]>;
  /** Liga o dono a uma loja (ligar de novo troca a loja do mesmo dono). */
  ligar(donoId: string, buffetId: string): Promise<void>;
  desligar(donoId: string): Promise<void>;
  /** O usuário do Regra+ é administradora da plataforma? */
  ehAdministradora(usuarioId: string): Promise<boolean>;
}

export function criarVinculosNaMemoria(opcoes: { lojas?: Iterable<string>; administradoras?: Iterable<string> } = {}): VinculosDoRegramais {
  const lojas = new Set(opcoes.lojas ?? []);
  const administradoras = new Set(opcoes.administradoras ?? []);
  const porDono = new Map<string, string>();
  return {
    async lojaDoDono(donoId) {
      return porDono.get(donoId);
    },
    async listar() {
      return [...porDono].map(([donoId, buffetId]) => ({ donoId, buffetId }));
    },
    async ligar(donoId, buffetId) {
      if (buffetId === BIBLIOTECA || !lojas.has(buffetId)) throw new ErroDeVinculo(MENSAGEM_LOJA_NAO_ENCONTRADA);
      for (const [outro, loja] of porDono) if (loja === buffetId && outro !== donoId) throw new ErroDeVinculo(MENSAGEM_LOJA_JA_LIGADA);
      porDono.set(donoId, buffetId);
    },
    async desligar(donoId) {
      porDono.delete(donoId);
    },
    async ehAdministradora(usuarioId) {
      return administradoras.has(usuarioId);
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function criarVinculosSupabase(cliente: SupabaseClient): VinculosDoRegramais {
  const falha = (acao: string, erro: { message?: string }) => new Error(`${acao}: ${erro.message ?? 'erro desconhecido'}`);
  return {
    async lojaDoDono(donoId) {
      if (!UUID.test(donoId)) return undefined;
      const { data, error } = await cliente.from('vinculos_do_regramais').select('buffet_id').eq('regramais_dono_id', donoId).maybeSingle();
      if (error) throw falha('Vínculo do buffet', error);
      return (data as { buffet_id: string } | null)?.buffet_id;
    },
    async listar() {
      const lista: VinculoDoRegramais[] = [];
      // de 1000 em 1000 (o limite de linhas por resposta do Supabase)
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await cliente.from('vinculos_do_regramais').select('regramais_dono_id, buffet_id').order('regramais_dono_id').range(inicio, inicio + 999);
        if (error) throw falha('Vínculos dos buffets', error);
        const linhas = (data ?? []) as { regramais_dono_id: string; buffet_id: string }[];
        for (const l of linhas) lista.push({ donoId: l.regramais_dono_id, buffetId: l.buffet_id });
        if (linhas.length < 1000) return lista;
      }
    },
    async ligar(donoId, buffetId) {
      if (!UUID.test(donoId) || !UUID.test(buffetId) || buffetId === BIBLIOTECA) throw new ErroDeVinculo(MENSAGEM_LOJA_NAO_ENCONTRADA);
      const { error } = await cliente.from('vinculos_do_regramais').upsert({ regramais_dono_id: donoId, buffet_id: buffetId }, { onConflict: 'regramais_dono_id' });
      if (!error) return;
      const codigo = (error as { code?: string }).code;
      if (codigo === '23505') throw new ErroDeVinculo(MENSAGEM_LOJA_JA_LIGADA);
      if (codigo === '23503' || codigo === '23514') throw new ErroDeVinculo(MENSAGEM_LOJA_NAO_ENCONTRADA);
      throw falha('Ligar o buffet', error);
    },
    async desligar(donoId) {
      if (!UUID.test(donoId)) return;
      const { error } = await cliente.from('vinculos_do_regramais').delete().eq('regramais_dono_id', donoId);
      if (error) throw falha('Desligar o buffet', error);
    },
    async ehAdministradora(usuarioId) {
      if (!UUID.test(usuarioId)) return false;
      const { data, error } = await cliente.from('administradores_da_plataforma_no_regramais').select('regramais_usuario_id').eq('regramais_usuario_id', usuarioId).maybeSingle();
      if (error) throw falha('Administradoras da plataforma', error);
      return !!data;
    },
  };
}

export type PapelNaEquipeDoRegramais = 'dono' | 'admin_equipe' | 'editor' | 'leitura';

/** Quem é o usuário do Regra+ que chegou com o token, como o banco do Regra+ responde. */
export interface EntradaDoRegramais {
  usuarioId: string;
  email: string;
  donoId: string;
  papel: PapelNaEquipeDoRegramais;
  admin: boolean;
  temAba: boolean;
  bloqueado: string | null;
}

export interface ConferidorDoRegramais {
  /** `undefined` = o token não vale. Lança `ErroDoRegramaisForaDoAr` quando não conseguiu perguntar. */
  conferir(token: string): Promise<EntradaDoRegramais | undefined>;
}

export class ErroDoRegramaisForaDoAr extends Error {}

export function criarConferidorNaMemoria(porToken: Record<string, EntradaDoRegramais>): ConferidorDoRegramais {
  return {
    async conferir(token) {
      return Object.hasOwn(porToken, token) ? porToken[token] : undefined;
    },
  };
}

interface RespostaDaEntrada {
  usuario_id: string;
  email: string;
  dono_id: string;
  papel: PapelNaEquipeDoRegramais;
  admin: boolean;
  tem_aba: boolean;
  bloqueado: string | null;
}

const PAPEIS: readonly string[] = ['dono', 'admin_equipe', 'editor', 'leitura'];
const textoCheio = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function lerEntrada(corpo: unknown): EntradaDoRegramais | undefined {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return undefined;
  const c = corpo as Partial<Record<keyof RespostaDaEntrada, unknown>>;
  if (!textoCheio(c.usuario_id) || !textoCheio(c.dono_id) || !textoCheio(c.email)) return undefined;
  if (typeof c.papel !== 'string' || !PAPEIS.includes(c.papel)) return undefined;
  if (typeof c.admin !== 'boolean' || typeof c.tem_aba !== 'boolean') return undefined;
  if (c.bloqueado != null && typeof c.bloqueado !== 'string') return undefined;
  return { usuarioId: c.usuario_id, email: c.email, donoId: c.dono_id, papel: c.papel as PapelNaEquipeDoRegramais, admin: c.admin, temAba: c.tem_aba, bloqueado: c.bloqueado ?? null };
}

export function criarConferidorSupabase(config: { url: string; chavePublica: string }, buscar: typeof fetch = fetch): ConferidorDoRegramais {
  return {
    async conferir(token) {
      if (!token?.trim()) return undefined;
      let resposta: Response;
      try {
        resposta = await buscar(`${config.url}/rest/v1/rpc/minha_entrada_nas_encomendas`, {
          method: 'POST',
          headers: {
            apikey: config.chavePublica,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Profile': 'calendario',
            'Accept-Profile': 'calendario',
          },
          body: '{}',
          // Sem resposta em 5 s, o Regra+ conta como fora do ar (cai no catch abaixo).
          signal: AbortSignal.timeout(5000),
        });
      } catch {
        throw new ErroDoRegramaisForaDoAr('Regra+ fora do ar.');
      }
      if (resposta.status === 401 || resposta.status === 403) return undefined;
      if (!resposta.ok) throw new ErroDoRegramaisForaDoAr(`Regra+ respondeu ${resposta.status}.`);
      let corpo: unknown;
      try {
        corpo = await resposta.json();
      } catch {
        throw new ErroDoRegramaisForaDoAr('Resposta ilegível.');
      }
      if (corpo === null) return undefined;
      const entrada = lerEntrada(corpo);
      if (!entrada) throw new ErroDoRegramaisForaDoAr('Resposta inesperada.');
      return entrada;
    },
  };
}

/** Lê REGRAMAIS_SUPABASE_URL, REGRAMAIS_SUPABASE_CHAVE_PUBLICA e REGRAMAIS_ORIGENS (separadas por vírgula); sem as três, a ponte fica desligada. */
export function configuracaoDoRegramais(ambiente: NodeJS.ProcessEnv): { url: string; chavePublica: string; origens: string[] } | undefined {
  const url = ambiente.REGRAMAIS_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const chavePublica = ambiente.REGRAMAIS_SUPABASE_CHAVE_PUBLICA?.trim();
  const origens = (ambiente.REGRAMAIS_ORIGENS ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!url || !chavePublica || origens.length === 0) return undefined;
  return { url, chavePublica, origens };
}

export const papelNasEncomendas = (e: EntradaDoRegramais): 'adm' | 'leitura' => (e.papel === 'dono' || e.papel === 'admin_equipe' || e.papel === 'editor' ? 'adm' : 'leitura');
