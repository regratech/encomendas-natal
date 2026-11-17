-- Regra+ parte 1 (17/11/2026): quem entra no Regra+ é reconhecido aqui como administrador da loja ligada ao seu buffet.
--
--  - `vinculos_do_regramais`: liga o dono (usuário do Regra+) a UMA loja daqui; uma loja só tem um dono ligado;
--    a biblioteca dos modelos nunca é ligada;
--  - `administradores_da_plataforma_no_regramais`: quem, no Regra+, é administradora da plataforma (a dona).
--
-- As duas com RLS ligada e sem políticas; só o service_role (o servidor) lê e grava. Rodar à mão, uma vez.
--
-- DESFAZER:
--   drop table if exists public.vinculos_do_regramais;
--   drop table if exists public.administradores_da_plataforma_no_regramais;

create table public.vinculos_do_regramais (
  regramais_dono_id uuid primary key,
  buffet_id uuid not null unique references public.buffets (id) on delete cascade,
  criado_em timestamptz not null default now(),
  constraint vinculos_do_regramais_sem_biblioteca check (buffet_id <> '00000000-0000-4000-8000-000000000002')
);
comment on table public.vinculos_do_regramais is 'Regra+: o dono (usuário do Regra+) e a loja daqui que ele administra. Só o servidor lê.';

create table public.administradores_da_plataforma_no_regramais (
  regramais_usuario_id uuid primary key,
  email text not null,
  criado_em timestamptz not null default now()
);
comment on table public.administradores_da_plataforma_no_regramais is 'Regra+: quem é administradora da plataforma no Regra+. Só o servidor lê.';

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['vinculos_do_regramais', 'administradores_da_plataforma_no_regramais'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', v_tabela);
  end loop;
end;
$$;

grant select, insert, update, delete on table public.vinculos_do_regramais to service_role;
grant select on table public.administradores_da_plataforma_no_regramais to service_role;

-- Para a dona se incluir como administradora da plataforma (rodar à mão, com o id dela no Regra+):
--   insert into administradores_da_plataforma_no_regramais (regramais_usuario_id, email) values ('<id dela no Regra+>', '<e-mail>');
