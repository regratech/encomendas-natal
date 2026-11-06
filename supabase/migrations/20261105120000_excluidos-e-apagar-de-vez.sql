-- Buffets excluídos (05/11/2026): a aba "Excluídos" do ADM do Regra 3. Precisa da F0 e da F4 aplicadas.
--
--  - `mudar_situacao_do_buffet`: marcar para exclusão passa a apagar em 3 dias (eram 30); o resto não muda;
--  - `acessos_da_plataforma.buffet_id` deixa de ter ligação obrigatória com `buffets` e vira texto: a auditoria da
--    plataforma fica guardada mesmo depois que o buffet é apagado de vez;
--  - `apagar_buffet_de_vez`: apaga, numa transação só, todas as linhas do buffet em exclusão (em toda tabela de
--    `public` com a coluna `buffet_id`, menos a auditoria) e por último a linha do buffet. Devolve quantas linhas
--    saíram de cada tabela. O Regra 3 e quem não está em exclusão são recusados.
--
-- Como as outras do projeto: RLS ligada sem política (as tabelas já estão assim), só o service_role executa.
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). O código anterior não usa nada daqui. Para limpar o banco:
--
--   begin;
--   drop function if exists public.apagar_buffet_de_vez(uuid);
--   -- voltar o prazo: recriar `mudar_situacao_do_buffet` da F4 (20261028130000_varios-buffets-f4.sql) com interval '30 days'
--   -- auditoria: só voltar se não houver id de buffet já apagado (senão a chave estrangeira falha)
--   alter table public.acessos_da_plataforma alter column buffet_id type uuid using buffet_id::uuid;
--   alter table public.acessos_da_plataforma add constraint acessos_da_plataforma_buffet_id_fkey foreign key (buffet_id) references public.buffets (id);
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- A auditoria sobrevive ao buffet: sem chave estrangeira, com o id guardado como texto

alter table public.acessos_da_plataforma drop constraint acessos_da_plataforma_buffet_id_fkey;
alter table public.acessos_da_plataforma alter column buffet_id type text using buffet_id::text;

-- ---------------------------------------------------------------------------------------------------------------------
-- Suspender ('suspenso'), reativar ('ativo'), marcar para exclusão ('em exclusao', apagar em 3 dias) e desfazer a
-- exclusão ('ativo'). O Regra 3 é recusado. Igual à da F4, só o prazo muda.

create or replace function public.mudar_situacao_do_buffet(p_buffet uuid, p_situacao text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'mudar_situacao_do_buffet: falta o buffet';
  end if;
  if p_buffet = '00000000-0000-4000-8000-000000000001' then
    raise exception 'mudar_situacao_do_buffet: o Regra 3 não muda de situação';
  end if;
  if p_situacao is null or p_situacao not in ('ativo', 'suspenso', 'em exclusao') then
    raise exception 'mudar_situacao_do_buffet: situação desconhecida %', p_situacao;
  end if;
  update public.buffets b
     set situacao = p_situacao,
         suspenso_em = case when p_situacao = 'suspenso' then now() else null end,
         apagar_em = case when p_situacao = 'em exclusao' then now() + interval '3 days' else null end
   where b.id = p_buffet;
  if not found then
    raise exception 'mudar_situacao_do_buffet: buffet desconhecido %', p_buffet;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Apagar um buffet em exclusão de vez: todas as tabelas com `buffet_id` (menos a auditoria), depois o buffet.

create function public.apagar_buffet_de_vez(p_buffet uuid)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_situacao text;
  v_tabela text;
  v_n bigint;
  v_apagadas jsonb := '{}'::jsonb;
begin
  if p_buffet is null then
    raise exception 'apagar_buffet_de_vez: falta o buffet';
  end if;
  if p_buffet = '00000000-0000-4000-8000-000000000001' then
    raise exception 'apagar_buffet_de_vez: o Regra 3 não se apaga';
  end if;
  -- trava a linha: ninguém desfaz a exclusão no meio da limpeza
  select situacao into v_situacao from public.buffets where id = p_buffet for update;
  if not found then
    raise exception 'apagar_buffet_de_vez: buffet desconhecido %', p_buffet;
  end if;
  if v_situacao <> 'em exclusao' then
    raise exception 'apagar_buffet_de_vez: o buffet não está em exclusão';
  end if;
  for v_tabela in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public'
       and c.column_name = 'buffet_id'
       and t.table_type = 'BASE TABLE'
       and c.table_name not in ('buffets', 'acessos_da_plataforma')
     order by c.table_name
  loop
    execute format('delete from public.%I where buffet_id = $1', v_tabela) using p_buffet;
    get diagnostics v_n = row_count;
    v_apagadas := v_apagadas || jsonb_build_object(v_tabela, v_n);
  end loop;
  delete from public.buffets where id = p_buffet;
  return v_apagadas::json;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Permissões: só o service_role

revoke execute on function public.apagar_buffet_de_vez(uuid) from public, anon, authenticated;
grant execute on function public.apagar_buffet_de_vez(uuid) to service_role;
