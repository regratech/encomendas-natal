-- Fase B2: uma tabela por coleção do armazenamento do servidor, uma linha por registro (só ACRESCENTA: a tabela
-- `documentos` e o bucket `arquivos` ficam como estão; nada aqui muda ou apaga o que já existe).
--
-- Cada chave que guarda uma lista de registros (`encomendas:pedidos` = a lista inteira dos pedidos) passa a ter a sua
-- tabela, com uma linha por registro:
--   id             o id do registro (na lista de compras, a `chave` do item)
--   ordem          a posição na lista (a lista volta montada na mesma ordem)
--   dados          o registro inteiro, exatamente como o servidor gravou
--   atualizado_em  quando a linha mudou pela última vez
-- e algumas colunas tiradas de `dados` para consultar e fazer relatórios (colunas geradas: o servidor nunca as grava,
-- então nunca ficam diferentes do registro).
--
-- `dados` é `json` (e não `jsonb`), como em `documentos`: o `json` guarda o texto como veio, na mesma ordem das
-- propriedades, e a lista remontada fica idêntica à de hoje. O `jsonb` reordena as propriedades dos objetos (e as telas
-- mostram alguns objetos na ordem em que foram gravados). Para consultas com operadores de `jsonb`, use `dados::jsonb`.
--
-- As chaves que não são listas de registros (configuração, identidade visual, último número, faltas da produção…) vão
-- para `configuracoes` (chave/valor). `colecoes` marca quais chaves de lista existem (uma lista vazia existe; uma chave
-- que nunca foi gravada, não: os repositórios usam a semente quando a chave não existe).
--
-- Só o servidor (chave secreta, papel service_role) alcança as tabelas e as funções: RLS ligada sem política nenhuma,
-- nada para anon e authenticated, e as permissões dadas uma a uma ao service_role.

-- ---------------------------------------------------------------------------------------------------------------------
-- Leitura tolerante dos campos de `dados` (para as colunas geradas): um valor que não serve vira NULL, nunca um erro
-- (um erro aqui travaria a gravação do registro inteiro). Os SETs deixam o resultado igual em qualquer sessão.

create function public.instante_do_texto(p_texto text)
returns timestamptz
language plpgsql
immutable
parallel safe
set search_path = ''
set timezone = 'UTC'
set datestyle = 'ISO, YMD'
as $$
begin
  return p_texto::timestamptz;
exception when others then
  return null;
end;
$$;

create function public.inteiro_do_texto(p_texto text)
returns integer
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
begin
  return p_texto::integer;
exception when others then
  return null;
end;
$$;

create function public.numero_do_texto(p_texto text)
returns numeric
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
begin
  return p_texto::numeric;
exception when others then
  return null;
end;
$$;

