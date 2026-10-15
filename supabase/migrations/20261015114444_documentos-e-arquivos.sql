-- Fase A da mudança para o Supabase: o servidor local guarda aqui o que hoje fica em `dados/` (um arquivo JSON por chave).
-- Só o servidor (chave secreta, papel service_role) alcança a tabela e o bucket: nada de anon nem authenticated.

-- Cada chave do armazenamento do servidor e o seu valor JSON (o mesmo modelo chave/valor dos arquivos de hoje).
-- `json` (e não `jsonb`) de propósito: guarda o texto como veio, na mesma ordem das propriedades. O `jsonb` reordena as
-- propriedades dos objetos, e as telas mostram alguns objetos na ordem em que foram gravados.
create table public.documentos (
  chave text primary key,
  valor json not null,
  atualizado_em timestamptz not null default now()
);

comment on table public.documentos is 'Armazenamento chave/valor do servidor das Encomendas de Natal (fase A). Só o servidor (service_role) acessa.';

alter table public.documentos enable row level security;
-- Nenhuma política: com RLS ligada e sem política, anon e authenticated não leem nem gravam nada.

revoke all on table public.documentos from anon, authenticated;
grant select, insert, update, delete on table public.documentos to service_role;

-- Os arquivos (fotos e vídeos dos produtos, imagens das embalagens, comprovantes e o logo do buffet): bucket privado,
-- sem políticas para anon/authenticated em storage.objects. A chave secreta do servidor ignora a RLS do Storage.
insert into storage.buckets (id, name, public)
values ('arquivos', 'arquivos', false)
on conflict (id) do nothing;
