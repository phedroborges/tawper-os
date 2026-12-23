-- 0037: painel Conversas (Atendimento IA).
-- Tags, observações internas e pausa da IA por número de WhatsApp. Fica fora de whatsapp_live_conversations
-- porque apagar uma conversa (no Tawper ou no celular) não pode apagar o que a gestão anotou sobre a pessoa.
-- Só cria tabela nova; não altera dados existentes. Pode rodar mais de uma vez.

create table if not exists public.whatsapp_live_contacts (
  peer            text primary key check (peer ~ '^[0-9]{10,15}$'),
  tags            text[] not null default '{}',
  notes           text not null default '' check (char_length(notes) <= 4000),
  notes_by        text not null default '',
  notes_at        timestamptz,
  ai_paused_until timestamptz,
  ai_paused_by    text not null default '',
  updated_at      timestamptz not null default now()
);

comment on table public.whatsapp_live_contacts is 'Anotações da gestão por número de WhatsApp: tags, observações e pausa da IA (painel Conversas).';
comment on column public.whatsapp_live_contacts.ai_paused_until is 'Enquanto estiver no futuro, o agente não responde este número: uma pessoa assumiu a conversa.';

-- Acesso só pelo servidor, como nas outras tabelas whatsapp_live_*. Sem policies: authenticated/anon não leem.
alter table public.whatsapp_live_contacts enable row level security;
revoke all on public.whatsapp_live_contacts from anon, authenticated;
grant select, insert, update, delete on public.whatsapp_live_contacts to postgres, service_role;

notify pgrst, 'reload schema';
