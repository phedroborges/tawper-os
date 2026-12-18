-- 0034: orçamento dos RCAs e vendas importadas.
-- 1) seller_budgets: orçamento mensal de cada vendedor (R$ 2.500 como base geral) e o gasto real do mês, opcional.
--    Linha sem profile_id e sem month = valor geral; com profile_id e sem month = valor daquele vendedor;
--    com profile_id e month = o mês (orçamento do mês e/ou gasto real informado no relatório de gastos).
--    Só gestor e administrador leem: o RCA não vê o próprio orçamento.
-- 2) sales: a venda importada do sistema da empresa (aba "Vendas" da planilha) não tem negócio no CRM,
--    então opportunity_id passa a ser opcional; a venda guarda quem vendeu (seller_id) e a referência de origem,
--    para a mesma linha não entrar duas vezes.
-- Pode rodar mais de uma vez.

create table if not exists public.seller_budgets (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete restrict,
  profile_id       uuid references public.profiles(id) on delete cascade,
  month            date check (month is null or extract(day from month) = 1),
  amount           numeric(12,2) check (amount is null or amount >= 0),
  spent            numeric(12,2) check (spent is null or spent >= 0),
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint seller_budgets_month_needs_profile check (month is null or profile_id is not null)
);

comment on table public.seller_budgets is 'Orçamento dos RCAs: geral (sem profile_id), por vendedor (sem month) e por mês com o gasto real. Só gestor e admin.';
comment on column public.seller_budgets.amount is 'Orçamento (R$/mês). Vazio no mês = vale o do vendedor; vazio no vendedor = vale o geral.';
comment on column public.seller_budgets.spent is 'Gasto real do mês, do relatório de gastos do vendedor. Vazio = usa o orçamento no cálculo do CAC.';

create unique index if not exists seller_budgets_scope_idx
  on public.seller_budgets (organization_id, coalesce(profile_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(month, '1900-01-01'::date));

drop trigger if exists seller_budgets_set_updated_at on public.seller_budgets;
create trigger seller_budgets_set_updated_at before update on public.seller_budgets
  for each row execute function app.set_updated_at();
drop trigger if exists seller_budgets_audit on public.seller_budgets;
create trigger seller_budgets_audit after insert or update or delete on public.seller_budgets
  for each row execute function app.tg_audit_row();

alter table public.seller_budgets enable row level security;
drop policy if exists seller_budgets_select on public.seller_budgets;
drop policy if exists seller_budgets_write on public.seller_budgets;
create policy seller_budgets_select on public.seller_budgets for select to authenticated using (app.is_manager(organization_id));
create policy seller_budgets_write on public.seller_budgets for all to authenticated using (app.is_manager(organization_id)) with check (app.is_manager(organization_id));

-- Base geral: R$ 2.500 por vendedor por mês (combinado com o Murilo).
insert into public.seller_budgets (organization_id, amount, notes)
select o.id, 2500, 'Base geral por RCA'
  from public.organizations o
 where not exists (select 1 from public.seller_budgets b where b.organization_id = o.id and b.profile_id is null and b.month is null);

-- Vendas importadas.
alter table public.sales alter column opportunity_id drop not null;
alter table public.sales add column if not exists seller_id uuid references public.profiles(id) on delete set null;
comment on column public.sales.seller_id is 'Quem vendeu. Venda pelo funil: o dono do negócio; venda importada: a coluna Vendedor da planilha.';
create unique index if not exists sales_source_ref_idx
  on public.sales (organization_id, source_system, external_ref)
  where external_ref is not null;
create index if not exists sales_seller_date_idx on public.sales (organization_id, seller_id, sold_at desc);
