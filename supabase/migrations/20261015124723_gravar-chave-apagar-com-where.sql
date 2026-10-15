-- Correção da fase B2: a API do Supabase (pg_safeupdate) recusa DELETE sem WHERE ("DELETE requires a WHERE clause").
-- Ao trocar uma coleção por um valor avulso, ou ao apagar a chave, `gravar_chave` apagava as linhas da tabela com um
-- DELETE sem WHERE. Agora é `where true` (o mesmo efeito). O resto da função não muda; as permissões continuam as
-- mesmas (CREATE OR REPLACE mantém as permissões da função).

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
