-- O nome e o link do buffet (06/11/2026): o administrador do buffet muda o nome em Configurações (e a plataforma, na
-- ficha de "Outros buffets") e o link (menu.festasalva.com.br/<endereço>) muda junto. Precisa da F0, da F4 e dos
-- Excluídos (20261105120000) aplicados. Só ACRESCENTA (o código de antes continua funcionando igual).
--
--  - `enderecos_dos_buffets.situacao` passa a aceitar 'antigo' além de 'ativo'. O endereço antigo continua levando ao
--    buffet (o servidor manda as telas para o endereço novo) até `valido_ate` (5 dias depois da troca); depois disso
--    fica livre para outro buffet. Todo endereço antigo tem a data, e só ele;
--  - cada buffet tem no máximo UM endereço 'ativo' (índice único parcial);
--  - `mudar_endereco_do_buffet`: numa transação só, o endereço de hoje vira 'antigo' (por 5 dias) e o novo vira o
--    'ativo'. Voltar a um endereço antigo do PRÓPRIO buffet (ainda nos dias dele) pode: ele volta a ser o ativo. O
--    endereço de outro buffet (ativo, ou antigo ainda nos dias dele) é recusado. O Regra 3 é recusado (fica sempre em
--    /regra3). Os antigos já vencidos (de qualquer buffet) saem antes;
--  - `criar_buffet`: igual à da F4, mas tira antes o endereço antigo vencido com o mesmo nome (senão a chave do
--    endereço recusaria um nome que já está livre);
--  - apagar um buffet de vez (`apagar_buffet_de_vez`, dos Excluídos) já tira todas as linhas dele de
--    `enderecos_dos_buffets`, os antigos também: nada muda nela.
--
-- Como as outras do projeto: RLS ligada sem política (a tabela já está assim), só o service_role executa. Pode rodar
-- de novo sem erro (cada passo confere ou substitui).
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). O código anterior não usa nada daqui: voltar o código basta. Para limpar o banco (os endereços
-- antigos deixam de levar ao novo):
--
--   begin;
--   drop function if exists public.mudar_endereco_do_buffet(uuid, text);
--   -- voltar `criar_buffet`: recriar a da F4 (20261028130000_varios-buffets-f4.sql)
--   delete from public.enderecos_dos_buffets where situacao = 'antigo';
--   drop index if exists public.enderecos_dos_buffets_um_ativo_por_buffet;
--   alter table public.enderecos_dos_buffets drop constraint if exists enderecos_dos_buffets_antigo_com_data;
--   alter table public.enderecos_dos_buffets drop constraint if exists enderecos_dos_buffets_situacao_check;
--   alter table public.enderecos_dos_buffets add constraint enderecos_dos_buffets_situacao_check check (situacao in ('ativo'));
--   commit;
-- ---------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------
-- A situação dos endereços: 'ativo' ou 'antigo' (com a data até quando leva ao novo)

alter table public.enderecos_dos_buffets drop constraint if exists enderecos_dos_buffets_situacao_check;
alter table public.enderecos_dos_buffets add constraint enderecos_dos_buffets_situacao_check check (situacao in ('ativo', 'antigo'));
-- os endereços de hoje são todos 'ativo' e sem data (a coluna existe desde a F0 e nunca foi usada)
update public.enderecos_dos_buffets set valido_ate = null where situacao = 'ativo' and valido_ate is not null;
alter table public.enderecos_dos_buffets drop constraint if exists enderecos_dos_buffets_antigo_com_data;
alter table public.enderecos_dos_buffets add constraint enderecos_dos_buffets_antigo_com_data check ((situacao = 'antigo') = (valido_ate is not null));
-- um endereço ativo por buffet. Antes, a conferência: um buffet com mais de um endereço 'ativo' para a migração com a
-- explicação (nada é escolhido por ela). Para conferir antes de aplicar:
--   select buffet_id, array_agg(subdominio) from public.enderecos_dos_buffets
--    where situacao = 'ativo' group by buffet_id having count(*) > 1;
do $$
declare
  v_buffets text;
