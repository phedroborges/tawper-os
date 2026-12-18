-- 0030 — Rota do vendedor, CPF e "Já compra da Tawper?" na empresa.
--
-- Rota: é como cada RCA organiza a carteira ("Bauru / Pederneiras", "Dourados", "Nordeste").
--       Pertence a um vendedor. A cidade/UF continua sendo só endereço; a usina fica no ponto do mapa.
-- CPF:  cliente pessoa física (produtor rural). Pode repetir (propriedade em conjunto), por isso sem índice único.
-- Já compra: sim / não / não sei. "Não sei" fica até a primeira venda registrada.

create table if not exists public.sales_routes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id        uuid references public.profiles(id) on delete set null,
  name            text not null check (length(trim(name)) >= 2),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index if not exists sales_routes_owner_name_idx
  on public.sales_routes (organization_id, coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)));

comment on table public.sales_routes is 'Rotas de visita de cada vendedor (RCA). Organizam a carteira acima de cidade e região.';

create trigger sales_routes_set_updated_at before update on public.sales_routes
  for each row execute function app.set_updated_at();
create trigger sales_routes_audit after insert or update or delete on public.sales_routes
  for each row execute function app.tg_audit_row();

call app.policy_org_config('sales_routes');

alter table public.companies
  add column if not exists route_id uuid references public.sales_routes(id) on delete set null,
  add column if not exists cpf text check (cpf is null or cpf ~ '^[0-9]{11}$'),
  add column if not exists purchase_status text not null default 'unknown' check (purchase_status in ('yes', 'no', 'unknown'));

create index if not exists companies_route_idx on public.companies (route_id) where route_id is not null;
create index if not exists companies_cpf_idx on public.companies (organization_id, cpf) where cpf is not null;

comment on column public.companies.route_id is 'Rota do vendedor em que o cliente é atendido.';
comment on column public.companies.cpf is 'CPF (11 dígitos) quando o cliente compra como pessoa física. Pode coexistir com o CNPJ.';
comment on column public.companies.purchase_status is 'Já compra da Tawper? yes / no / unknown. Unknown vira yes na primeira venda.';

-- Clientes que já existem: quem tem venda ou está na recorrência já compra; o resto não compra.
update public.companies c
   set purchase_status = case
     when c.customer_since is not null
       or exists (select 1 from public.opportunities o join public.funnels f on f.id = o.funnel_id
                   where o.company_id = c.id and f.key = 'recorrencia')
     then 'yes' else 'no' end
 where c.purchase_status = 'unknown';

-- Primeira venda tira o "não sei".
create or replace function app.tg_sale_marks_buyer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.companies set purchase_status = 'yes' where id = new.company_id and purchase_status <> 'yes';
  return null;
end $$;

drop trigger if exists sales_mark_buyer on public.sales;
create trigger sales_mark_buyer after insert on public.sales
  for each row execute function app.tg_sale_marks_buyer();
