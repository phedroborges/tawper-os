-- 0031 — Rotas com várias empresas, nome de rota sem diferença de acento e precisão da localização.
--
-- Rota:      o gestor cria a rota ("Sudoeste Goiano"), escolhe as empresas e atribui a um vendedor.
--            Uma empresa pode estar em mais de uma rota; um vendedor pode ter várias rotas.
--            companies.route_id (0030) fica só por compatibilidade: o sistema passa a usar sales_route_companies.
-- Nome:      "Goiás" e "Goias" são a mesma rota. O nome é único por vendedor, sem diferença de acento, maiúscula
--            ou espaço. As rotas que já existem com grafia diferente são juntadas.
-- Local:     cada cliente guarda de onde veio a coordenada: manual (pino/GPS), address (CEP/endereço),
--            place (achado pelo nome no Google) ou city (centro da cidade, aproximado).

-- -----------------------------------------------------------------------------
-- Nome normalizado (sem acento, minúsculo, espaços únicos)
-- -----------------------------------------------------------------------------
create or replace function app.norm_name(t text)
returns text language sql immutable parallel safe as $$
  select regexp_replace(
           translate(lower(trim(coalesce(t, ''))),
                     'áàâãäåéèêëíìîïóòôõöúùûüçñ',
                     'aaaaaaeeeeiiiiooooouuuucn'),
           '\s+', ' ', 'g')
$$;

-- -----------------------------------------------------------------------------
-- Rota ↔ empresa (muitos para muitos)
-- -----------------------------------------------------------------------------
create table if not exists public.sales_route_companies (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  route_id        uuid not null references public.sales_routes(id) on delete cascade,
  company_id      uuid not null references public.companies(id) on delete cascade,
  created_at      timestamptz not null default now(),
  unique (route_id, company_id)
);

create index if not exists sales_route_companies_company_idx on public.sales_route_companies (company_id);

comment on table public.sales_route_companies is 'Empresas de cada rota. Uma empresa pode estar em várias rotas.';

call app.policy_org_config('sales_route_companies');

-- Ligações atuais (uma rota por empresa, da 0030) entram na tabela nova.
insert into public.sales_route_companies (organization_id, route_id, company_id)
select c.organization_id, c.route_id, c.id
  from public.companies c
 where c.route_id is not null
on conflict (route_id, company_id) do nothing;

-- -----------------------------------------------------------------------------
-- Juntar rotas do mesmo vendedor que só diferem na grafia, e padronizar nomes
-- -----------------------------------------------------------------------------
create temporary table _route_canon as
select r.id,
       r.organization_id,
       r.owner_id,
       r.created_at,
       case app.norm_name(r.name)
         when 'goias'          then 'Goiás'
         when 'es'             then 'Espírito Santo'
         when 'espirito santo' then 'Espírito Santo'
         else regexp_replace(trim(r.name), '\s+', ' ', 'g')
       end as canon
  from public.sales_routes r;

create temporary table _route_keep as
select c.id,
       first_value(c.id) over (
         partition by c.organization_id, coalesce(c.owner_id, '00000000-0000-0000-0000-000000000000'::uuid), app.norm_name(c.canon)
         order by c.created_at, c.id
       ) as keep_id,
       c.canon
  from _route_canon c;

-- Empresas das rotas repetidas passam para a rota que fica.
insert into public.sales_route_companies (organization_id, route_id, company_id)
select src.organization_id, k.keep_id, src.company_id
  from public.sales_route_companies src
  join _route_keep k on k.id = src.route_id and k.keep_id <> k.id
on conflict (route_id, company_id) do nothing;

update public.companies c
   set route_id = k.keep_id
  from _route_keep k
 where c.route_id = k.id and k.keep_id <> k.id;

delete from public.sales_routes r
 using _route_keep k
 where r.id = k.id and k.keep_id <> k.id;

-- O índice antigo diferencia acento: troca pelo normalizado antes de renomear.
drop index if exists public.sales_routes_owner_name_idx;

update public.sales_routes r
   set name = k.canon
  from _route_keep k
 where r.id = k.id and r.name is distinct from k.canon;

create unique index if not exists sales_routes_owner_norm_name_idx
  on public.sales_routes (organization_id, coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), app.norm_name(name));

drop table if exists _route_keep;
drop table if exists _route_canon;

-- Auditoria só a partir daqui: a cópia inicial não precisa encher o histórico de cada cliente.
create trigger sales_route_companies_audit after insert or update or delete on public.sales_route_companies
  for each row execute function app.tg_audit_row();

comment on column public.sales_routes.owner_id is 'Vendedor responsável pela rota. Um vendedor pode ter várias rotas.';
comment on column public.companies.route_id is 'Obsoleto desde a 0031: use sales_route_companies (empresa pode estar em várias rotas).';

-- -----------------------------------------------------------------------------
-- Precisão da localização do cliente
-- -----------------------------------------------------------------------------
alter table public.companies
  add column if not exists geo_precision text check (geo_precision is null or geo_precision in ('manual', 'address', 'place', 'city')),
  add column if not exists geo_checked_at timestamptz;

comment on column public.companies.geo_precision is 'De onde veio a coordenada: manual (pino/GPS), address (CEP/endereço), place (nome no Google), city (centro da cidade, aproximado).';
comment on column public.companies.geo_checked_at is 'Quando a localização automática procurou este cliente pela última vez.';

-- Coordenadas que já existem foram digitadas ou vieram do CEP: contam como endereço.
update public.companies
   set geo_precision = 'address'
 where latitude is not null and longitude is not null and geo_precision is null;
