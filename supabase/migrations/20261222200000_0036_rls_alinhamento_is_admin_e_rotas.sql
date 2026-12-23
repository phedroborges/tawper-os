-- =============================================================================
-- Tawper OS — 0036 — Alinhamento da RLS com `memberships.is_admin` e rotas N:N
-- Referências: SM-2026-12-22-003, ADR-002 (Trilha 3 / Gate G3), 0008, 0027, 0031.
--
-- Corrige duas divergências entre a RLS original (0008) e o modelo atual:
--   1. `memberships.is_admin = true` (migration 0027) passa a ser reconhecido
--      em `app.is_admin()` e `app.is_manager()`.
--   2. `app.can_see_company()` e `app.can_edit_company()` passam a reconhecer
--      empresas vinculadas às rotas do vendedor (`sales_route_companies` +
--      `sales_routes.owner_id`) e oportunidades em que ele é responsável.
--   3. Trigger `companies_guard_owner_change` impede que um usuário sem papel
--      de gestão troque `companies.owner_id` via UPDATE autenticado.
-- =============================================================================

create or replace function app.is_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.memberships m
     where m.organization_id = p_org
       and m.profile_id = auth.uid()
       and m.is_active
       and (m.role = 'admin' or m.is_admin)
  )
$$;

create or replace function app.is_manager(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.memberships m
     where m.organization_id = p_org
       and m.profile_id = auth.uid()
       and m.is_active
       and (m.role in ('admin', 'gestor') or m.is_admin)
  )
$$;

create or replace function app.can_see_company(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.companies c
     where c.id = p_company
       and (
         app.can_see_owner(c.organization_id, c.owner_id)
         or (
           app.is_member(c.organization_id)
           and (
             exists (
               select 1
                 from public.sales_route_companies src
                 join public.sales_routes sr on sr.id = src.route_id
                where src.company_id = c.id
                  and sr.organization_id = c.organization_id
                  and sr.owner_id = auth.uid()
             )
             or exists (
               select 1
                 from public.opportunities o
                where o.company_id = c.id
                  and o.organization_id = c.organization_id
                  and o.owner_id = auth.uid()
             )
           )
         )
       )
  )
$$;

create or replace function app.can_edit_company(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.companies c
     where c.id = p_company
       and (
         app.can_edit_owner(c.organization_id, c.owner_id)
         or (
           app.is_member(c.organization_id)
           and (
             exists (
               select 1
                 from public.sales_route_companies src
                 join public.sales_routes sr on sr.id = src.route_id
                where src.company_id = c.id
                  and sr.organization_id = c.organization_id
                  and sr.owner_id = auth.uid()
             )
             or exists (
               select 1
                 from public.opportunities o
                where o.company_id = c.id
                  and o.organization_id = c.organization_id
                  and o.owner_id = auth.uid()
             )
           )
         )
       )
  )
$$;

-- Atualiza as policies de `companies` para usar o mesmo critério unificado de carteira.
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
  using (app.can_see_company(id));

drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies for update to authenticated
  using (app.can_edit_company(id))
  with check (app.can_edit_company(id));

-- Impede que um vendedor ou representante altere `owner_id` da empresa (só gestão/admin transfere carteira).
create or replace function app.tg_guard_company_owner_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is distinct from old.owner_id
     and current_user = 'authenticated'
     and not app.is_manager(old.organization_id) then
    raise exception 'Apenas gestor ou administrador pode transferir o responsável da empresa.'
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists companies_guard_owner_change on public.companies;
create trigger companies_guard_owner_change
  before update of owner_id on public.companies
  for each row execute function app.tg_guard_company_owner_change();
