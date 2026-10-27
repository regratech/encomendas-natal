-- Vários buffets, fase F1 (27/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`):
-- contas e sessões POR BUFFET. Só ACRESCENTA (o M2, que contrai o que a F0 deixou, é outro passo).
--
-- Resposta 2 da dona: os buffets são totalmente separados; o mesmo e-mail em dois buffets são DUAS contas, cada uma com
-- a sua senha. O Supabase Auth aceita um usuário por e-mail no projeto inteiro, então:
--  - `membros_dos_buffets` liga cada usuário do Auth a UM buffet (`usuario_id` é a chave: um usuário, um buffet), com o
--    e-mail DE VERDADE, o papel e o cadastro (`conta_id`). O servidor tira o papel e o cadastro daqui (não mais de
--    `app_metadata`) e só aceita a sessão no buffet da participação, com ela ativa;
--  - no Regra 3 o e-mail do usuário no Auth continua sendo o e-mail de verdade (NADA muda para quem já usa: os mesmos
--    logins, as mesmas senhas, ninguém sai, o Google igual); nos outros buffets o servidor cria o usuário do Auth com um
--    e-mail interno que nunca recebe nada (`<resumo>@contas.encomendas.invalid`) e guarda o de verdade aqui;
--  - `administradores_da_plataforma`: quem administra a plataforma (a dona). Nunca `app_metadata` e nunca uma tabela que
--    o usuário grava: só o servidor (service_role) lê; ninguém grava pela API.
--
-- As participações de hoje: todo usuário do Auth com papel em `app_metadata` vira participante do Regra 3 com o mesmo
-- papel e cadastro (a conta bloqueada entra como inativa). O servidor novo também aceita, só no Regra 3, um usuário sem
-- participação pelo `app_metadata` de sempre (os que o código antigo criar entre esta migração e a publicação).
--
-- Como as outras do projeto: RLS ligada sem política, nada para anon e authenticated, permissões dadas uma a uma ao
-- service_role.
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). O código que está no ar hoje (F0) não usa nada daqui: voltar o código basta. Para limpar o banco
-- (só depois de voltar o código; as contas do Regra 3 continuam as mesmas, nada se perde; as contas criadas em OUTROS
-- buffets ficariam sem participação e sem acesso, e por isso não há nenhuma antes do M2):
--
--   begin;
--   drop function if exists public.gravar_membro_do_buffet(uuid, uuid, text, text, text, boolean);
--   drop table if exists public.administradores_da_plataforma;
--   drop table if exists public.membros_dos_buffets;
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- As participações: um usuário do Auth em um buffet

create table public.membros_dos_buffets (
  -- um usuário do Auth é de UM buffet só (a chave); apagar o usuário do Auth apaga a participação
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  buffet_id uuid not null references public.buffets (id),
  -- o e-mail de verdade, normalizado (minúsculo, sem espaços nas pontas)
  email text not null check (email = lower(btrim(email)) and email like '_%@_%'),
  papel text not null check (papel in ('adm', 'cozinha', 'entregador', 'cliente')),
  -- a conta do cliente ou a conta da equipe (o administrador não tem)
  conta_id text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- um e-mail é UMA conta dentro do buffet (em outro buffet, é outra conta)
create unique index membros_dos_buffets_buffet_id_email_unico on public.membros_dos_buffets (buffet_id, email);
-- um cadastro tem um acesso só, por buffet e papel
create unique index membros_dos_buffets_buffet_id_papel_conta_id_unico on public.membros_dos_buffets (buffet_id, papel, conta_id) where conta_id is not null;
comment on table public.membros_dos_buffets is 'Encomendas de Natal: a participação de cada usuário do Auth em um buffet (e-mail de verdade, papel, cadastro).';

-- ---------------------------------------------------------------------------------------------------------------------
-- A administração da plataforma (a dona): só o servidor lê

create table public.administradores_da_plataforma (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);
comment on table public.administradores_da_plataforma is 'Encomendas de Natal: quem administra a plataforma (cria e entra nos buffets). Só o servidor lê.';

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['membros_dos_buffets', 'administradores_da_plataforma'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    -- também do service_role: as permissões dele vêm a seguir, uma a uma (sem as que o padrão do projeto daria)
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', v_tabela);
  end loop;
end;
$$;
grant select, insert, update, delete on table public.membros_dos_buffets to service_role;
-- a lista da plataforma o servidor só LÊ; incluir alguém é à mão, no painel do Supabase (com autorização da dona)
grant select on table public.administradores_da_plataforma to service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- As participações de hoje: os usuários com papel em `app_metadata` são do Regra 3 (o único buffet até aqui)

insert into public.membros_dos_buffets (usuario_id, buffet_id, email, papel, conta_id, ativo)
select
  u.id,
  '00000000-0000-4000-8000-000000000001',
  lower(btrim(u.email)),
  u.raw_app_meta_data ->> 'papel',
  nullif(btrim(u.raw_app_meta_data ->> 'conta_id'), ''),
  (u.banned_until is null or u.banned_until <= now())
from auth.users u
where u.raw_app_meta_data ->> 'papel' in ('adm', 'cozinha', 'entregador', 'cliente')
  and u.email is not null
  and lower(btrim(u.email)) like '_%@_%'
  and u.deleted_at is null
on conflict do nothing;

-- A administradora da plataforma: o administrador do Regra 3 de hoje (a dona; só há um usuário com papel 'adm')
insert into public.administradores_da_plataforma (usuario_id)
select u.id
from auth.users u
where u.raw_app_meta_data ->> 'papel' = 'adm'
  and u.deleted_at is null
on conflict do nothing;

-- ---------------------------------------------------------------------------------------------------------------------
-- Gravar uma participação: cria ou atualiza, NUNCA leva o usuário de um buffet para outro

create function public.gravar_membro_do_buffet(p_buffet uuid, p_usuario uuid, p_email text, p_papel text, p_conta text, p_ativo boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_linhas integer;
begin
  if p_buffet is null then
    raise exception 'gravar_membro_do_buffet: falta o buffet';
  end if;
  if p_usuario is null then
    raise exception 'gravar_membro_do_buffet: falta o usuário';
  end if;
  insert into public.membros_dos_buffets as m (usuario_id, buffet_id, email, papel, conta_id, ativo)
  values (p_usuario, p_buffet, lower(btrim(p_email)), p_papel, nullif(btrim(p_conta), ''), coalesce(p_ativo, true))
  on conflict (usuario_id) do update
    set email = excluded.email,
        papel = excluded.papel,
        conta_id = excluded.conta_id,
        ativo = excluded.ativo,
        atualizado_em = now()
    where m.buffet_id = p_buffet;
  get diagnostics v_linhas = row_count;
  if v_linhas = 0 then
    raise exception 'gravar_membro_do_buffet: o usuário é de outro buffet';
  end if;
end;
$$;

revoke execute on function public.gravar_membro_do_buffet(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.gravar_membro_do_buffet(uuid, uuid, text, text, text, boolean) to service_role;
