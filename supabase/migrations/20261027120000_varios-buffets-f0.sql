-- Vários buffets, fase F0 (27/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`):
-- o banco passa a saber de qual buffet é cada linha, com o Regra 3 como buffet nº 1. Passo "M1" (expandir): SÓ ACRESCENTA.
--
--  - tabelas novas: `buffets`, `enderecos_dos_buffets`, `acessos_da_plataforma` (o registro de auditoria dos acessos da
--    administradora da plataforma; é escrito numa fase seguinte) e `versoes_gerais` (a versão geral de cada buffet);
--  - o Regra 3 entra com um id FIXO (`00000000-0000-4000-8000-000000000001`) e o subdomínio `regra3`;
--  - toda tabela de dados ganha `buffet_id uuid not null default <Regra 3>` (as linhas de hoje ficam todas do Regra 3,
--    sem reescrever a tabela) e os únicos POR BUFFET, AO LADO dos de hoje (as chaves e os únicos antigos ficam: o código
--    que está no ar continua funcionando igual);
--  - funções novas (sobrecargas com `p_buffet` no começo) que RECUSAM buffet vazio e filtram toda leitura, gravação,
--    contagem e remoção pelo buffet. As funções antigas ficam como estão (o código que está no ar usa elas).
--
-- NÃO cria um segundo buffet: enquanto as chaves antigas (`id`, `chave`, `nome`, `numero`…) forem únicas na tabela
-- inteira, um segundo buffet com os mesmos ids seria recusado pelo banco. O passo "M2" (contrair, uma semana depois de
-- conferido) tira os padrões de `buffet_id`, as chaves e os únicos antigos e as funções antigas; só depois dele entra o
-- segundo buffet.
--
-- Fica de fora de propósito: `sessoes_encerradas` e `marcas_dos_usuarios` (chaves são ids do Supabase Auth, únicos no
-- projeto inteiro: não se misturam entre buffets) e as regras de troca de endereço (resposta 3 da dona pendente: por
-- enquanto só existe a situação 'ativo').
--
-- Como as outras do projeto: RLS ligada sem política, nada para anon e authenticated, permissões dadas uma a uma ao
-- service_role.
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback), se for preciso ANTES do M2 — o código antigo volta a funcionar sem isto, então só rode depois de
-- voltar o código antigo e só se quiser limpar o banco (os dados de hoje continuam nas mesmas tabelas, nada se perde):
--
--   begin;
--   -- as funções novas (as antigas ficam)
--   drop function if exists public.ler_chaves(uuid, text[]);
--   drop function if exists public.gravar_chave(uuid, json);
--   drop function if exists public.gravar_chaves(uuid, json, json);
--   drop function if exists public.subir_versao_geral(uuid);
--   drop function if exists public.versao_geral(uuid);
--   drop function if exists public.proximo_numero(uuid, text, integer);
--   drop function if exists public.garantir_ultimo_numero(uuid, text, integer);
--   drop function if exists public.ler_sessoes_das_abas(uuid, text[]);
--   drop function if exists public.guardar_sessao_da_aba(uuid, text, text, text, text, boolean, timestamptz);
--   drop function if exists public.trocar_tokens_da_aba(uuid, text, integer, text, text);
--   drop function if exists public.apagar_sessao_da_aba(uuid, text);
--   drop function if exists public.registrar_consulta_do_frete(uuid, text, integer, integer);
--   -- a sequência antiga não ficou para trás (as funções novas também a sobem), nada a acertar
--   -- as colunas e os únicos por buffet (os únicos saem junto com a coluna)
--   do $$ declare t text; begin
--     foreach t in array array['pedidos','produtos','embalagens','fornecedores','contas','receitas','insumos','preparos',
--       'movimentacoes','veiculos','itens_da_lista_de_compras','tarefas_de_producao','equipe','equipe_da_cozinha',
--       'entregadores','notificacoes','conjuntos_de_cores','colecao_de_teste','planos_de_evento',
--       'responsaveis_das_etapas','configuracoes','colecoes','contadores','versoes_das_chaves','lembrancas',
--       'cache_do_frete','consultas_do_frete','sessoes_das_abas','documentos'] loop
--       execute format('alter table public.%I drop column if exists buffet_id cascade', t);
--     end loop; end $$;
--   drop table if exists public.versoes_gerais, public.acessos_da_plataforma, public.enderecos_dos_buffets, public.buffets;
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- Os buffets e os endereços

create table public.buffets (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) > 0),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'suspenso')),
  -- o primeiro número de pedido deste buffet (o contador nunca fica abaixo dele)
  primeiro_numero_do_pedido integer not null default 1 check (primeiro_numero_do_pedido >= 1),
  criado_em timestamptz not null default now()
);
comment on table public.buffets is 'Encomendas de Natal: os buffets da plataforma (o Regra 3 é o nº 1, com id fixo).';

create table public.enderecos_dos_buffets (
  -- o nome antes do domínio principal (regra3.<dominio>): minúsculas, números e hífen, 3 a 40
  subdominio text primary key check (subdominio ~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$'),
  buffet_id uuid not null references public.buffets (id),
  -- por enquanto só 'ativo' (as regras de troca de endereço esperam a resposta 3 da dona)
  situacao text not null default 'ativo' check (situacao in ('ativo')),
  valido_ate timestamptz,
  criado_em timestamptz not null default now()
);
create index enderecos_dos_buffets_buffet_id_idx on public.enderecos_dos_buffets (buffet_id);
comment on table public.enderecos_dos_buffets is 'Encomendas de Natal: o subdomínio de cada buffet (o servidor descobre o buffet pelo endereço).';

-- Quem da plataforma entrou nos dados de qual buffet, e quando (resposta 6 da dona: a administradora da plataforma vê
-- os dados de todos os buffets e cada acesso fica registrado). A escrita vem numa fase seguinte (F4).
create table public.acessos_da_plataforma (
  id bigint generated always as identity primary key,
  usuario_id text not null,
  email text,
  buffet_id uuid not null references public.buffets (id),
  acao text not null,
  detalhes jsonb,
  em timestamptz not null default now()
);
create index acessos_da_plataforma_buffet_id_em_idx on public.acessos_da_plataforma (buffet_id, em);
create index acessos_da_plataforma_usuario_id_em_idx on public.acessos_da_plataforma (usuario_id, em);
comment on table public.acessos_da_plataforma is 'Encomendas de Natal: auditoria dos acessos da administradora da plataforma aos dados de cada buffet.';

-- O Regra 3: id fixo (o código conhece), o piso de sempre dos números dos pedidos (5400) e o subdomínio `regra3`.
insert into public.buffets (id, nome, situacao, primeiro_numero_do_pedido)
values ('00000000-0000-4000-8000-000000000001', 'Regra 3', 'ativo', 5400);
insert into public.enderecos_dos_buffets (subdominio, buffet_id, situacao)
values ('regra3', '00000000-0000-4000-8000-000000000001', 'ativo');

-- ---------------------------------------------------------------------------------------------------------------------
-- `buffet_id` em toda tabela de dados (padrão = Regra 3: as linhas de hoje e as que o código antigo gravar) e o único
-- por buffet ao lado da chave de hoje. `add column ... default <constante>` não reescreve a tabela.

do $$
declare
  v_tabela text;
begin
  -- as coleções (uma linha por registro; `id` é a chave de hoje)
  foreach v_tabela in array array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'planos_de_evento', 'responsaveis_das_etapas'
  ] loop
    execute format(
      'alter table public.%I add column buffet_id uuid not null default %L references public.buffets (id)',
      v_tabela, '00000000-0000-4000-8000-000000000001'
    );
    execute format('create unique index %I on public.%I (buffet_id, id)', v_tabela || '_buffet_id_id_unico', v_tabela);
  end loop;

  -- as outras tabelas com dados de um buffet (cada uma com a sua chave de hoje)
  foreach v_tabela in array array[
    'configuracoes', 'colecoes', 'contadores', 'versoes_das_chaves', 'lembrancas', 'cache_do_frete', 'consultas_do_frete',
    'sessoes_das_abas', 'documentos'
  ] loop
    execute format(
      'alter table public.%I add column buffet_id uuid not null default %L references public.buffets (id)',
      v_tabela, '00000000-0000-4000-8000-000000000001'
    );
  end loop;
end;
$$;

create unique index configuracoes_buffet_id_chave_unico on public.configuracoes (buffet_id, chave);
create unique index colecoes_buffet_id_chave_unico on public.colecoes (buffet_id, chave);
create unique index colecoes_buffet_id_tabela_unico on public.colecoes (buffet_id, tabela);
create unique index contadores_buffet_id_nome_unico on public.contadores (buffet_id, nome);
create unique index versoes_das_chaves_buffet_id_chave_unico on public.versoes_das_chaves (buffet_id, chave);
create unique index lembrancas_buffet_id_nome_unico on public.lembrancas (buffet_id, nome);
create unique index cache_do_frete_buffet_id_chave_unico on public.cache_do_frete (buffet_id, chave);
create index consultas_do_frete_buffet_id_conta_em_idx on public.consultas_do_frete (buffet_id, conta, em);
create unique index sessoes_das_abas_buffet_id_chave_unico on public.sessoes_das_abas (buffet_id, chave);
create unique index documentos_buffet_id_chave_unico on public.documentos (buffet_id, chave);

-- os números que nunca se repetem passam a nunca se repetir DENTRO do buffet (adiados, como os de hoje)
alter table public.pedidos
  add constraint pedidos_buffet_numero_unico unique (buffet_id, numero) deferrable initially deferred;
alter table public.movimentacoes
  add constraint movimentacoes_buffet_chave_da_operacao_unica unique (buffet_id, chave_da_operacao) deferrable initially deferred;
create index pedidos_buffet_id_criado_em_idx on public.pedidos (buffet_id, criado_em);

-- ---------------------------------------------------------------------------------------------------------------------
-- A versão geral de cada buffet (as telas perguntam e releem quando muda). O Regra 3 começa do número de hoje.

create table public.versoes_gerais (
  buffet_id uuid primary key references public.buffets (id),
  versao bigint not null default 0 check (versao >= 0),
  atualizado_em timestamptz not null default now()
);
comment on table public.versoes_gerais is 'Encomendas de Natal: a versão geral de cada buffet (sobe a cada gravação dele).';

insert into public.versoes_gerais (buffet_id, versao)
select '00000000-0000-4000-8000-000000000001', coalesce((select s.last_value from public.versao_geral s), 0);

-- ---------------------------------------------------------------------------------------------------------------------
-- RLS e permissões das tabelas novas: só o service_role

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['buffets', 'enderecos_dos_buffets', 'acessos_da_plataforma', 'versoes_gerais'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabela);
    execute format('grant select, insert, update, delete on table public.%I to service_role', v_tabela);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Gravar uma chave DE UM BUFFET numa transação só (a mesma mudança da `gravar_chave(json)`; tudo filtrado pelo buffet).

create function public.gravar_chave(p_buffet uuid, p_mudanca json)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_tabelas constant text[] := array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'planos_de_evento', 'responsaveis_das_etapas'
  ];
  v_operacao text := p_mudanca ->> 'operacao';
  v_chave text := p_mudanca ->> 'chave';
  v_tabela text := p_mudanca ->> 'tabela';
  v_anterior text;
  v_total integer;
  v_contagem integer;
begin
  if p_buffet is null then
    raise exception 'gravar_chave: falta o buffet';
  end if;
  if v_chave is null or v_chave = '' then
    raise exception 'gravar_chave: falta a chave';
  end if;

  select c.tabela into v_anterior from public.colecoes c where c.buffet_id = p_buffet and c.chave = v_chave for update;

  if v_operacao in ('valor', 'apagar') then
    if v_anterior is not null then
      execute format('delete from public.%I where buffet_id = $1', v_anterior) using p_buffet;
      delete from public.colecoes c where c.buffet_id = p_buffet and c.chave = v_chave;
    end if;
    if v_operacao = 'valor' then
      insert into public.configuracoes (buffet_id, chave, valor, atualizado_em)
      values (p_buffet, v_chave, (p_mudanca ->> 'valor')::json, now())
      on conflict (buffet_id, chave) do update set valor = excluded.valor, atualizado_em = excluded.atualizado_em;
    else
      delete from public.configuracoes c where c.buffet_id = p_buffet and c.chave = v_chave;
    end if;
    return;
  end if;

  if v_operacao is distinct from 'colecao' then
    raise exception 'gravar_chave: operação desconhecida %', v_operacao;
  end if;
  if v_tabela is null or not (v_tabela = any (c_tabelas)) then
    raise exception 'gravar_chave: tabela desconhecida %', v_tabela;
  end if;
  if v_anterior is not null and v_anterior <> v_tabela then
    raise exception 'gravar_chave: a chave % é da tabela %', v_chave, v_anterior;
  end if;
  v_total := (p_mudanca ->> 'total')::integer;
  if v_total is null or v_total < 0 then
    raise exception 'gravar_chave: total inválido';
  end if;

  delete from public.configuracoes c where c.buffet_id = p_buffet and c.chave = v_chave;

  if coalesce((p_mudanca ->> 'completa')::boolean, false) then
    execute format(
      'delete from public.%I t where t.buffet_id = $2 and not exists (select 1 from json_array_elements($1) l where l ->> ''id'' = t.id)',
      v_tabela
    ) using coalesce(p_mudanca -> 'gravar', '[]'::json), p_buffet;
  else
    execute format(
      'delete from public.%I t where t.buffet_id = $2 and t.id in (select json_array_elements_text($1))',
      v_tabela
    ) using coalesce(p_mudanca -> 'apagar', '[]'::json), p_buffet;
  end if;

  execute format(
    'insert into public.%I (buffet_id, id, ordem, dados, atualizado_em)
       select $2, l.id, l.ordem, l.dados::json, now()
       from json_to_recordset($1) as l(id text, ordem integer, dados text)
     on conflict (buffet_id, id) do update
       set ordem = excluded.ordem, dados = excluded.dados, atualizado_em = excluded.atualizado_em',
    v_tabela
  ) using coalesce(p_mudanca -> 'gravar', '[]'::json), p_buffet;

  execute format(
    'update public.%I t set ordem = o.ordem
       from json_to_recordset($1) as o(id text, ordem integer)
      where t.buffet_id = $2 and t.id = o.id and t.ordem is distinct from o.ordem',
    v_tabela
  ) using coalesce(p_mudanca -> 'ordens', '[]'::json), p_buffet;

  insert into public.colecoes (buffet_id, chave, tabela, total, atualizado_em)
  values (p_buffet, v_chave, v_tabela, v_total, now())
  on conflict (buffet_id, chave) do update set total = excluded.total, atualizado_em = excluded.atualizado_em;

  execute format('select count(*) from public.%I where buffet_id = $1', v_tabela) into v_contagem using p_buffet;
  if v_contagem <> v_total then
    raise exception 'gravar_chave: contagem diferente em % (% linhas, esperadas %)', v_tabela, v_contagem, v_total
      using errcode = 'ENC01', hint = 'contagem-diferente';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Ler várias chaves DE UM BUFFET de uma vez, na mesma fotografia (a mesma resposta da `ler_chaves(text[])`; a versão
-- geral é a do buffet).

create function public.ler_chaves(p_buffet uuid, p_chaves text[])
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
  if p_buffet is null then
    raise exception 'ler_chaves: falta o buffet';
  end if;
  for v_marca in
    select c.chave, c.tabela, c.total from public.colecoes c where c.buffet_id = p_buffet and c.chave = any (p_chaves) order by c.chave
  loop
    execute format(
      'select coalesce(json_agg(json_build_array(t.id, t.ordem, t.dados::text) order by t.ordem, t.id), ''[]''::json) from public.%I t where t.buffet_id = $1',
      v_marca.tabela
    ) into v_linhas using p_buffet;
    v_partes := v_partes || format('%s:%s', to_json(v_marca.chave)::text,
      json_build_object('tabela', v_marca.tabela, 'total', v_marca.total, 'linhas', v_linhas)::text);
  end loop;
  if array_length(v_partes, 1) > 0 then
    v_colecoes := ('{' || array_to_string(v_partes, ',') || '}')::json;
  end if;
  return json_build_object(
    'geral', (select coalesce(max(g.versao), 0) from public.versoes_gerais g where g.buffet_id = p_buffet),
    'versoes', (select coalesce(json_object_agg(v.chave, v.versao), '{}'::json) from public.versoes_das_chaves v where v.buffet_id = p_buffet and v.chave = any (p_chaves)),
    'valores', (select coalesce(json_object_agg(c.chave, coalesce(c.valor::text, 'null')), '{}'::json) from public.configuracoes c where c.buffet_id = p_buffet and c.chave = any (p_chaves)),
    'colecoes', v_colecoes
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- A versão geral de um buffet: sobe (gravação, arquivo novo) e é lida pelas telas. A sequência antiga `versao_geral`
-- também sobe a cada gravação: se o código antigo voltar (rollback), as telas dele continuam vendo as mudanças.

create function public.subir_versao_geral(p_buffet uuid)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_versao bigint;
begin
  if p_buffet is null then
    raise exception 'subir_versao_geral: falta o buffet';
  end if;
  insert into public.versoes_gerais as g (buffet_id, versao, atualizado_em)
  values (p_buffet, 1, now())
  on conflict (buffet_id) do update set versao = g.versao + 1, atualizado_em = now()
  returning g.versao into v_versao;
  perform nextval('public.versao_geral');
  return v_versao;
end;
$$;

create function public.versao_geral(p_buffet uuid)
returns bigint
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'versao_geral: falta o buffet';
  end if;
  return (select coalesce(max(g.versao), 0) from public.versoes_gerais g where g.buffet_id = p_buffet);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Gravar várias chaves DE UM BUFFET numa transação só, conferindo as versões das chaves DELE (como a
-- `gravar_chaves(json, json)`).

create function public.gravar_chaves(p_buffet uuid, p_mudancas json, p_versoes json)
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
  if p_buffet is null then
    raise exception 'gravar_chaves: falta o buffet';
  end if;
  select coalesce(array_agg(k order by k), array[]::text[]) into v_chaves from json_object_keys(coalesce(p_versoes, '{}'::json)) k;
  select coalesce(array_agg(distinct m ->> 'chave'), array[]::text[]) into v_gravadas from json_array_elements(coalesce(p_mudancas, '[]'::json)) m;
  if exists (select 1 from unnest(v_gravadas) g where g is null or not (g = any (v_chaves))) then
    raise exception 'gravar_chaves: toda chave gravada precisa da versão lida';
  end if;

  insert into public.versoes_das_chaves (buffet_id, chave, versao)
  select p_buffet, k, 0 from unnest(v_chaves) k order by k
  on conflict (buffet_id, chave) do nothing;
  perform 1 from public.versoes_das_chaves v where v.buffet_id = p_buffet and v.chave = any (v_chaves) order by v.chave for update;

  select coalesce(array_agg(v.chave order by v.chave), array[]::text[]) into v_conflito
  from public.versoes_das_chaves v
  where v.buffet_id = p_buffet and v.chave = any (v_chaves) and v.versao <> (p_versoes ->> v.chave)::bigint;
  if array_length(v_conflito, 1) > 0 then
    return json_build_object('conflito', to_json(v_conflito));
  end if;

  if array_length(v_gravadas, 1) is null then
    return json_build_object('geral', public.versao_geral(p_buffet), 'versoes', '{}'::json);
  end if;

  for v_mudanca in select m from json_array_elements(p_mudancas) m loop
    perform public.gravar_chave(p_buffet, v_mudanca);
  end loop;

  update public.versoes_das_chaves v set versao = v.versao + 1, atualizado_em = now()
  where v.buffet_id = p_buffet and v.chave = any (v_gravadas);
  v_geral := public.subir_versao_geral(p_buffet);
  select coalesce(json_object_agg(v.chave, v.versao), '{}'::json) into v_novas
  from public.versoes_das_chaves v where v.buffet_id = p_buffet and v.chave = any (v_gravadas);
  return json_build_object('geral', v_geral, 'versoes', v_novas);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Os números dos pedidos POR BUFFET: o maior entre o último + 1 e `p_minimo`, e nunca abaixo do primeiro número do
-- buffet (5400 no Regra 3, que continua do contador de hoje: a linha 'pedidos' de hoje é dele).

create function public.proximo_numero(p_buffet uuid, p_contador text, p_minimo integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_piso integer;
  v_ultimo integer;
begin
  if p_buffet is null then
    raise exception 'proximo_numero: falta o buffet';
  end if;
  select b.primeiro_numero_do_pedido into v_piso from public.buffets b where b.id = p_buffet;
  if v_piso is null then
    raise exception 'proximo_numero: buffet desconhecido %', p_buffet;
  end if;
  insert into public.contadores as c (buffet_id, nome, ultimo, atualizado_em)
  values (p_buffet, p_contador, greatest(coalesce(p_minimo, 0), v_piso), now())
  on conflict (buffet_id, nome) do update
    set ultimo = greatest(c.ultimo + 1, excluded.ultimo), atualizado_em = now()
  returning c.ultimo into v_ultimo;
  return v_ultimo;
end;
$$;

create function public.garantir_ultimo_numero(p_buffet uuid, p_contador text, p_ultimo integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ultimo integer;
begin
  if p_buffet is null then
    raise exception 'garantir_ultimo_numero: falta o buffet';
  end if;
  insert into public.contadores as c (buffet_id, nome, ultimo, atualizado_em)
  values (p_buffet, p_contador, greatest(coalesce(p_ultimo, 0), 0), now())
  on conflict (buffet_id, nome) do update
    set ultimo = greatest(c.ultimo, excluded.ultimo), atualizado_em = now()
  returning c.ultimo into v_ultimo;
  return v_ultimo;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- As sessões das abas POR BUFFET (o cookie é o mesmo de hoje; as sessões de hoje são todas do Regra 3).

create function public.ler_sessoes_das_abas(p_buffet uuid, p_chaves text[])
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'ler_sessoes_das_abas: falta o buffet';
  end if;
  return (
    select coalesce(json_agg(json_build_object(
      'chave', s.chave, 'tipo', s.tipo, 'token_de_acesso', s.token_de_acesso, 'token_de_renovacao', s.token_de_renovacao,
      'versao', s.versao, 'lembrar', s.lembrar, 'expira_em', s.expira_em)), '[]'::json)
    from public.sessoes_das_abas s
    where s.buffet_id = p_buffet and s.chave = any (p_chaves) and s.expira_em > now()
  );
end;
$$;

create function public.guardar_sessao_da_aba(
  p_buffet uuid, p_chave text, p_tipo text, p_token_de_acesso text, p_token_de_renovacao text, p_lembrar boolean, p_expira_em timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'guardar_sessao_da_aba: falta o buffet';
  end if;
  delete from public.sessoes_das_abas s where s.buffet_id = p_buffet and s.expira_em <= now();
  insert into public.sessoes_das_abas (buffet_id, chave, tipo, token_de_acesso, token_de_renovacao, lembrar, expira_em)
  values (p_buffet, p_chave, p_tipo, p_token_de_acesso, p_token_de_renovacao, p_lembrar, p_expira_em)
  on conflict (buffet_id, chave) do update set
    tipo = excluded.tipo,
    token_de_acesso = excluded.token_de_acesso,
    token_de_renovacao = excluded.token_de_renovacao,
    versao = 1,
    lembrar = excluded.lembrar,
    expira_em = excluded.expira_em,
    criada_em = now();
end;
$$;

create function public.trocar_tokens_da_aba(p_buffet uuid, p_chave text, p_versao integer, p_token_de_acesso text, p_token_de_renovacao text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'trocar_tokens_da_aba: falta o buffet';
  end if;
  update public.sessoes_das_abas s
     set token_de_acesso = p_token_de_acesso, token_de_renovacao = p_token_de_renovacao, versao = s.versao + 1
   where s.buffet_id = p_buffet and s.chave = p_chave and s.versao = p_versao and s.expira_em > now();
  return found;
end;
$$;

create function public.apagar_sessao_da_aba(p_buffet uuid, p_chave text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'apagar_sessao_da_aba: falta o buffet';
  end if;
  delete from public.sessoes_das_abas s where s.buffet_id = p_buffet and (s.chave = p_chave or s.expira_em <= now());
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- O limite de consultas novas ao mapa POR BUFFET e conta (os ids das contas são de cada buffet).

create function public.registrar_consulta_do_frete(p_buffet uuid, p_conta text, p_limite integer, p_janela_ms integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inicio timestamptz := now() - make_interval(secs => p_janela_ms / 1000.0);
begin
  if p_buffet is null then
    raise exception 'registrar_consulta_do_frete: falta o buffet';
  end if;
  perform pg_advisory_xact_lock(hashtext('consultas_do_frete:' || p_buffet::text || ':' || p_conta));
  delete from public.consultas_do_frete q where q.buffet_id = p_buffet and q.em < v_inicio;
  if (select count(*) from public.consultas_do_frete q where q.buffet_id = p_buffet and q.conta = p_conta and q.em >= v_inicio) >= p_limite then
    return false;
  end if;
  insert into public.consultas_do_frete (buffet_id, conta) values (p_buffet, p_conta);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Permissões das funções novas: só o service_role

do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array[
    'public.gravar_chave(uuid, json)',
    'public.ler_chaves(uuid, text[])',
    'public.subir_versao_geral(uuid)',
    'public.versao_geral(uuid)',
    'public.gravar_chaves(uuid, json, json)',
    'public.proximo_numero(uuid, text, integer)',
    'public.garantir_ultimo_numero(uuid, text, integer)',
    'public.ler_sessoes_das_abas(uuid, text[])',
    'public.guardar_sessao_da_aba(uuid, text, text, text, text, boolean, timestamptz)',
    'public.trocar_tokens_da_aba(uuid, text, integer, text, text)',
    'public.apagar_sessao_da_aba(uuid, text)',
    'public.registrar_consulta_do_frete(uuid, text, integer, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
