-- Vários buffets, fase F4 (28/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`): a aba
-- "Outros buffets" do ADM do Regra 3, só para a administradora da plataforma. Só ACRESCENTA. Precisa da F0, da F1 e do
-- M2 aplicados (sem o M2, um buffet novo com os mesmos ids do Regra 3 seria recusado pelo banco).
--
--  - `buffets` ganha a situação 'em exclusao' (com `apagar_em`: os dados ficam guardados por 30 dias e dá para desfazer;
--    quem apaga de verdade é uma rotina que ainda não existe) e quando foi suspenso (`suspenso_em`);
--  - o Regra 3 nunca sai de 'ativo' (regra no próprio banco, além do servidor);
--  - `criar_buffet`: o buffet, o endereço dele e a versão geral, numa transação só;
--  - `mudar_situacao_do_buffet`: suspender, reativar, marcar para exclusão e desfazer;
--  - `acessos_da_plataforma` (já existe desde a F0) passa a ser escrita pelo servidor: cada entrada e saída da
--    administradora num buffet, e cada criação, suspensão, reativação, exclusão e volta. Nada aqui muda nela.
--
-- Como as outras do projeto: RLS ligada sem política (as tabelas já estão assim), só o service_role executa.
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). O código anterior (F1) não usa nada daqui: voltar o código basta. Para limpar o banco (só se não
-- houver buffet suspenso nem em exclusão):
--
--   begin;
--   drop function if exists public.mudar_situacao_do_buffet(uuid, text);
--   drop function if exists public.criar_buffet(uuid, text, text);
--   alter table public.buffets drop constraint if exists buffets_regra3_sempre_ativo;
--   alter table public.buffets drop constraint if exists buffets_exclusao_com_data;
--   alter table public.buffets drop constraint if exists buffets_situacao_check;
--   alter table public.buffets add constraint buffets_situacao_check check (situacao in ('ativo', 'suspenso'));
--   alter table public.buffets drop column if exists apagar_em, drop column if exists suspenso_em;
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- A situação dos buffets

alter table public.buffets drop constraint buffets_situacao_check;
alter table public.buffets add constraint buffets_situacao_check check (situacao in ('ativo', 'suspenso', 'em exclusao'));
alter table public.buffets add column suspenso_em timestamptz;
alter table public.buffets add column apagar_em timestamptz;
-- "em exclusão" sempre com a data em que os dados serão apagados (e só ele)
alter table public.buffets add constraint buffets_exclusao_com_data check ((situacao = 'em exclusao') = (apagar_em is not null));
-- o Regra 3 (buffet nº 1, id fixo) nunca é suspenso nem excluído
alter table public.buffets add constraint buffets_regra3_sempre_ativo check (id <> '00000000-0000-4000-8000-000000000001' or situacao = 'ativo');

-- ---------------------------------------------------------------------------------------------------------------------
-- Criar um buffet: a linha do buffet (ativo, o primeiro número de pedido de padrão), o endereço e a versão geral.
-- O id vem do servidor (ele cria antes a conta do administrador do buffet, que depende do id).

create function public.criar_buffet(p_buffet uuid, p_nome text, p_subdominio text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'criar_buffet: falta o buffet';
  end if;
  if p_nome is null or length(btrim(p_nome)) = 0 then
    raise exception 'criar_buffet: falta o nome';
  end if;
  insert into public.buffets (id, nome, situacao) values (p_buffet, btrim(p_nome), 'ativo');
  -- o subdomínio é a chave de `enderecos_dos_buffets`: um nome já usado (em qualquer situação) é recusado aqui
  insert into public.enderecos_dos_buffets (subdominio, buffet_id, situacao) values (p_subdominio, p_buffet, 'ativo');
  insert into public.versoes_gerais (buffet_id, versao) values (p_buffet, 0);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Suspender ('suspenso'), reativar ('ativo'), marcar para exclusão ('em exclusao', apagar em 30 dias) e desfazer a
-- exclusão ('ativo'). O Regra 3 é recusado.

create function public.mudar_situacao_do_buffet(p_buffet uuid, p_situacao text)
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
         apagar_em = case when p_situacao = 'em exclusao' then now() + interval '30 days' else null end
   where b.id = p_buffet;
  if not found then
    raise exception 'mudar_situacao_do_buffet: buffet desconhecido %', p_buffet;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Permissões das funções novas: só o service_role

do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array['public.criar_buffet(uuid, text, text)', 'public.mudar_situacao_do_buffet(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