create function public.booleano_do_texto(p_texto text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case p_texto when 'true' then true when 'false' then false end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- As tabelas das coleções

create table public.pedidos (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  numero integer generated always as (public.inteiro_do_texto(dados ->> 'numero')) stored,
  criado_em timestamptz generated always as (public.instante_do_texto(dados ->> 'criadoEm')) stored,
  cliente_id text generated always as (dados ->> 'contaId') stored,
  situacao_pagamento text generated always as (dados ->> 'situacaoDoPagamento') stored,
  situacao_entrega text generated always as (dados ->> 'situacaoDaEntrega') stored,
  forma_de_pagamento text generated always as (dados ->> 'formaDePagamento') stored,
  total numeric generated always as (public.numero_do_texto(dados ->> 'total')) stored,
  excluido_em timestamptz generated always as (public.instante_do_texto(dados ->> 'excluidoEm')) stored,
  cancelado boolean generated always as ((dados ->> 'cancelamento') is not null) stored,
  -- o número nunca se repete; adiada para o fim da transação (duas linhas podem trocar de valor na mesma gravação)
  constraint pedidos_numero_unico unique (numero) deferrable initially deferred
);
create index pedidos_criado_em_idx on public.pedidos (criado_em);
create index pedidos_cliente_id_idx on public.pedidos (cliente_id);
create index pedidos_situacoes_idx on public.pedidos (situacao_pagamento, situacao_entrega);

create table public.produtos (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  categoria text generated always as (dados ->> 'categoria') stored,
  ativo boolean generated always as (public.booleano_do_texto(dados ->> 'ativo')) stored,
  receita_id text generated always as (dados ->> 'receitaId') stored,
  embalagem_id text generated always as (dados ->> 'embalagemId') stored
);

create table public.embalagens (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored
);

create table public.fornecedores (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored
);

create table public.contas (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  email text generated always as (dados ->> 'email') stored
);
create index contas_email_idx on public.contas (email);

create table public.receitas (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  titulo text generated always as (dados ->> 'titulo') stored,
  categoria text generated always as (dados ->> 'categoria') stored
);

create table public.insumos (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  categoria text generated always as (dados ->> 'categoria') stored,
  subcategoria text generated always as (dados ->> 'subcategoria') stored,
  codigo text generated always as (dados ->> 'codigo') stored,
  unidade text generated always as (dados ->> 'unidade') stored,
  saldo numeric generated always as (public.numero_do_texto(dados ->> 'saldo')) stored
);
create index insumos_categoria_idx on public.insumos (categoria);
create index insumos_nome_idx on public.insumos (nome);

create table public.preparos (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  receita_id text generated always as (dados ->> 'receitaId') stored,
  saldo numeric generated always as (public.numero_do_texto(dados ->> 'saldo')) stored
);

create table public.movimentacoes (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  alvo text generated always as (dados ->> 'alvo') stored,
  alvo_id text generated always as (dados ->> 'alvoId') stored,
  tipo text generated always as (dados ->> 'tipo') stored,
  data timestamptz generated always as (public.instante_do_texto(dados ->> 'data')) stored,
  quantidade numeric generated always as (public.numero_do_texto(dados ->> 'quantidade')) stored,
  chave_da_operacao text generated always as (dados ->> 'chaveDaOperacao') stored,
  -- a mesma operação nunca lança duas vezes
  constraint movimentacoes_chave_da_operacao_unica unique (chave_da_operacao) deferrable initially deferred
);
create index movimentacoes_alvo_idx on public.movimentacoes (alvo, alvo_id, data);
create index movimentacoes_data_idx on public.movimentacoes (data);

create table public.veiculos (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  placa text generated always as (dados ->> 'placa') stored
);

-- A lista de compras não tem `id`: cada item é identificado pela sua `chave`, que vai na coluna `id`.
create table public.itens_da_lista_de_compras (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored
);

create table public.tarefas_de_producao (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  pedido_id text generated always as (dados ->> 'pedidoId') stored,
  pedido_numero integer generated always as (public.inteiro_do_texto(dados ->> 'pedidoNumero')) stored,
  produto_id text generated always as (dados ->> 'produtoId') stored,
  estado text generated always as (dados ->> 'estado') stored,
  responsavel_id text generated always as (dados ->> 'responsavelId') stored,
  criada_em timestamptz generated always as (public.instante_do_texto(dados ->> 'criadaEm')) stored
);
create index tarefas_de_producao_pedido_id_idx on public.tarefas_de_producao (pedido_id);
create index tarefas_de_producao_estado_idx on public.tarefas_de_producao (estado);

create table public.equipe (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  login text generated always as (dados ->> 'login') stored,
  perfil text generated always as (dados ->> 'perfil') stored,
  ativo boolean generated always as (public.booleano_do_texto(dados ->> 'ativo')) stored
);

create table public.equipe_da_cozinha (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  funcao text generated always as (dados ->> 'funcao') stored,
  ativo boolean generated always as (public.booleano_do_texto(dados ->> 'ativo')) stored
);

create table public.entregadores (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored,
  conta_id text generated always as (dados ->> 'contaId') stored,
  ativo boolean generated always as (public.booleano_do_texto(dados ->> 'ativo')) stored
);

create table public.notificacoes (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  pedido_id text generated always as (dados ->> 'pedidoId') stored,
  numero integer generated always as (public.inteiro_do_texto(dados ->> 'numero')) stored,
  evento text generated always as (dados ->> 'evento') stored,
  situacao text generated always as (dados ->> 'situacao') stored,
  criada_em timestamptz generated always as (public.instante_do_texto(dados ->> 'criadaEm')) stored
);
create index notificacoes_situacao_idx on public.notificacoes (situacao);
create index notificacoes_pedido_id_idx on public.notificacoes (pedido_id);

create table public.conjuntos_de_cores (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now(),
  nome text generated always as (dados ->> 'nome') stored
);

-- Só para o teste de integração (`SUPABASE_TESTE=1`): o mesmo formato das coleções, para o teste nunca tocar numa
-- linha de verdade. Fica sempre vazia (o teste apaga o que gravou).
create table public.colecao_de_teste (
  id text primary key,
  ordem integer not null,
  dados json not null,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------------------------
-- Valores avulsos, marcas das coleções e o contador dos números

create table public.configuracoes (
  chave text primary key,
  -- NULL aqui é o JSON `null` (como em `documentos`)
  valor json,
  atualizado_em timestamptz not null default now()
);

create table public.colecoes (
  chave text primary key,
  tabela text not null unique,
  -- quantas linhas a tabela tem (conferido a cada gravação)
  total integer not null check (total >= 0),
  atualizado_em timestamptz not null default now()
);

create table public.contadores (
  nome text primary key,
  ultimo integer not null check (ultimo >= 0),
  atualizado_em timestamptz not null default now()
);

comment on table public.pedidos is 'Encomendas de Natal: um pedido por linha (chave encomendas:pedidos). Só o servidor (service_role) acessa.';
comment on table public.configuracoes is 'Encomendas de Natal: as chaves que não são listas de registros (valor JSON). Só o servidor (service_role) acessa.';
comment on table public.colecoes is 'Encomendas de Natal: quais chaves de lista existem e quantas linhas cada tabela tem.';
comment on table public.contadores is 'Encomendas de Natal: contadores que nunca voltam atrás (o número dos pedidos).';
comment on table public.colecao_de_teste is 'Só para o teste de integração; fica vazia.';

-- ---------------------------------------------------------------------------------------------------------------------
-- RLS e permissões: só o service_role

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'configuracoes', 'colecoes', 'contadores'
  ] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_tabela);
    execute format('grant select, insert, update, delete on table public.%I to service_role', v_tabela);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Gravar uma chave numa transação só.
