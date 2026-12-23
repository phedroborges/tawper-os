-- 0038: fotos mandadas pela equipe no WhatsApp e guardadas na ficha do cliente.
-- O arquivo fica no armazenamento privado (bucket `fotos-clientes`, criado pelo servidor no primeiro uso), não no banco:
-- aqui entram só o caminho, quem mandou, quando e o que aparece na foto.
-- Foto sem company_id = recebida e guardada, esperando a pessoa dizer de qual cliente é.
-- Só cria tabela nova; não altera dados existentes. Pode rodar mais de uma vez.

create table if not exists public.company_photos (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id) on delete restrict,
  company_id          uuid references public.companies(id) on delete cascade,
  external_message_id text not null,
  sender              text not null,
  sender_name         text not null default '',
  storage_path        text not null,
  mime                text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes          integer not null check (size_bytes > 0),
  caption             text not null default '',
  description         text not null default '',
  sent_at             timestamptz not null,
  created_at          timestamptz not null default now(),
  unique (organization_id, external_message_id)
);

comment on table public.company_photos is 'Fotos que a equipe mandou no WhatsApp (prova de visita, mangueira, etiqueta). O arquivo fica no armazenamento privado.';
comment on column public.company_photos.company_id is 'Cliente da foto. Vazio enquanto a pessoa não disse de qual cliente é.';
comment on column public.company_photos.sent_at is 'Quando a mensagem foi enviada. O WhatsApp costuma tirar da foto a data e o local em que foi feita.';
comment on column public.company_photos.description is 'O que a IA viu na foto. Vazio quando a IA não conseguiu olhar.';

create index if not exists company_photos_company_idx on public.company_photos (organization_id, company_id, sent_at desc);
create index if not exists company_photos_sender_idx on public.company_photos (organization_id, sender, created_at desc);

drop trigger if exists company_photos_audit on public.company_photos;
create trigger company_photos_audit after insert or update or delete on public.company_photos
  for each row execute function app.tg_audit_row();

-- Acesso só pelo servidor, que confere a carteira. Sem policies: authenticated/anon não leem.
alter table public.company_photos enable row level security;
revoke all on public.company_photos from anon, authenticated;
grant select, insert, update, delete on public.company_photos to postgres, service_role;

notify pgrst, 'reload schema';
