import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, it } from "vitest";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { withActorTx } from "@/server/db/actor-tx";

const MIGRATION_0036 = resolve(process.cwd(), "../supabase/migrations/20261222200000_0036_rls_alinhamento_is_admin_e_rotas.sql");
const MIGRATION_0039 = resolve(process.cwd(), "../supabase/migrations/20261223170000_0039_corrige_protecao_responsavel.sql");
const socket = process.env.TAWPER_QA_SOCKET;

it.skipIf(!socket)("matriz RLS allow/deny com migration 0036 (is_admin, rotas N:N, owner_id e seller_budgets)", async () => {
  if (!socket || !/^\/tmp\/tawper-qa\.[a-zA-Z0-9]+$/.test(socket)) throw new Error("Exige socket local de QA.");
  const opts = { host: socket, port: 55538, username: "qa", ssl: false as const };
  const admin = postgres({ ...opts, database: "postgres" });
  const database = "test_" + randomUUID().replaceAll("-", "");
  const sql = postgres({ ...opts, database });

  const murilo = randomUUID();
  const gestor = randomUUID();
  const sellerA = randomUUID();
  const sellerB = randomUUID();
  const compA = randomUUID();
  const compB = randomUUID();
  const compRoute = randomUUID();
  const routeA = randomUUID();

  try {
    await admin`create database ${admin(database)}`;
    await sql.unsafe(`
      create schema if not exists app;
      create schema if not exists auth;
      create type public.user_role as enum ('admin', 'gestor', 'vendedor', 'representante');
      create type public.actor_type as enum ('user', 'ai', 'integration', 'automation', 'system');
      create or replace function app.try_uuid(p text) returns uuid language plpgsql immutable as $$
      begin return p::uuid; exception when others then return null; end $$;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select app.try_uuid(nullif(current_setting('request.jwt.claim.sub', true), ''))
      $$;
      create or replace function app.crm_begin(p_actor uuid, p_origin text default 'user') returns void language plpgsql as $$
      begin
        perform set_config('app.actor_id', coalesce(p_actor::text, ''), true);
        perform set_config('app.actor_type', 'user', true);
      end $$;

      create table public.memberships (
        organization_id uuid not null,
        profile_id uuid not null,
        role public.user_role not null,
        is_active boolean not null default true,
        is_admin boolean not null default false
      );
      create table public.wallet_grants (
        organization_id uuid not null,
        owner_profile_id uuid not null,
        grantee_profile_id uuid not null,
        can_edit boolean not null default false
      );
      create table public.companies (
        id uuid primary key,
        organization_id uuid not null,
        owner_id uuid not null,
        trade_name text not null
      );
      create table public.sales_routes (
        id uuid primary key,
        organization_id uuid not null,
        owner_id uuid,
        name text not null
      );
      create table public.sales_route_companies (
        organization_id uuid not null,
        route_id uuid not null,
        company_id uuid not null
      );
      create table public.opportunities (
        id uuid primary key,
        organization_id uuid not null,
        company_id uuid not null,
        owner_id uuid not null
      );
      create table public.seller_budgets (
        id uuid primary key,
        organization_id uuid not null,
        profile_id uuid,
        amount numeric(12,2)
      );

      create or replace function app.member_role(p_org uuid) returns public.user_role language sql stable security definer set search_path = public as $$
        select m.role from public.memberships m where m.organization_id = p_org and m.profile_id = auth.uid() and m.is_active limit 1
      $$;
      create or replace function app.is_member(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
        select app.member_role(p_org) is not null
      $$;
      create or replace function app.is_manager(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
        select app.member_role(p_org) in ('admin', 'gestor')
      $$;
      create or replace function app.is_admin(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
        select app.member_role(p_org) = 'admin'
      $$;
      create or replace function app.can_see_owner(p_org uuid, p_owner uuid) returns boolean language sql stable security definer set search_path = public as $$
        select app.is_manager(p_org)
            or (p_owner = auth.uid() and app.is_member(p_org))
            or exists (select 1 from public.wallet_grants g where g.organization_id = p_org and g.grantee_profile_id = auth.uid() and g.owner_profile_id = p_owner)
      $$;
      create or replace function app.can_edit_owner(p_org uuid, p_owner uuid) returns boolean language sql stable security definer set search_path = public as $$
        select app.is_manager(p_org)
            or (p_owner = auth.uid() and app.is_member(p_org))
            or exists (select 1 from public.wallet_grants g where g.organization_id = p_org and g.grantee_profile_id = auth.uid() and g.owner_profile_id = p_owner and g.can_edit)
      $$;

      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      end $$;

      alter table public.companies enable row level security;
      alter table public.seller_budgets enable row level security;
      create policy seller_budgets_select on public.seller_budgets for select to authenticated using (app.is_manager(organization_id));

      revoke all on all tables in schema public from anon;
      grant usage on schema public, app, auth to authenticated;
      grant select, insert, update, delete on all tables in schema public to authenticated;
      grant execute on all functions in schema app, auth to authenticated;
    `);

    await sql.unsafe(readFileSync(MIGRATION_0036, "utf8"));
    await sql.unsafe(readFileSync(MIGRATION_0039, "utf8"));
    await sql.unsafe(`grant execute on all functions in schema app to authenticated;`);

    // Seed: Murilo (vendedor + is_admin=true), Gestor, Vendedor A e Vendedor B
    await sql`insert into public.memberships values
      (${org}, ${murilo}, 'vendedor', true, true),
      (${org}, ${gestor}, 'gestor', true, false),
      (${org}, ${sellerA}, 'vendedor', true, false),
      (${org}, ${sellerB}, 'vendedor', true, false)`;
    await sql`insert into public.companies values
      (${compA}, ${org}, ${sellerA}, 'Usina A'),
      (${compB}, ${org}, ${sellerB}, 'Usina B'),
      (${compRoute}, ${org}, ${sellerB}, 'Usina Rota A')`;
    await sql`insert into public.sales_routes values (${routeA}, ${org}, ${sellerA}, 'Rota Sudoeste')`;
    await sql`insert into public.sales_route_companies values (${org}, ${routeA}, ${compRoute})`;
    await sql`insert into public.seller_budgets values (${randomUUID()}, ${org}, ${sellerA}, 2500)`;

    // 1. Murilo (vendedor + is_admin=true) é reconhecido como admin e gestor e vê todas as empresas + seller_budgets.
    const muriloView = await withActorTx(
      murilo,
      async (tx) => {
        const [flags] = await tx`select app.is_admin(${org}::uuid) as is_adm, app.is_manager(${org}::uuid) as is_mgr`;
        const comps = await tx`select id from public.companies`;
        const budgets = await tx`select id from public.seller_budgets`;
        return { flags, comps: comps.length, budgets: budgets.length };
      },
      { sql, enforceRls: true },
    );
    expect(muriloView).toEqual({ flags: { is_adm: true, is_mgr: true }, comps: 3, budgets: 1 });

    // 2. Vendedor A vê sua empresa + empresa da sua rota, mas NÃO vê Usina B nem seller_budgets.
    const sellerAView = await withActorTx(
      sellerA,
      async (tx) => {
        const comps = await tx<{ id: string }[]>`select id from public.companies order by trade_name`;
        const budgets = await tx`select id from public.seller_budgets`;
        return { compIds: comps.map((c) => c.id), budgets: budgets.length };
      },
      { sql, enforceRls: true },
    );
    expect(sellerAView.compIds.sort()).toEqual([compA, compRoute].sort());
    expect(sellerAView.budgets).toBe(0);

    // 3. Vendedor A NÃO consegue alterar Usina B (0 linhas afetadas por RLS).
    const updateOther = await withActorTx(
      sellerA,
      async (tx) => tx`update public.companies set trade_name = 'Invadida' where id = ${compB} returning id`,
      { sql, enforceRls: true },
    );
    expect(updateOther).toHaveLength(0);

    // 4. Vendedor A NÃO consegue sequestrar/trocar owner_id nem da empresa da própria rota.
    await expect(
      withActorTx(
        sellerA,
        async (tx) => tx`update public.companies set owner_id = ${sellerA} where id = ${compRoute}`,
        { sql, enforceRls: true },
      ),
    ).rejects.toThrow(/Apenas gestor ou administrador pode transferir/);

    // 4b. Nem passar a própria empresa para outro vendedor (falhava só com a 0036).
    await expect(
      withActorTx(
        sellerA,
        async (tx) => tx`update public.companies set owner_id = ${sellerB} where id = ${compA}`,
        { sql, enforceRls: true },
      ),
    ).rejects.toThrow(/Apenas gestor ou administrador pode transferir/);

    // 5. Gestor vê tudo e consegue transferir owner_id normalmente.
    const gestorTransfer = await withActorTx(
      gestor,
      async (tx) => tx`update public.companies set owner_id = ${sellerA} where id = ${compRoute} returning owner_id`,
      { sql, enforceRls: true },
    );
    expect(gestorTransfer[0]?.owner_id).toBe(sellerA);
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
