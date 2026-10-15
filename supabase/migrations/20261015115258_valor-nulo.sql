-- Uma chave pode guardar o valor JSON `null` (o armazenamento aceita qualquer JSON). Pela API do Supabase, o `null` de
-- uma linha chega ao banco como NULL do SQL: a coluna passa a aceitar NULL, que aqui significa o JSON `null`.
alter table public.documentos alter column valor drop not null;
