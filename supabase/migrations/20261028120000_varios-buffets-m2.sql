-- Vários buffets, passo M2 ("contrair", 28/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`):
-- depois da F0 (que só acrescentou) e da F1 conferidas, as chaves POR BUFFET passam a ser as de verdade. Sem este passo
-- o banco recusaria um segundo buffet com os mesmos ids, números de pedido ou chaves. Precisa da F0 e da F1 aplicadas e
-- do código da F1 (ou mais novo) no ar: esse código só chama as funções com `p_buffet`.
--
--  1. As chaves primárias antigas (`id`, `chave`, `nome`) saem e os únicos por buffet que a F0 criou viram as chaves
--     primárias (`primary key using index`: sem reescrever a tabela nem criar índice de novo).
--  2. Os únicos antigos saem: `colecoes (tabela)`, `pedidos (numero)` e `movimentacoes (chave_da_operacao)`. Ficam os
--     por buffet da F0: `colecoes (buffet_id, tabela)`, `pedidos (buffet_id, numero)` e
--     `movimentacoes (buffet_id, chave_da_operacao)`.
--  3. `buffet_id` deixa de ter padrão em todas as tabelas: uma gravação sem o buffet é recusada pelo banco.
--  4. As funções antigas (sem `p_buffet`) que nenhum código chama mais saem. Três ficam, porque o caminho antigo das
--     tabelas (`server/armazenamento-em-tabelas.ts`, usado pelo comando `npm run migrar:tabelas`) ainda chama:
--     `gravar_chave(json)`, `proximo_numero(text, integer)` e `garantir_ultimo_numero(text, integer)`. Elas passam a
--     ser SÓ do Regra 3 (chamam as versões com `p_buffet` com o id fixo do Regra 3): sem isso elas quebrariam aqui
--     (os `on conflict (id)`, `(chave)` e `(nome)` delas não têm mais um único que sirva).
--  5. No fim, uma conferência: se sobrar uma chave primária ou um único sem `buffet_id`, ou um padrão em `buffet_id`,
--     a migração inteira volta atrás.
--
-- Não mexe nos dados (nenhuma linha muda) nem nos arquivos do Storage: o caminho antigo dos arquivos do Regra 3
-- (`encomendas/...`) continua sendo lido pelo servidor; a limpeza dele é outro passo, depois.
--
-- Fora de propósito, como na F0: `sessoes_encerradas` e `marcas_dos_usuarios` (ids do Supabase Auth, únicos no projeto)
-- e `consultas_do_frete.id` (um número sorteado pelo banco para cada consulta, único no projeto inteiro; a tabela já é
-- filtrada pelo buffet em tudo).
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). Só é possível enquanto existir UM buffet só (o Regra 3): com dois, as chaves antigas não cabem.
-- O código da F1 funciona com e sem este passo (só chama as funções com `p_buffet`), então voltar o código não pede
-- isto. Para voltar o banco ao estado da F0 + F1:
--
--   begin;
--   do $$ declare t text; begin
--     foreach t in array array['pedidos','produtos','embalagens','fornecedores','contas','receitas','insumos','preparos',
--       'movimentacoes','veiculos','itens_da_lista_de_compras','tarefas_de_producao','equipe','equipe_da_cozinha',
--       'entregadores','notificacoes','conjuntos_de_cores','colecao_de_teste','planos_de_evento',
--       'responsaveis_das_etapas'] loop
--       execute format('alter table public.%I drop constraint %I', t, t || '_pkey');
--       execute format('create unique index %I on public.%I (buffet_id, id)', t || '_buffet_id_id_unico', t);
--       execute format('alter table public.%I add constraint %I primary key (id)', t, t || '_pkey');
--     end loop;
--     foreach t in array array['configuracoes','colecoes','versoes_das_chaves','cache_do_frete','sessoes_das_abas',
--       'documentos'] loop
--       execute format('alter table public.%I drop constraint %I', t, t || '_pkey');
--       execute format('create unique index %I on public.%I (buffet_id, chave)', t || '_buffet_id_chave_unico', t);
--       execute format('alter table public.%I add constraint %I primary key (chave)', t, t || '_pkey');
--     end loop;
--     foreach t in array array['contadores','lembrancas'] loop
--       execute format('alter table public.%I drop constraint %I', t, t || '_pkey');
--       execute format('create unique index %I on public.%I (buffet_id, nome)', t || '_buffet_id_nome_unico', t);
--       execute format('alter table public.%I add constraint %I primary key (nome)', t, t || '_pkey');
--     end loop;
--     foreach t in array array['pedidos','produtos','embalagens','fornecedores','contas','receitas','insumos','preparos',
--       'movimentacoes','veiculos','itens_da_lista_de_compras','tarefas_de_producao','equipe','equipe_da_cozinha',
--       'entregadores','notificacoes','conjuntos_de_cores','colecao_de_teste','planos_de_evento',
--       'responsaveis_das_etapas','configuracoes','colecoes','contadores','versoes_das_chaves','lembrancas',
--       'cache_do_frete','consultas_do_frete','sessoes_das_abas','documentos'] loop
--       execute format('alter table public.%I alter column buffet_id set default %L', t, '00000000-0000-4000-8000-000000000001');
--     end loop; end $$;
--   alter table public.colecoes add constraint colecoes_tabela_key unique (tabela);
--   alter table public.pedidos add constraint pedidos_numero_unico unique (numero) deferrable initially deferred;
--   alter table public.movimentacoes add constraint movimentacoes_chave_da_operacao_unica unique (chave_da_operacao) deferrable initially deferred;
--   -- as funções antigas que saíram voltam rodando de novo as migrações 20261016120000_api-sem-estado.sql (só as
--   -- funções `ler_chaves(text[])`, `gravar_chaves(json, json)`, `subir_versao_geral()`, `versao_geral()`,
--   -- `registrar_consulta_do_frete(text, integer, integer)`) e 20261016180000_sessoes-das-abas.sql (as quatro das
--   -- sessões); as três que ficaram só do Regra 3 funcionam como estão.
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. As chaves primárias por buffet

do $$
declare
  v_tabela text;
begin
  -- as coleções (uma linha por registro): `(buffet_id, id)`
  foreach v_tabela in array array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'planos_de_evento', 'responsaveis_das_etapas'
  ] loop
    execute format('alter table public.%I drop constraint %I', v_tabela, v_tabela || '_pkey');
    execute format('alter table public.%I add constraint %I primary key using index %I', v_tabela, v_tabela || '_pkey', v_tabela || '_buffet_id_id_unico');
  end loop;

  -- as tabelas de chave/valor: `(buffet_id, chave)`
  foreach v_tabela in array array['configuracoes', 'colecoes', 'versoes_das_chaves', 'cache_do_frete', 'sessoes_das_abas', 'documentos'] loop
    execute format('alter table public.%I drop constraint %I', v_tabela, v_tabela || '_pkey');
    execute format('alter table public.%I add constraint %I primary key using index %I', v_tabela, v_tabela || '_pkey', v_tabela || '_buffet_id_chave_unico');
  end loop;

  -- as tabelas com nome: `(buffet_id, nome)`
  foreach v_tabela in array array['contadores', 'lembrancas'] loop
    execute format('alter table public.%I drop constraint %I', v_tabela, v_tabela || '_pkey');
    execute format('alter table public.%I add constraint %I primary key using index %I', v_tabela, v_tabela || '_pkey', v_tabela || '_buffet_id_nome_unico');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Os únicos antigos (os por buffet da F0 ficam)

alter table public.colecoes drop constraint colecoes_tabela_key;
alter table public.pedidos drop constraint pedidos_numero_unico;
alter table public.movimentacoes drop constraint movimentacoes_chave_da_operacao_unica;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Sem padrão para o buffet: toda gravação diz de qual buffet é

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'planos_de_evento', 'responsaveis_das_etapas',
    'configuracoes', 'colecoes', 'contadores', 'versoes_das_chaves', 'lembrancas', 'cache_do_frete', 'consultas_do_frete',
    'sessoes_das_abas', 'documentos'
  ] loop
    execute format('alter table public.%I alter column buffet_id drop default', v_tabela);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. As funções antigas, sem o buffet

-- as que nenhum código chama mais (o servidor da F0 em diante só chama as versões com `p_buffet`)
drop function public.ler_chaves(text[]);
drop function public.gravar_chaves(json, json);
drop function public.subir_versao_geral();
drop function public.versao_geral();
drop function public.ler_sessoes_das_abas(text[]);
drop function public.guardar_sessao_da_aba(text, text, text, text, boolean, timestamptz);
drop function public.trocar_tokens_da_aba(text, integer, text, text);
drop function public.apagar_sessao_da_aba(text);
drop function public.registrar_consulta_do_frete(text, integer, integer);

-- as três que o caminho antigo das tabelas ainda chama: passam a ser SÓ do Regra 3
create or replace function public.gravar_chave(p_mudanca json)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.gravar_chave('00000000-0000-4000-8000-000000000001'::uuid, p_mudanca);
end;
$$;

create or replace function public.proximo_numero(p_contador text, p_minimo integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return public.proximo_numero('00000000-0000-4000-8000-000000000001'::uuid, p_contador, p_minimo);
end;
$$;

create or replace function public.garantir_ultimo_numero(p_contador text, p_ultimo integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return public.garantir_ultimo_numero('00000000-0000-4000-8000-000000000001'::uuid, p_contador, p_ultimo);
end;
$$;

-- `create or replace` mantém as permissões de antes; repetidas aqui para ficar claro (só o service_role)
do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array[
    'public.gravar_chave(json)', 'public.proximo_numero(text, integer)', 'public.garantir_ultimo_numero(text, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Conferência: nenhuma chave primária ou único sem o buffet, nenhum padrão no buffet (senão tudo volta atrás)

do $$
declare
  v_tabelas constant text[] := array[
    'pedidos', 'produtos', 'embalagens', 'fornecedores', 'contas', 'receitas', 'insumos', 'preparos', 'movimentacoes',
    'veiculos', 'itens_da_lista_de_compras', 'tarefas_de_producao', 'equipe', 'equipe_da_cozinha', 'entregadores',
    'notificacoes', 'conjuntos_de_cores', 'colecao_de_teste', 'planos_de_evento', 'responsaveis_das_etapas',
    'configuracoes', 'colecoes', 'contadores', 'versoes_das_chaves', 'lembrancas', 'cache_do_frete', 'consultas_do_frete',
    'sessoes_das_abas', 'documentos'
  ];
  v_sobra text;
begin
  -- chaves primárias e únicos (como restrição ou só como índice) que não começam pelo buffet
  select string_agg(i.indexrelid::regclass::text, ', ') into v_sobra
  from pg_index i
  join pg_class t on t.oid = i.indrelid
  join pg_namespace n on n.oid = t.relnamespace
  join pg_attribute a on a.attrelid = t.oid and a.attnum = i.indkey[0]
  where n.nspname = 'public'
    and t.relname = any (v_tabelas)
    and (i.indisprimary or i.indisunique)
    and a.attname <> 'buffet_id'
    -- o número sorteado pelo banco de cada consulta do frete (ver o começo)
    and i.indexrelid::regclass::text <> 'consultas_do_frete_pkey'
    and i.indexrelid::regclass::text <> 'public.consultas_do_frete_pkey';
  if v_sobra is not null then
    raise exception 'M2: sobrou chave ou único sem o buffet: %', v_sobra;
  end if;

  -- toda tabela com chave primária
  select string_agg(x, ', ') into v_sobra
  from unnest(v_tabelas) x
  where not exists (
    select 1 from pg_index i join pg_class t on t.oid = i.indrelid join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and t.relname = x and i.indisprimary
  );
  if v_sobra is not null then
    raise exception 'M2: tabela sem chave primária: %', v_sobra;
  end if;

  -- nenhum padrão em buffet_id
  select string_agg(c.table_name, ', ') into v_sobra
  from information_schema.columns c
  where c.table_schema = 'public' and c.column_name = 'buffet_id' and c.column_default is not null
    and c.table_name = any (v_tabelas);
  if v_sobra is not null then
    raise exception 'M2: buffet_id ainda com padrão em: %', v_sobra;
  end if;
end;
$$;
