-- Aviso do Security Advisor: a função `public.rls_auto_enable()` (criada pelo próprio Supabase junto com o projeto, para
-- o gatilho de evento `ensure_rls`, que liga a RLS em toda tabela nova) é SECURITY DEFINER e aparecia como executável por
-- anon e authenticated pela API (/rest/v1/rpc). O gatilho de evento continua funcionando sem esse EXECUTE: ele roda a
-- função como dono, não como quem chama.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
