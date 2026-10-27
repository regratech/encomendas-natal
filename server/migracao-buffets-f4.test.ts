/**
 * Vários buffets, F4 (28/10/2026): a migração `20261028130000_varios-buffets-f4.sql` conferida pelo TEXTO. Só acrescenta;
 * a situação 'em exclusao' sempre com a data de apagar; o Regra 3 nunca sai de 'ativo' (no próprio banco); as duas
 * funções recusam buffet vazio e o Regra 3, só o service_role executa; o servidor chama exatamente o que ela cria.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGRA_3 } from './buffets';

const sql = readFileSync(new URL('../supabase/migrations/20261028130000_varios-buffets-f4.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');
const servidor = readFileSync(new URL('./buffets.ts', import.meta.url), 'utf8') + readFileSync(new URL('./plataforma.ts', import.meta.url), 'utf8');

describe('a migração da F4 (Outros buffets)', () => {
  it('só acrescenta (troca só a regra da situação), e o "desfazer" está escrito', () => {
    expect([...codigo.matchAll(/\bdrop\s+[^;]*/gi)].map((m) => m[0])).toEqual(['drop constraint buffets_situacao_check']);
    expect(codigo).not.toMatch(/create or replace|\brename\b|\btruncate\b|delete from/i);
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
  });

  it('a situação: ativo, suspenso, em exclusão (com a data de apagar); o Regra 3 sempre ativo', () => {
    expect(codigo).toContain("check (situacao in ('ativo', 'suspenso', 'em exclusao'))");
    expect(codigo).toContain("check ((situacao = 'em exclusao') = (apagar_em is not null))");
    expect(codigo).toContain(`check (id <> '${REGRA_3}' or situacao = 'ativo')`);
    expect(codigo).toContain("apagar_em = case when p_situacao = 'em exclusao' then now() + interval '30 days' else null end");
  });

  it('as funções recusam o buffet vazio (e a de situação, o Regra 3); só o service_role executa', () => {
    for (const nome of ['criar_buffet', 'mudar_situacao_do_buffet']) {
      const corpo = new RegExp(`create function public\\.${nome}\\([\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`).exec(codigo)?.[1] ?? '';
      expect(corpo, nome).toMatch(/^\s*begin\s+if p_buffet is null then\s+raise exception/);
      expect(codigo, nome).toMatch(new RegExp(`create function public\\.${nome}\\([^)]*\\)\\s*returns void\\s*language plpgsql\\s*security invoker\\s*set search_path = ''`));
    }
    expect(codigo).toContain(`if p_buffet = '${REGRA_3}' then`);
    expect(codigo).toContain("array['public.criar_buffet(uuid, text, text)', 'public.mudar_situacao_do_buffet(uuid, text)']");
    expect(codigo).toContain("'revoke execute on function %s from public, anon, authenticated'");
  });

  it('o servidor chama as funções com os nomes dos parâmetros da migração', () => {
    expect(codigo).toContain('create function public.criar_buffet(p_buffet uuid, p_nome text, p_subdominio text)');
    expect(servidor).toContain("rpc('criar_buffet', { p_buffet: novo.id, p_nome: novo.nome, p_subdominio: novo.subdominio })");
    expect(codigo).toContain('create function public.mudar_situacao_do_buffet(p_buffet uuid, p_situacao text)');
    expect(servidor).toContain("rpc('mudar_situacao_do_buffet', { p_buffet: id, p_situacao: situacao })");
    // o registro dos acessos: a tabela da F0, com as colunas que o servidor grava
    expect(servidor).toContain(".from('acessos_da_plataforma')");
    expect(servidor).toContain('insert({ usuario_id: a.usuarioId, email: a.email, buffet_id: a.buffetId, acao: a.acao, detalhes: a.detalhes ?? null })');
  });
});
