-- 0033: conta foco.
-- A classe A/B/C sai do potencial mensal (companies.monthly_potential) com limites ajustáveis em
-- Configurações › Carteira (reference_options, list_key 'config', value 'carteira'); não precisa de coluna.
-- A conta foco é uma marcação por cliente: entra em alerta quando passa do prazo sem contato.
-- Pode rodar mais de uma vez.

alter table public.companies
  add column if not exists is_focus boolean not null default false,
  add column if not exists focus_marked_at timestamptz;

comment on column public.companies.is_focus is 'Conta foco: acompanhamento mais próximo; alerta quando passa do prazo sem contato (Configurações › Carteira).';
comment on column public.companies.focus_marked_at is 'Quando o cliente virou conta foco.';

create index if not exists companies_focus_idx on public.companies (organization_id, owner_id) where is_focus;
