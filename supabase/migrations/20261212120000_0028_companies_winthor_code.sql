-- Código do cliente no WinThor (ERP que a Tawper usa hoje).
-- Coluna própria na empresa, única por organização quando preenchida.
-- Só acrescenta uma coluna opcional; nenhuma empresa existente muda. Idempotente.
-- Rode ANTES da carga de clientes das planilhas dos RCAs.

alter table public.companies
  add column if not exists winthor_code text
  check (winthor_code is null or winthor_code ~ '^[0-9]{1,10}$');

comment on column public.companies.winthor_code is 'Código do cliente no WinThor (ERP atual da Tawper). Somente dígitos.';

create unique index if not exists companies_winthor_code_unique_idx
  on public.companies (organization_id, winthor_code)
  where winthor_code is not null and status <> 'merged';
