-- Hospedagem na Vercel (16/10/2026): a API passa a não guardar nada na memória entre um pedido e outro. Cada chamada lê
-- do banco só as chaves de que precisa, roda as regras de sempre e grava só o que mudou, conferindo que ninguém mudou as
-- mesmas chaves no meio do caminho (versão por chave). O que ficava na memória do servidor (sessões encerradas, cache e
-- limite do frete, a versão que as telas perguntam) também vem para cá.
--
-- Só ACRESCENTA (tabelas, uma sequência e funções novas): nada do que existe muda, então pode ser aplicada com o
-- servidor de hoje ligado. As tabelas e funções existentes (`gravar_chave`, `colecoes`, `configuracoes`…) ficam iguais;
-- `gravar_chaves` chama a `gravar_chave` de sempre para cada chave, numa transação só.
--
-- Como as outras do projeto: RLS ligada sem política, nada para anon e authenticated, permissões dadas uma a uma ao
-- service_role (desde 28/04/2026 o Supabase não expõe sozinho as tabelas novas na API).

-- ---------------------------------------------------------------------------------------------------------------------
-- Versão de cada chave e a versão geral

create table public.versoes_das_chaves (
  chave text primary key,
  versao bigint not null default 0 check (versao >= 0),
  atualizado_em timestamptz not null default now()
);
comment on table public.versoes_das_chaves is
  'Encomendas de Natal: a versão de cada chave (sobe a cada gravação pela gravar_chaves). Sem linha = versão 0.';

-- A versão geral: muda a cada gravação; as telas perguntam (GET /api/versao) e releem quando muda. Uma sequência não
-- prende linha nenhuma (duas gravações de chaves diferentes não esperam uma pela outra).
create sequence public.versao_geral as bigint;
comment on sequence public.versao_geral is 'Encomendas de Natal: sobe a cada gravação (as telas releem quando muda).';

-- ---------------------------------------------------------------------------------------------------------------------
-- Ler várias chaves de uma vez, todas na mesma fotografia do banco
--
-- Devolve { "geral": n, "versoes": { chave: n }, "valores": { chave: "<texto JSON>" },
--           "colecoes": { chave: { "tabela": "...", "total": n, "linhas": [[id, ordem, "<texto JSON>"], ...] } } }
-- Os registros voltam como texto (o `json` guardado, exatamente como foi gravado). STABLE: todas as leituras da função
-- usam a mesma fotografia, então a versão lida é a dos dados lidos.

create function public.ler_chaves(p_chaves text[])
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_colecoes json := '{}'::json;
  v_marca record;
  v_linhas json;
  v_partes text[] := array[]::text[];
