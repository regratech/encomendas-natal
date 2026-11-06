/**
 * O nome e o link (06/11/2026): a migração `20261106120000_nome-e-link-do-buffet.sql` conferida pelo TEXTO. Os
 * endereços 'antigo' com a data (5 dias), um ativo por buffet, a troca numa função só (recusa o vazio, o Regra 3 e o
 * endereço de outro buffet), a criação tirando o antigo vencido, só o service_role executa, e pode rodar de novo.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS, REGRA_3 } from './buffets';

const sql = readFileSync(new URL('../supabase/migrations/20261106120000_nome-e-link-do-buffet.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');
const corpo = (funcao: string) => new RegExp(`create or replace function public\\.${funcao}\\([\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`).exec(codigo)?.[1] ?? '';

describe('a migração do nome e do link', () => {
  it("'antigo' com a data, um ativo por buffet; pode rodar de novo; o desfazer está escrito", () => {
    expect(codigo).toContain("check (situacao in ('ativo', 'antigo'))");
    expect(codigo).toContain("check ((situacao = 'antigo') = (valido_ate is not null))");
    expect(codigo).toContain("create unique index if not exists enderecos_dos_buffets_um_ativo_por_buffet on public.enderecos_dos_buffets (buffet_id) where situacao = 'ativo'");
    // cada "add constraint" vem depois do "drop constraint if exists" do mesmo nome
    for (const [, nome] of codigo.matchAll(/add constraint (\w+)/g)) expect(codigo.indexOf(`drop constraint if exists ${nome}`)).toBeGreaterThan(-1);
    expect(codigo).not.toMatch(/\bcreate function\b|truncate|\brename\b|drop table/i);
    // a conferência de mais de um ativo por buffet vem antes do índice, e o select para conferir está no comentário
    const conferencia = codigo.indexOf('having count(*) > 1');
    expect(conferencia).toBeGreaterThan(-1);
    expect(conferencia).toBeLessThan(codigo.indexOf('create unique index'));
    expect(codigo).toContain("raise exception 'nome-e-link: estes buffets têm mais de um endereço ativo");
    expect(sql).toMatch(/--\s+select buffet_id, array_agg\(subdominio\) from public\.enderecos_dos_buffets/);
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
  });

  it(`a troca: o de hoje vira antigo por ${PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS} dias; recusa o vazio, o Regra 3 e o endereço de outro buffet`, () => {
    const troca = corpo('mudar_endereco_do_buffet');
    expect(troca).toMatch(/\bbegin\s+if p_buffet is null then\s+raise exception/);
    expect(troca).toContain(`if p_buffet = '${REGRA_3}' then`);
    expect(troca).toContain('for update');
    expect(troca).toContain(`now() + interval '${PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS} days'`);
    expect(troca).toContain('if found and v_dono <> p_buffet then');
    expect(troca).toContain("delete from public.enderecos_dos_buffets where situacao = 'antigo' and valido_ate <= now();");
    // o de hoje vira antigo antes de o novo virar ativo
    expect(troca.indexOf("set situacao = 'antigo'")).toBeLessThan(troca.indexOf("set situacao = 'ativo'"));
    expect(codigo).toMatch(/create or replace function public\.mudar_endereco_do_buffet\(p_buffet uuid, p_subdominio text\)\s*returns void\s*language plpgsql\s*security invoker\s*set search_path = ''/);
  });

  it('a criação tira o antigo vencido do mesmo nome antes de gravar o endereço', () => {
    const criar = corpo('criar_buffet');
    expect(criar.indexOf("situacao = 'antigo' and valido_ate <= now()")).toBeGreaterThan(-1);
    expect(criar.indexOf("situacao = 'antigo' and valido_ate <= now()")).toBeLessThan(criar.indexOf('insert into public.enderecos_dos_buffets'));
  });

  it('só o service_role executa', () => {
    expect(codigo).toContain("array['public.mudar_endereco_do_buffet(uuid, text)', 'public.criar_buffet(uuid, text, text)']");
    expect(codigo).toContain("revoke execute on function %s from public, anon, authenticated");
    expect(codigo).toContain("grant execute on function %s to service_role");
  });
});
