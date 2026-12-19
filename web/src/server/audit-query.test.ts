import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { auditFilters, auditQuery } from "./audit-query";

it("recusa intervalo, cursor e origem inválidos", () => {
  for (const q of ["de=2026-12-01&ate=2026-11-01","de=2026-02-30","cursor=invalido","origem=nao","empresa=nao"]) {
    expect(() => auditFilters(new URLSearchParams(q))).toThrow(RangeError);
  }
});

const socket = process.env.TAWPER_QA_SOCKET;
it.skipIf(!socket)("805 eventos com horário repetido, corte fixo, busca, escopo de organização e quatro filtros", async () => {
  if (!socket || !/^\/tmp\/tawper-qa\.[a-zA-Z0-9]+$/.test(socket)) throw new Error("Exige socket local de QA.");
  const opts = { host: socket, port: 55538, username: "qa", ssl: false as const };
  const admin = postgres({ ...opts, database: "postgres" });
  const database = "test_" + randomUUID().replaceAll("-", "");
  const sql = postgres({ ...opts, database });
  const c = randomUUID(), actor = randomUUID();
  const query = (p: Record<string,string>) => auditQuery(sql,auditFilters(new URLSearchParams(p)));
  try {
    await admin`create database ${admin(database)}`;
    await sql.unsafe(`
      create table companies(id uuid,organization_id uuid,trade_name text,code text);
      create table stages(id uuid,organization_id uuid,key text);
      create table profiles(id uuid,full_name text);
      create table memberships(profile_id uuid,organization_id uuid);
      create table audit_events(id bigint generated always as identity primary key,organization_id uuid,
        occurred_at timestamptz default '2026-12-20T01:00:00.012345Z',actor_id uuid,actor_type text,
        entity_type text,entity_id uuid,company_id uuid,field text,old_value text,new_value text);
      create index org_time on audit_events(organization_id,occurred_at desc);
    `);
    await sql`insert into companies values (${c},${org},'Açúcar','QA-01')`;
    await sql`insert into audit_events(organization_id,actor_id,actor_type,entity_type,company_id,field,new_value)
        select ${org}::uuid,${actor}::uuid,case when n=1 then 'user' else 'integration' end,
        case when n=1 then 'sales_routes' else 'seller_budgets' end,${c}::uuid,'name',
        case when n=1 then 'alvo' else 'outro' end from generate_series(1,805) n`;
    await sql`insert into audit_events(organization_id,new_value) values(${randomUUID()},'alvo')`;
    let page = await query({});
    expect(page.total).toBe(805);
    expect(page.rows[0].entidade).toBe("Orçamentos dos representantes");
    await sql`insert into audit_events(organization_id,occurred_at) values(${org},'2026-12-10')`;
    const seen = page.rows.map(r => r.id);
    while (page.next && seen.length <= 805) {
      page = await query({ cursor: page.next });
      expect(page.total).toBe(805);
      seen.push(...page.rows.map(r => r.id));
    }
    expect(seen.length).toBe(805);
    expect(new Set(seen).size).toBe(805);
    expect(seen.at(-1)).toBe("db-1");
    expect((await query({ q: "alvo" })).total).toBe(1);
    const target = await query({ q: "acucar", origem: "usuario", empresa: c, entidade: "Rotas comerciais", autor: actor, de: "2026-12-19", ate: "2026-12-19" });
    expect(target.counts).toEqual({ usuario: 1 });
    expect(target.rows[0]).toMatchObject({ id: "db-1", campo: "Nome", para: "alvo" });
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
