/**
 * Regra+ parte 1 (17/11/2026): a ponte entre o Regra+ e as Encomendas. Quem entra no Regra+ é reconhecido aqui como
 * administrador da loja ligada ao buffet dele. Este arquivo guarda os vínculos (dono do Regra+ -> loja) e quem é
 * administradora da plataforma no Regra+ (migração `20261117120000_regramais-parte-1.sql`; só o service_role).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { BIBLIOTECA } from './buffets';

export const MENSAGEM_LOJA_JA_LIGADA = 'Esta loja já está ligada a outro buffet do Regra+.';
export const MENSAGEM_LOJA_NAO_ENCONTRADA = 'Loja não encontrada.';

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
      if (error) throw falha('Vínculo do Regra+', error);
      return (data as { buffet_id: string } | null)?.buffet_id;
    },
    async listar() {
      const lista: VinculoDoRegramais[] = [];
      // de 1000 em 1000 (o limite de linhas por resposta do Supabase)
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await cliente.from('vinculos_do_regramais').select('regramais_dono_id, buffet_id').order('regramais_dono_id').range(inicio, inicio + 999);
        if (error) throw falha('Vínculos do Regra+', error);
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
      throw falha('Ligar o buffet do Regra+', error);
    },
    async desligar(donoId) {
      if (!UUID.test(donoId)) return;
      const { error } = await cliente.from('vinculos_do_regramais').delete().eq('regramais_dono_id', donoId);
      if (error) throw falha('Desligar o buffet do Regra+', error);
    },
    async ehAdministradora(usuarioId) {
      if (!UUID.test(usuarioId)) return false;
      const { data, error } = await cliente.from('administradores_da_plataforma_no_regramais').select('regramais_usuario_id').eq('regramais_usuario_id', usuarioId).maybeSingle();
      if (error) throw falha('Administradoras do Regra+', error);
      return !!data;
    },
  };
}
