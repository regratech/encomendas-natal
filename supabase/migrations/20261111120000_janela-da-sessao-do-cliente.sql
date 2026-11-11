-- Encomendas: a sessão do cliente que fica (11/11/2026, pedido da dona).
--
-- Quem entrou numa loja não precisa entrar de novo cada vez que volta: a sessão do cliente vale enquanto ele volta pelo
-- menos uma vez a cada 90 dias (e no máximo 1 ano desde que entrou; quem confere é o servidor, `server/sessoes.ts`).
-- A cada volta (no máximo uma vez por dia) o servidor empurra a validade da sessão guardada. Esta função muda SÓ a
-- validade (`expira_em`) de UMA sessão do buffet, e só se ela ainda vale: os tokens e a versão ficam como estão (a
-- renovação dos tokens ao mesmo tempo continua certa). Sem esta migração o servidor segue funcionando: a sessão só não
-- anda (vale os 90 dias desde que a pessoa entrou).
--
-- Só o servidor (service_role) executa. Pode rodar de novo (`create or replace`).
--
-- DESFAZER (rollback):
--   drop function if exists public.estender_sessao_da_aba(uuid, text, timestamptz);

create or replace function public.estender_sessao_da_aba(p_buffet uuid, p_chave text, p_expira_em timestamptz)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_buffet is null then
    raise exception 'estender_sessao_da_aba: falta o buffet';
  end if;
  update public.sessoes_das_abas s
     set expira_em = p_expira_em
   where s.buffet_id = p_buffet and s.chave = p_chave and s.expira_em > now() and p_expira_em > s.expira_em;
  return found;
end;
$$;

revoke execute on function public.estender_sessao_da_aba(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.estender_sessao_da_aba(uuid, text, timestamptz) to service_role;
