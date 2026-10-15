-- Rodada 5 (15/10/2026): duas chaves novas que guardam listas de registros ganham a sua tabela, como as outras da
-- fase B2 (só ACRESCENTA; nada do que existe muda ou sai):
--   encomendas:planos-de-evento          → planos_de_evento        (Produção › Planejar Evento; só o administrador)
--   encomendas:responsaveis-das-etapas   → responsaveis_das_etapas (o responsável de cada etapa da comanda; o id é
--                                                                   "pedido|produto|bloco")
-- Mesmo formato das outras coleções (id, ordem, dados, atualizado_em) e as mesmas permissões: RLS ligada sem política,
-- nada para anon e authenticated, só o service_role. A `gravar_chave` volta igual, com as duas tabelas na lista das
-- permitidas (CREATE OR REPLACE mantém as permissões da função).
--
-- Se uma dessas chaves já estiver em `configuracoes` (gravada antes desta migração), ela passa para a tabela na
-- primeira gravação: a `gravar_chave` tira a chave de `configuracoes` ao gravar a coleção.

create table public.planos_de_evento (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  convidados integer generated always as (public.inteiro_do_texto(dados ->> 'convidados')) stored
);

create table public.responsaveis_das_etapas (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  pedido_id text generated always as (dados ->> 'pedidoId') stored,
  produto_id text generated always as (dados ->> 'produtoId') stored,
  membro_id text generated always as (dados ->> 'membroId') stored
);
create index responsaveis_das_etapas_pedido_id_idx on public.responsaveis_das_etapas (pedido_id);

comment on table public.planos_de_evento is 'Encomendas de Natal: os planos de evento (Planejar Evento), um por linha.';
comment on table public.responsaveis_das_etapas is 'Encomendas de Natal: o responsável escolhido para cada etapa da comanda.';

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['planos_de_evento', 'responsaveis_das_etapas'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabela);
    execute format('grant select, insert, update, delete on table public.%I to service_role', v_tabela);
  end loop;
end;
$$;

create or replace function public.gravar_chave(p_mudanca json)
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
  if v_chave is null or v_chave = '' then
    raise exception 'gravar_chave: falta a chave';
  end if;

  select tabela into v_anterior from public.colecoes where chave = v_chave for update;

  if v_operacao in ('valor', 'apagar') then
    if v_anterior is not null then
      execute format('delete from public.%I where true', v_anterior);
      delete from public.colecoes where chave = v_chave;
    end if;
    if v_operacao = 'valor' then
      insert into public.configuracoes (chave, valor, atualizado_em)
      values (v_chave, (p_mudanca ->> 'valor')::json, now())
      on conflict (chave) do update set valor = excluded.valor, atualizado_em = excluded.atualizado_em;
    else
      delete from public.configuracoes where chave = v_chave;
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

  delete from public.configuracoes where chave = v_chave;

  if coalesce((p_mudanca ->> 'completa')::boolean, false) then
    execute format(
      'delete from public.%I t where not exists (select 1 from json_array_elements($1) l where l ->> ''id'' = t.id)',
      v_tabela
    ) using coalesce(p_mudanca -> 'gravar', '[]'::json);
  else
    execute format(
      'delete from public.%I where id in (select json_array_elements_text($1))',
      v_tabela
    ) using coalesce(p_mudanca -> 'apagar', '[]'::json);
  end if;

  execute format(
    'insert into public.%I (id, ordem, dados, atualizado_em)
       select l.id, l.ordem, l.dados::json, now()
       from json_to_recordset($1) as l(id text, ordem integer, dados text)
     on conflict (id) do update
       set ordem = excluded.ordem, dados = excluded.dados, atualizado_em = excluded.atualizado_em',
    v_tabela
  ) using coalesce(p_mudanca -> 'gravar', '[]'::json);

  execute format(
    'update public.%I t set ordem = o.ordem
       from json_to_recordset($1) as o(id text, ordem integer)
      where t.id = o.id and t.ordem is distinct from o.ordem',
    v_tabela
  ) using coalesce(p_mudanca -> 'ordens', '[]'::json);

  insert into public.colecoes (chave, tabela, total, atualizado_em)
  values (v_chave, v_tabela, v_total, now())
  on conflict (chave) do update set total = excluded.total, atualizado_em = excluded.atualizado_em;

  execute format('select count(*) from public.%I', v_tabela) into v_contagem;
  if v_contagem <> v_total then
    raise exception 'gravar_chave: contagem diferente em % (% linhas, esperadas %)', v_tabela, v_contagem, v_total
      using errcode = 'ENC01', hint = 'contagem-diferente';
  end if;
end;
$$;
