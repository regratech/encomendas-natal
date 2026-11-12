-- A biblioteca dos modelos (12/11/2026; desenho `biblioteca-modelos-analise.md`, decisões da dona de 12/11/2026): uma
-- "loja escondida" só da plataforma, com id fixo, onde moram os Modelos festa salva (produtos, receitas, insumos,
-- embalagens e eventos) que as lojas copiam. Precisa da F0, da F4, dos Excluídos e do nome e link aplicados.
--
--  - a linha em `buffets` (id fixo ...0002, "Biblioteca Festa salva", ativa) e a versão geral dela;
--  - SEM endereço em `enderecos_dos_buffets` (nunca abre pelo endereço) e sem membros (ninguém entra nela);
--  - protegida como o Regra 3: sempre ativa (nunca suspensa nem "em exclusão", então nunca apagada de vez nem pelo cron),
--    a linha nunca é apagada nem renomeada e nunca ganha endereço (os gatilhos recusam, por qualquer caminho);
--  - o código não a lista (Lojas, destinatários, Avisar, cron) nem entra nela (`server/buffets.ts`).
--
-- Os dados da biblioteca usam as mesmas tabelas, a mesma RLS (só o service_role) e o mesmo bucket (`b/<id>/`) de
-- qualquer loja: nada a abrir. Pode rodar mais de uma vez (nada se repete). Nada existente é mudado.
--
-- ---------------------------------------------------------------------------------------------------------------------
-- DESFAZER (rollback). Só antes de semear a biblioteca, ou depois de apagar os dados dela (com a autorização da dona):
--
--   begin;
--   drop trigger if exists biblioteca_protegida on public.buffets;
--   drop trigger if exists biblioteca_sem_endereco on public.enderecos_dos_buffets;
--   drop function if exists public.proteger_a_biblioteca();
--   alter table public.buffets drop constraint if exists buffets_biblioteca_sempre_ativa;
--   -- os dados dela (se já foi semeada): em toda tabela com buffet_id, `delete ... where buffet_id = '00000000-0000-4000-8000-000000000002'`
--   delete from public.versoes_gerais where buffet_id = '00000000-0000-4000-8000-000000000002';
--   delete from public.buffets where id = '00000000-0000-4000-8000-000000000002';
--   commit;
--   -- e os arquivos da pasta `b/00000000-0000-4000-8000-000000000002/` do bucket `arquivos`
-- ---------------------------------------------------------------------------------------------------------------------

-- A linha e a versão geral (id fixo: o código conhece)
insert into public.buffets (id, nome, situacao, primeiro_numero_do_pedido)
values ('00000000-0000-4000-8000-000000000002', 'Biblioteca Festa salva', 'ativo', 1)
on conflict (id) do nothing;
insert into public.versoes_gerais (buffet_id, versao)
values ('00000000-0000-4000-8000-000000000002', 0)
on conflict (buffet_id) do nothing;

-- Sempre ativa (como `buffets_regra3_sempre_ativo` da F4): nunca suspensa nem em exclusão
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'buffets_biblioteca_sempre_ativa' and conrelid = 'public.buffets'::regclass) then
    alter table public.buffets add constraint buffets_biblioteca_sempre_ativa
      check (id <> '00000000-0000-4000-8000-000000000002' or situacao = 'ativo');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Os gatilhos: a linha da biblioteca nunca sai, nunca muda de id, de nome nem de situação, e nunca ganha endereço (por
-- qualquer caminho: `mudar_situacao_do_buffet`, `apagar_buffet_de_vez`, `mudar_endereco_do_buffet`, um update à mão).

create or replace function public.proteger_a_biblioteca()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_table_name = 'enderecos_dos_buffets' then
    if new.buffet_id = '00000000-0000-4000-8000-000000000002' then
      raise exception 'proteger_a_biblioteca: a biblioteca dos modelos não tem endereço';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.id = '00000000-0000-4000-8000-000000000002' then
      raise exception 'proteger_a_biblioteca: a biblioteca dos modelos não se apaga';
    end if;
    return old;
  end if;
  if old.id = '00000000-0000-4000-8000-000000000002'
     and (new.id is distinct from old.id or new.nome is distinct from old.nome or new.situacao is distinct from old.situacao) then
    raise exception 'proteger_a_biblioteca: a biblioteca dos modelos não muda';
  end if;
  return new;
end;
$$;

drop trigger if exists biblioteca_protegida on public.buffets;
create trigger biblioteca_protegida
  before update or delete on public.buffets
  for each row execute function public.proteger_a_biblioteca();

drop trigger if exists biblioteca_sem_endereco on public.enderecos_dos_buffets;
create trigger biblioteca_sem_endereco
  before insert or update on public.enderecos_dos_buffets
  for each row execute function public.proteger_a_biblioteca();

-- Permissões: a função só roda pelos gatilhos (ninguém a chama direto)
revoke execute on function public.proteger_a_biblioteca() from public, anon, authenticated;
