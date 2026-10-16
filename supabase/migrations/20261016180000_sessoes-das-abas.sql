-- Encomendas de Natal: as sessões de cada aba (16/10/2026).
--
-- No mesmo navegador a dona abre ao mesmo tempo várias contas (de entregador, da cozinha, o administrador e o cliente),
-- uma por aba, e nenhuma tira a outra. O navegador guarda, para cada aba e tipo, um cookie com um código sorteado e
-- curto; os tokens do Supabase Auth ficam AQUI, pelo resumo SHA-256 do código (o código em si nunca é guardado).
-- A renovação do token troca os tokens só se a versão ainda é a lida (dois pedidos ao mesmo tempo não perdem a troca).
-- Só o servidor (service_role) lê e grava: RLS ligada e nenhuma política.

create table public.sessoes_das_abas (
  -- o resumo SHA-256 (hex) do código do cookie
  chave text primary key,
  tipo text not null check (tipo in ('adm', 'entregador', 'cozinha', 'cliente')),
  token_de_acesso text not null,
  token_de_renovacao text not null,
  versao integer not null default 1,
  -- "Lembrar de Mim": a aba que passa a usar a mesma sessão grava o cookie do mesmo jeito
  lembrar boolean not null default true,
  expira_em timestamptz not null,
  criada_em timestamptz not null default now()
);
create index sessoes_das_abas_expira_em_idx on public.sessoes_das_abas (expira_em);
comment on table public.sessoes_das_abas is
  'Encomendas de Natal: os tokens das sessões de cada aba do navegador, pelo resumo do código do cookie (com validade).';

-- As sessões ainda no prazo, pelos resumos.
create function public.ler_sessoes_das_abas(p_chaves text[])
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
    'chave', s.chave, 'tipo', s.tipo, 'token_de_acesso', s.token_de_acesso, 'token_de_renovacao', s.token_de_renovacao,
    'versao', s.versao, 'lembrar', s.lembrar, 'expira_em', s.expira_em)), '[]'::json)
  from public.sessoes_das_abas s
  where s.chave = any (p_chaves) and s.expira_em > now();
$$;

-- Uma sessão nova (as vencidas saem na mesma hora).
create function public.guardar_sessao_da_aba(
  p_chave text, p_tipo text, p_token_de_acesso text, p_token_de_renovacao text, p_lembrar boolean, p_expira_em timestamptz
)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.sessoes_das_abas where expira_em <= now();
  insert into public.sessoes_das_abas (chave, tipo, token_de_acesso, token_de_renovacao, lembrar, expira_em)
  values (p_chave, p_tipo, p_token_de_acesso, p_token_de_renovacao, p_lembrar, p_expira_em)
  on conflict (chave) do update set
    tipo = excluded.tipo,
    token_de_acesso = excluded.token_de_acesso,
    token_de_renovacao = excluded.token_de_renovacao,
    versao = 1,
    lembrar = excluded.lembrar,
    expira_em = excluded.expira_em,
    criada_em = now();
$$;

-- A renovação: troca os tokens só se ninguém trocou antes (a versão confere). `true`: trocou.
create function public.trocar_tokens_da_aba(p_chave text, p_versao integer, p_token_de_acesso text, p_token_de_renovacao text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.sessoes_das_abas
     set token_de_acesso = p_token_de_acesso, token_de_renovacao = p_token_de_renovacao, versao = versao + 1
   where chave = p_chave and versao = p_versao and expira_em > now();
  return found;
end;
$$;

-- Sair: a sessão sai (e as vencidas também).
create function public.apagar_sessao_da_aba(p_chave text)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.sessoes_das_abas where chave = p_chave or expira_em <= now();
$$;

-- Permissões: só o service_role
alter table public.sessoes_das_abas enable row level security;
revoke all on table public.sessoes_das_abas from public, anon, authenticated;
grant select, insert, update, delete on table public.sessoes_das_abas to service_role;

do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array[
    'public.ler_sessoes_das_abas(text[])',
    'public.guardar_sessao_da_aba(text, text, text, text, boolean, timestamptz)',
    'public.trocar_tokens_da_aba(text, integer, text, text)',
    'public.apagar_sessao_da_aba(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
