/**
 * Buffets excluídos (05/11/2026): a migração `20261105120000_excluidos-e-apagar-de-vez.sql` conferida pelo TEXTO.
 * Prazo de 3 dias, auditoria sem ligação obrigatória com o buffet, e a função que apaga um buffet em exclusão de vez
 * (recusa o vazio, o Regra 3 e quem não está em exclusão; só o service_role executa).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGRA_3 } from './buffets';

const sql = readFileSync(new URL('../supabase/migrations/20261105120000_excluidos-e-apagar-de-vez.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');
const corpoDeApagar = /create function public\.apagar_buffet_de_vez\([\s\S]*?as \$\$([\s\S]*?)\$\$;/.exec(codigo)?.[1] ?? '';

describe('a migração dos Excluídos', () => {
  it('troca só o prazo, a ligação da auditoria e cria a função; o desfazer está escrito', () => {
    expect(codigo).toContain('create or replace function public.mudar_situacao_do_buffet(p_buffet uuid, p_situacao text)');
    expect(codigo).toContain("now() + interval '3 days'");
    expect(codigo).not.toContain("interval '30 days'");
    expect([...codigo.matchAll(/\bdrop\s+[^;]*/gi)].map((m) => m[0])).toEqual(['drop constraint acessos_da_plataforma_buffet_id_fkey']);
    expect(codigo).toContain('alter column buffet_id type text using buffet_id::text');
    expect(codigo).not.toMatch(/truncate|\brename\b/i);
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
  });

  it('a função de apagar recusa o vazio, o Regra 3 e quem não está em exclusão', () => {
    expect(corpoDeApagar).toMatch(/\bbegin\s+if p_buffet is null then\s+raise exception/);
    expect(corpoDeApagar).toContain(`if p_buffet = '${REGRA_3}' then`);
    expect(corpoDeApagar).toContain('for update');
    expect(corpoDeApagar).toContain("<> 'em exclusao'");
    expect(codigo).toMatch(/create function public\.apagar_buffet_de_vez\(p_buffet uuid\)\s*returns json\s*language plpgsql\s*security invoker\s*set search_path = ''/);
  });

  it('apaga em todas as tabelas com buffet_id, menos a auditoria, e a linha do buffet por último', () => {
    expect(corpoDeApagar).toContain('information_schema.columns');
    expect(corpoDeApagar).toContain("column_name = 'buffet_id'");
    expect(corpoDeApagar).toContain("table_type = 'BASE TABLE'");
    expect(corpoDeApagar).toContain("not in ('buffets', 'acessos_da_plataforma')");
    expect(corpoDeApagar).toContain("format('delete from public.%I where buffet_id = $1', ");
    const apagados = corpoDeApagar.split('\n').filter((l) => l.includes('delete from'));
    expect(apagados.at(-1)?.trim()).toBe('delete from public.buffets where id = p_buffet;');
  });

  it('só o service_role executa', () => {
    expect(codigo).toContain('revoke execute on function public.apagar_buffet_de_vez(uuid) from public, anon, authenticated');
    expect(codigo).toContain('grant execute on function public.apagar_buffet_de_vez(uuid) to service_role');
  });
});