begin
  for v_marca in
    select c.chave, c.tabela, c.total from public.colecoes c where c.chave = any (p_chaves) order by c.chave
  loop
    execute format(
      'select coalesce(json_agg(json_build_array(t.id, t.ordem, t.dados::text) order by t.ordem, t.id), ''[]''::json) from public.%I t',
      v_marca.tabela
    ) into v_linhas;
    v_partes := v_partes || format('%s:%s', to_json(v_marca.chave)::text,
      json_build_object('tabela', v_marca.tabela, 'total', v_marca.total, 'linhas', v_linhas)::text);
  end loop;
  if array_length(v_partes, 1) > 0 then
    v_colecoes := ('{' || array_to_string(v_partes, ',') || '}')::json;
  end if;
  return json_build_object(
    'geral', (select s.last_value from public.versao_geral s),
    'versoes', (select coalesce(json_object_agg(v.chave, v.versao), '{}'::json) from public.versoes_das_chaves v where v.chave = any (p_chaves)),
    'valores', (select coalesce(json_object_agg(c.chave, coalesce(c.valor::text, 'null')), '{}'::json) from public.configuracoes c where c.chave = any (p_chaves)),
    'colecoes', v_colecoes
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Gravar várias chaves numa transação só, conferindo as versões
--
-- p_mudancas: [ <a mesma mudança da gravar_chave>, ... ]
-- p_versoes:  { chave: versão que o servidor leu, ... } (TODAS as chaves que a chamada leu ou gravou; sem linha = 0)
-- Primeiro prende as linhas de versão em ordem alfabética (duas gravações nunca se travam uma à outra); se alguma versão
-- mudou desde a leitura, não grava nada e devolve { "conflito": [chaves] } (o servidor lê de novo e refaz a chamada).
-- Senão grava cada mudança pela gravar_chave, sobe a versão das chaves gravadas e a versão geral e devolve
-- { "geral": n, "versoes": { chave: n } }. Um erro da gravar_chave (contagem diferente) desfaz tudo.

create function public.gravar_chaves(p_mudancas json, p_versoes json)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_chaves text[];
  v_gravadas text[];
  v_conflito text[];
  v_mudanca json;
  v_geral bigint;
  v_novas json;
begin
  select coalesce(array_agg(k order by k), array[]::text[]) into v_chaves from json_object_keys(coalesce(p_versoes, '{}'::json)) k;
  select coalesce(array_agg(distinct m ->> 'chave'), array[]::text[]) into v_gravadas from json_array_elements(coalesce(p_mudancas, '[]'::json)) m;
  if exists (select 1 from unnest(v_gravadas) g where g is null or not (g = any (v_chaves))) then
    raise exception 'gravar_chaves: toda chave gravada precisa da versão lida';
  end if;

  insert into public.versoes_das_chaves (chave, versao)
  select k, 0 from unnest(v_chaves) k order by k
  on conflict (chave) do nothing;
  perform 1 from public.versoes_das_chaves v where v.chave = any (v_chaves) order by v.chave for update;

  select coalesce(array_agg(v.chave order by v.chave), array[]::text[]) into v_conflito
  from public.versoes_das_chaves v
  where v.chave = any (v_chaves) and v.versao <> (p_versoes ->> v.chave)::bigint;
  if array_length(v_conflito, 1) > 0 then
    return json_build_object('conflito', to_json(v_conflito));
  end if;

  if array_length(v_gravadas, 1) is null then
    return json_build_object('geral', (select s.last_value from public.versao_geral s), 'versoes', '{}'::json);
  end if;

  for v_mudanca in select m from json_array_elements(p_mudancas) m loop
    perform public.gravar_chave(v_mudanca);
  end loop;

  update public.versoes_das_chaves v set versao = v.versao + 1, atualizado_em = now() where v.chave = any (v_gravadas);
  v_geral := nextval('public.versao_geral');
  select coalesce(json_object_agg(v.chave, v.versao), '{}'::json) into v_novas from public.versoes_das_chaves v where v.chave = any (v_gravadas);
  return json_build_object('geral', v_geral, 'versoes', v_novas);
end;
$$;

-- Um arquivo (foto, vídeo, comprovante, logo) mudou no bucket sem nenhuma chave de dados junto: as telas releem.
create function public.subir_versao_geral()
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select nextval('public.versao_geral');
$$;

create function public.versao_geral()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select s.last_value from public.versao_geral s;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Resultados calculados guardados (a vitrine: o preço de cada produto sai dos insumos, das receitas e dos preparos).
-- Valem enquanto as versões das chaves de onde saíram forem as mesmas (e por pouco tempo, por segurança).

create table public.lembrancas (
  nome text primary key,
  versoes jsonb not null,
  valor jsonb not null,
  atualizado_em timestamptz not null default now()
);
comment on table public.lembrancas is
  'Encomendas de Natal: resultados calculados (a vitrine) com as versões das chaves de onde saíram.';

-- ---------------------------------------------------------------------------------------------------------------------
-- Sessões: as encerradas (sair) até o token de acesso vencer, e a marca de cada usuário (desde quando as sessões valem,
-- até quando vale a marca "acabou de conectar o Google")

create table public.sessoes_encerradas (
  sessao_id text primary key,
  ate timestamptz not null
);
create index sessoes_encerradas_ate_idx on public.sessoes_encerradas (ate);
comment on table public.sessoes_encerradas is
  'Encomendas de Natal: sessões do Supabase Auth encerradas (sair) até o token de acesso vencer.';

create table public.marcas_dos_usuarios (
  usuario_id text primary key,
  -- segundos (como o `iat` do token): uma sessão que começou antes não vale mais (senha nova, conta desativada)
  valido_desde bigint,
  google_conectado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
comment on table public.marcas_dos_usuarios is
  'Encomendas de Natal: desde quando as sessões de cada usuário valem e a marca de Google recém-conectado.';

create function public.conferir_sessoes(p_sessoes text[], p_usuarios text[])
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select json_build_object(
    'encerradas', (select coalesce(json_agg(e.sessao_id), '[]'::json) from public.sessoes_encerradas e where e.sessao_id = any (p_sessoes) and e.ate > now()),
    'marcas', (select coalesce(json_object_agg(m.usuario_id, json_build_object(
                 'validoDesde', m.valido_desde,
                 'google', m.google_conectado_ate is not null and m.google_conectado_ate > now())), '{}'::json)
               from public.marcas_dos_usuarios m where m.usuario_id = any (p_usuarios))
  );
$$;

create function public.encerrar_sessao(p_sessao text, p_ate timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.sessoes_encerradas where ate <= now();
  insert into public.sessoes_encerradas (sessao_id, ate) values (p_sessao, p_ate)
  on conflict (sessao_id) do update set ate = greatest(public.sessoes_encerradas.ate, excluded.ate);
$$;

create function public.marcar_usuario(p_usuario text, p_valido_desde bigint, p_google_ate timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.marcas_dos_usuarios as m (usuario_id, valido_desde, google_conectado_ate, atualizado_em)
  values (p_usuario, p_valido_desde, p_google_ate, now())
  on conflict (usuario_id) do update set
    valido_desde = greatest(m.valido_desde, excluded.valido_desde),
    google_conectado_ate = coalesce(excluded.google_conectado_ate, m.google_conectado_ate),
    atualizado_em = now();
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Frete: o cache das respostas do mapa e o limite de consultas novas por conta

create table public.cache_do_frete (
  chave text primary key,
  valor jsonb,
  expira_em timestamptz not null
);
create index cache_do_frete_expira_em_idx on public.cache_do_frete (expira_em);
comment on table public.cache_do_frete is 'Encomendas de Natal: endereços achados e distâncias do mapa (com validade).';

create table public.consultas_do_frete (
  id bigint generated always as identity primary key,
  conta text not null,
  em timestamptz not null default now()
);
create index consultas_do_frete_conta_em_idx on public.consultas_do_frete (conta, em);
comment on table public.consultas_do_frete is 'Encomendas de Natal: consultas novas ao mapa por conta (limite por janela).';

-- Mais uma consulta nova desta conta cabe no limite? Se cabe, já conta. Uma conta por vez (trava pela conta).
create function public.registrar_consulta_do_frete(p_conta text, p_limite integer, p_janela_ms integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inicio timestamptz := now() - make_interval(secs => p_janela_ms / 1000.0);
begin
  perform pg_advisory_xact_lock(hashtext('consultas_do_frete:' || p_conta));
  delete from public.consultas_do_frete where em < v_inicio;
  if (select count(*) from public.consultas_do_frete where conta = p_conta and em >= v_inicio) >= p_limite then
    return false;
  end if;
  insert into public.consultas_do_frete (conta) values (p_conta);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Permissões: só o service_role

do $$
declare
  v_tabela text;
  v_funcao text;
begin
  foreach v_tabela in array array['versoes_das_chaves', 'lembrancas', 'sessoes_encerradas', 'marcas_dos_usuarios', 'cache_do_frete', 'consultas_do_frete'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabela);
    execute format('grant select, insert, update, delete on table public.%I to service_role', v_tabela);
  end loop;
  revoke all on sequence public.versao_geral from public, anon, authenticated;
  grant usage, select on sequence public.versao_geral to service_role;
  foreach v_funcao in array array[
    'public.ler_chaves(text[])', 'public.gravar_chaves(json, json)', 'public.subir_versao_geral()', 'public.versao_geral()',
    'public.conferir_sessoes(text[], text[])', 'public.encerrar_sessao(text, timestamptz)',
    'public.marcar_usuario(text, bigint, timestamptz)', 'public.registrar_consulta_do_frete(text, integer, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