--
-- p_mudanca (json):
--   { "operacao": "valor",   "chave": "...", "valor": "<texto JSON>" }
--       a chave passa a ser um valor avulso (`configuracoes`); se era uma coleção, as linhas e a marca saem
--   { "operacao": "apagar",  "chave": "..." }
--       a chave deixa de existir (valor avulso ou coleção)
--   { "operacao": "colecao", "chave": "...", "tabela": "...", "total": n, "completa": bool,
--     "apagar": ["id", ...], "gravar": [{ "id", "ordem", "dados": "<texto JSON>" }, ...], "ordens": [{ "id", "ordem" }, ...] }
--       a chave é uma coleção: apaga, grava (insere ou troca) e muda a ordem das linhas indicadas. Com "completa", "gravar"
--       traz TODAS as linhas e o que não estiver nela sai. No fim confere que a tabela tem "total" linhas (senão desfaz
--       tudo: o servidor então manda a coleção completa).
-- Os registros vão como texto e viram `json` aqui: o texto fica exatamente como o servidor mandou.

create function public.gravar_chave(p_mudanca json)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_tabelas constant text[] := array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste'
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
      execute format('delete from public.%I', v_anterior);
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

-- O próximo número de um contador (o dos pedidos é 'pedidos'): o maior entre o último + 1 e `p_minimo` (o próximo que o
-- servidor calculou pelos dados dele), e nunca abaixo de 5400. A linha do contador fica travada até o fim da
-- transação: duas chamadas juntas nunca recebem o mesmo número.
create function public.proximo_numero(p_contador text, p_minimo integer)
returns integer
language sql
security invoker
set search_path = ''
as $$
  insert into public.contadores as c (nome, ultimo, atualizado_em)
  values (p_contador, greatest(p_minimo, 5400), now())
  on conflict (nome) do update
    set ultimo = greatest(c.ultimo + 1, excluded.ultimo), atualizado_em = now()
  returning ultimo;
$$;

-- Garante que o contador já passou de `p_ultimo` (a cópia dos dados acerta o contador pelo último número usado). Nunca
-- volta atrás. Devolve o último número do contador.
create function public.garantir_ultimo_numero(p_contador text, p_ultimo integer)
returns integer
language sql
security invoker
set search_path = ''
as $$
  insert into public.contadores as c (nome, ultimo, atualizado_em)
  values (p_contador, greatest(p_ultimo, 0), now())
  on conflict (nome) do update
    set ultimo = greatest(c.ultimo, excluded.ultimo), atualizado_em = now()
  returning ultimo;
$$;

do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array[
    'public.instante_do_texto(text)', 'public.inteiro_do_texto(text)', 'public.numero_do_texto(text)',
    'public.booleano_do_texto(text)', 'public.gravar_chave(json)', 'public.proximo_numero(text, integer)',
    'public.garantir_ultimo_numero(text, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
