/**
 * Vários buffets, F1: a migração `20261027180000_varios-buffets-f1.sql` conferida pelo TEXTO (não há Postgres nos
 * testes; o ensaio é no Supabase local): só acrescenta, as duas tabelas novas com RLS e só o service_role, as
 * participações de hoje criadas a partir de `auth.users` (papel e cadastro de `app_metadata`, no Regra 3), a
 * administradora da plataforma a partir do administrador de hoje, e a função de gravar que recusa buffet vazio e nunca
 * troca o buffet de um usuário. O servidor chama exatamente o que a migração cria.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAPEIS } from './autenticacao';
import { REGRA_3 } from './buffets';

const sql = readFileSync(new URL('../supabase/migrations/20261027180000_varios-buffets-f1.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');
const servidor = readFileSync(new URL('./membros.ts', import.meta.url), 'utf8');
const semEspacos = (s: string) => s.replace(/\s+/g, ' ').trim();
/** `'adm', 'cozinha'` → `['adm', 'cozinha']` (em ordem alfabética). */
const papeisDe = (lista: string | undefined) => (lista ?? '').split(',').map((p) => p.trim().replace(/'/g, '')).sort();

describe('a migração dos vários buffets (F1)', () => {
  it('só acrescenta, e o "desfazer" está escrito', () => {
    expect(codigo).not.toMatch(/\bdrop\s/i);
    expect(codigo).not.toMatch(/create or replace/i);
    expect(codigo).not.toMatch(/\brename\b/i);
    expect(codigo).not.toMatch(/alter column/i);
    expect(codigo).not.toMatch(/\bupdate\s+public\.(?!membros_dos_buffets)/i);
    expect(codigo).not.toMatch(/\b(update|delete from|insert into)\s+auth\./i); // auth.users só é lido
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
    expect(sql).toContain('drop table if exists public.membros_dos_buffets');
    expect(sql).toContain('drop table if exists public.administradores_da_plataforma');
  });

  it('membros_dos_buffets: um usuário do Auth em um buffet só, um e-mail por buffet, os papéis do servidor', () => {
    const tabela = /create table public\.membros_dos_buffets \(([\s\S]*?)\n\);/.exec(codigo)?.[1] ?? '';
    expect(tabela).toMatch(/usuario_id uuid primary key references auth\.users \(id\) on delete cascade/);
    expect(tabela).toMatch(/buffet_id uuid not null references public\.buffets \(id\)/);
    expect(tabela).toMatch(/email text not null check \(email = lower\(btrim\(email\)\)/);
    // os mesmos papéis do servidor
    expect(papeisDe(/check \(papel in \(([^)]*)\)\)/.exec(tabela)?.[1])).toEqual([...PAPEIS].sort());
    expect(tabela).toMatch(/ativo boolean not null default true/);
    expect(codigo).toContain('create unique index membros_dos_buffets_buffet_id_email_unico on public.membros_dos_buffets (buffet_id, email);');
    expect(codigo).toMatch(/create unique index \w+ on public\.membros_dos_buffets \(buffet_id, papel, conta_id\) where conta_id is not null/);
  });

  it('administradores_da_plataforma: tabela própria (não app_metadata), só leitura para o servidor', () => {
    expect(codigo).toMatch(/create table public\.administradores_da_plataforma \(\s*usuario_id uuid primary key references auth\.users \(id\) on delete cascade/);
    expect(codigo).toContain('grant select on table public.administradores_da_plataforma to service_role;');
    expect(codigo).not.toMatch(/grant [^;]*(insert|update|delete)[^;]*administradores_da_plataforma/);
  });

  it('RLS ligada, nada para anon e authenticated, o service_role com as permissões uma a uma', () => {
    const laco = /foreach v_tabela in array array\[([\s\S]*?)\] loop([\s\S]*?)end loop;/.exec(codigo);
    expect(laco?.[1]).toContain("'membros_dos_buffets'");
    expect(laco?.[1]).toContain("'administradores_da_plataforma'");
    expect(laco?.[2]).toContain("'alter table public.%I enable row level security'");
    expect(laco?.[2]).toContain("'revoke all on table public.%I from public, anon, authenticated, service_role'");
    expect(codigo).toContain('grant select, insert, update, delete on table public.membros_dos_buffets to service_role;');
    expect(codigo).not.toMatch(/\bto (anon|authenticated|public)\b/);
    expect(codigo).not.toMatch(/create policy/i);
  });

  it('as participações de hoje: todo usuário com papel em app_metadata vira do Regra 3, com o papel, o cadastro e o bloqueio', () => {
    const preenchimento = semEspacos(/insert into public\.membros_dos_buffets \(usuario_id, buffet_id, email, papel, conta_id, ativo\)([\s\S]*?);/.exec(codigo)?.[1] ?? '');
    expect(preenchimento).toContain(`select u.id, '${REGRA_3}', lower(btrim(u.email)), u.raw_app_meta_data ->> 'papel', nullif(btrim(u.raw_app_meta_data ->> 'conta_id'), ''), (u.banned_until is null or u.banned_until <= now())`);
    expect(preenchimento).toContain('from auth.users u');
    expect(papeisDe(/where u\.raw_app_meta_data ->> 'papel' in \(([^)]*)\)/.exec(preenchimento)?.[1])).toEqual([...PAPEIS].sort());
    expect(preenchimento).toContain('and u.deleted_at is null');
    // repetir a migração (ou um conflito qualquer) não falha nem troca nada
    expect(preenchimento).toMatch(/on conflict do nothing$/);
    // só o app_metadata (o servidor grava); nunca o user_metadata, que a própria pessoa muda
    expect(codigo).not.toContain('raw_user_meta_data');
  });

  it('a administradora da plataforma: o administrador de hoje (papel adm)', () => {
    const plataforma = semEspacos(/insert into public\.administradores_da_plataforma \(usuario_id\)([\s\S]*?);/.exec(codigo)?.[1] ?? '');
    expect(plataforma).toBe("select u.id from auth.users u where u.raw_app_meta_data ->> 'papel' = 'adm' and u.deleted_at is null on conflict do nothing");
  });

  it('gravar_membro_do_buffet recusa buffet vazio, nunca leva o usuário a outro buffet e só o service_role executa', () => {
    const funcao = /create function public\.gravar_membro_do_buffet\(([\s\S]*?)\)\s*returns([\s\S]*?)as \$\$([\s\S]*?)\$\$;/.exec(codigo);
    expect(funcao).not.toBeNull();
    const [, parametros, cabecalho, corpo] = funcao!;
    expect(semEspacos(parametros)).toBe('p_buffet uuid, p_usuario uuid, p_email text, p_papel text, p_conta text, p_ativo boolean');
    expect(cabecalho).toContain('security invoker');
    expect(cabecalho).toContain("set search_path = ''");
    expect(corpo).toMatch(/^\s*declare[\s\S]*?begin\s+if p_buffet is null then\s+raise exception 'gravar_membro_do_buffet: falta o buffet'/);
    expect(corpo).toContain('on conflict (usuario_id) do update');
    expect(corpo).toMatch(/where m\.buffet_id = p_buffet;/);
    expect(corpo).toMatch(/if v_linhas = 0 then\s+raise exception 'gravar_membro_do_buffet: o usuário é de outro buffet'/);
    expect(codigo).toContain('revoke execute on function public.gravar_membro_do_buffet(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;');
    expect(codigo).toContain('grant execute on function public.gravar_membro_do_buffet(uuid, uuid, text, text, text, boolean) to service_role;');
  });

  it('o servidor usa os nomes da migração (tabelas, colunas e a função com os mesmos parâmetros)', () => {
    expect(servidor).toContain("from('membros_dos_buffets')");
    expect(servidor).toContain("from('administradores_da_plataforma')");
    expect(servidor).toContain("rpc('gravar_membro_do_buffet'");
    for (const p of ['p_buffet', 'p_usuario', 'p_email', 'p_papel', 'p_conta', 'p_ativo']) expect(servidor).toContain(`${p}:`);
    for (const coluna of ['buffet_id', 'usuario_id', 'email', 'papel', 'conta_id', 'ativo']) expect(codigo).toMatch(new RegExp(`\\b${coluna}\\b`));
  });
});