begin
  select string_agg(buffet_id::text, ', ') into v_buffets
    from (select buffet_id from public.enderecos_dos_buffets where situacao = 'ativo' group by buffet_id having count(*) > 1) d;
  if v_buffets is not null then
    raise exception 'nome-e-link: estes buffets têm mais de um endereço ativo (deixe um só em cada antes de aplicar): %', v_buffets;
  end if;
end;
$$;
create unique index if not exists enderecos_dos_buffets_um_ativo_por_buffet on public.enderecos_dos_buffets (buffet_id) where situacao = 'ativo';
comment on column public.enderecos_dos_buffets.valido_ate is 'Encomendas de Natal: até quando o endereço antigo leva ao novo (só nos antigos; depois fica livre).';

-- ---------------------------------------------------------------------------------------------------------------------
-- Trocar o endereço de um buffet (o nome mudou): o de hoje vira antigo por 5 dias, o novo vira o ativo.

create or replace function public.mudar_endereco_do_buffet(p_buffet uuid, p_subdominio text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_atual text;
  v_dono uuid;
begin
  if p_buffet is null then
    raise exception 'mudar_endereco_do_buffet: falta o buffet';
  end if;
  if p_buffet = '00000000-0000-4000-8000-000000000001' then
    raise exception 'mudar_endereco_do_buffet: o Regra 3 fica sempre em /regra3';
  end if;
  if p_subdominio is null or p_subdominio !~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$' then
    raise exception 'mudar_endereco_do_buffet: endereço inválido';
  end if;
  -- trava o buffet: duas trocas ao mesmo tempo não se misturam
  perform 1 from public.buffets where id = p_buffet for update;
  if not found then
    raise exception 'mudar_endereco_do_buffet: buffet desconhecido %', p_buffet;
  end if;
  select subdominio into v_atual from public.enderecos_dos_buffets where buffet_id = p_buffet and situacao = 'ativo';
  if v_atual = p_subdominio then
    return;
  end if;
  -- os antigos vencidos ficam livres
  delete from public.enderecos_dos_buffets where situacao = 'antigo' and valido_ate <= now();
  select buffet_id into v_dono from public.enderecos_dos_buffets where subdominio = p_subdominio for update;
  if found and v_dono <> p_buffet then
    raise exception 'mudar_endereco_do_buffet: endereço em uso';
  end if;
  -- o de hoje vira antigo (antes do novo virar ativo: um ativo por buffet)
  update public.enderecos_dos_buffets
     set situacao = 'antigo', valido_ate = now() + interval '5 days'
   where buffet_id = p_buffet and situacao = 'ativo';
  if v_dono = p_buffet then
    -- um antigo do próprio buffet volta a ser o endereço dele
    update public.enderecos_dos_buffets set situacao = 'ativo', valido_ate = null where subdominio = p_subdominio;
  else
    insert into public.enderecos_dos_buffets (subdominio, buffet_id, situacao) values (p_subdominio, p_buffet, 'ativo');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Criar um buffet: igual à da F4, tirando antes o endereço antigo vencido com o mesmo nome.

create or replace function public.criar_buffet(p_buffet uuid, p_nome text, p_subdominio text)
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
  delete from public.enderecos_dos_buffets where subdominio = p_subdominio and situacao = 'antigo' and valido_ate <= now();
  insert into public.buffets (id, nome, situacao) values (p_buffet, btrim(p_nome), 'ativo');
  -- o subdomínio é a chave de `enderecos_dos_buffets`: um nome já usado (ativo, ou antigo ainda nos dias dele) é recusado aqui
  insert into public.enderecos_dos_buffets (subdominio, buffet_id, situacao) values (p_subdominio, p_buffet, 'ativo');
  insert into public.versoes_gerais (buffet_id, versao) values (p_buffet, 0);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Permissões: só o service_role

do $$
declare
  v_funcao text;
begin
  foreach v_funcao in array array['public.mudar_endereco_do_buffet(uuid, text)', 'public.criar_buffet(uuid, text, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_funcao);
    execute format('grant execute on function %s to service_role', v_funcao);
  end loop;
end;
$$;
