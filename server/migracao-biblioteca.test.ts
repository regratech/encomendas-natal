/**
 * A biblioteca dos modelos (12/11/2026): a migração `20261112120000_biblioteca-dos-modelos.sql` conferida pelo TEXTO (ela
 * só roda no Supabase, com a autorização da dona). A linha com o id do código, sem endereço, protegida como o Regra 3, que
 * pode rodar de novo sem repetir nada, sem mexer no que existe, e com o desfazer escrito.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BIBLIOTECA } from './buffets';

const sql = readFileSync(new URL('../supabase/migrations/20261112120000_biblioteca-dos-modelos.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');

describe('a migração da biblioteca dos modelos', () => {
  it('cria a linha com o id do código e a versão geral, sem repetir (pode rodar de novo)', () => {
    expect(codigo).toContain(`values ('${BIBLIOTECA}', 'Biblioteca Festa salva', 'ativo', 1)\non conflict (id) do nothing;`);
    expect(codigo).toContain(`values ('${BIBLIOTECA}', 0)\non conflict (buffet_id) do nothing;`);
    expect(codigo).toMatch(/if not exists \(select 1 from pg_constraint where conname = 'buffets_biblioteca_sempre_ativa'/);
    expect(codigo).toContain('drop trigger if exists biblioteca_protegida on public.buffets;');
    expect(codigo).toContain('drop trigger if exists biblioteca_sem_endereco on public.enderecos_dos_buffets;');
    expect(codigo).toContain('create or replace function public.proteger_a_biblioteca()');
  });

  it('nunca dá endereço nem membros à biblioteca e não mexe no que existe', () => {
    expect(codigo).not.toMatch(/insert into public\.enderecos_dos_buffets/);
    expect(codigo).not.toMatch(/membros_dos_buffets|administradores_da_plataforma/);
    expect(codigo).not.toMatch(/\bdelete\s+from|\btruncate\b|\brename\b|\bupdate\s+public\./i);
    // os únicos "drop" são os dos gatilhos, para recriar
    expect([...codigo.matchAll(/\bdrop\s+[^;]*/gi)].map((m) => m[0])).toEqual([
      'drop trigger if exists biblioteca_protegida on public.buffets',
      'drop trigger if exists biblioteca_sem_endereco on public.enderecos_dos_buffets',
    ]);
  });

  it('protege como o Regra 3: sempre ativa, a linha não sai nem muda, nunca ganha endereço', () => {
    expect(codigo).toContain(`check (id <> '${BIBLIOTECA}' or situacao = 'ativo')`);
    expect(codigo).toMatch(/before update or delete on public\.buffets\s+for each row execute function public\.proteger_a_biblioteca\(\)/);
    expect(codigo).toMatch(/before insert or update on public\.enderecos_dos_buffets\s+for each row execute function public\.proteger_a_biblioteca\(\)/);
    expect(codigo).toContain('new.nome is distinct from old.nome or new.situacao is distinct from old.situacao');
    expect(codigo).toMatch(/security invoker\s+set search_path = ''/);
    expect(codigo).toContain('revoke execute on function public.proteger_a_biblioteca() from public, anon, authenticated;');
  });

  it('o desfazer está escrito', () => {
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
    expect(sql).toContain(`delete from public.buffets where id = '${BIBLIOTECA}';`);
  });
});
