import { it, expect } from "vitest";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { finishActivity } from "./activity-command";

import { activityOrigins, activityOriginFromDb, activityTypes, activityTypeFromDb } from "./activity-map";

it("preserva dez tipos e quatro origens na ida e volta, com fallback para valores legados", () => {
  expect(new Set(Object.values(activityTypes)).size).toBe(10);
  for (const [label,code] of Object.entries(activityTypes)) expect(activityTypeFromDb(code)).toBe(label);
  for (const [label,code] of Object.entries(activityOrigins)) expect(activityOriginFromDb(code)).toBe(label);
  expect(activityTypeFromDb("legado")).toBe("Outro");
  expect(activityOriginFromDb(null)).toBe("manual");
});

const socket = process.env.TAWPER_QA_SOCKET;
it.skipIf(!socket)("conclusão transacional, validação, concorrência e rollback do próximo passo", async () => {
  if (!socket || !/^\/tmp\/tawper-qa\.[a-zA-Z0-9]+$/.test(socket)) throw new Error("Exige socket local de QA.");
  const opts = { host:socket, port:55538, username:"qa", ssl:false as const, max:3 };
  const admin = postgres({ ...opts, database:"postgres" });
  const database = "test_" + randomUUID().replaceAll("-", "");
  const sql = postgres({ ...opts, database });
  const actor = randomUUID(), company = randomUUID(), id = randomUUID();
  const next = { companyId:company, tipo:"Visita" as const, titulo:"Teste", dueAt:"2099-01-10T12:00Z" };
  try {
    await admin`create database ${admin(database)}`;
    await sql.unsafe(`
      create schema app;
      create function app.crm_begin(uuid,text) returns void language sql as $$ select $$;
      create table companies(organization_id uuid,id uuid,status text);
      create table reference_options(organization_id uuid,list_key text,value text,label text);
      create table activities(id uuid default gen_random_uuid() primary key, organization_id uuid, company_id uuid,
        opportunity_id uuid,type text,title text,description text,owner_id uuid,due_at timestamptz,priority text,status text,
        origin text,created_by uuid,completed_at timestamptz,outcome text check(outcome <> 'forçar erro'),
        next_activity_id uuid references activities(id));
    `);
    await sql`insert into companies values(${org},${company},'active')`;
    await sql`insert into reference_options values (${org},'config','activityRules','{"Visita":{"exigeProximo":true,"exigeResultado":true}}')`;
    await sql`insert into activities(id,organization_id,company_id,owner_id,type,status) values(${id},${org},${company},${actor},'visit','pending')`;
    await expect(finishActivity(sql,actor,id,"",next)).rejects.toThrow(/resultado/);
    await expect(finishActivity(sql,actor,id,"Feita")).rejects.toThrow(/próximo/);
    await expect(finishActivity(sql,actor,id,"Feita",{...next,companyId:actor})).rejects.toThrow();
    await expect(finishActivity(sql,actor,id,"forçar erro",next)).rejects.toThrow();
    expect(await sql`select * from activities`).toHaveLength(1);
    const results = await Promise.allSettled([finishActivity(sql,actor,id,"Feita",next),finishActivity(sql,actor,id,"Feita",next)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const rows = await sql`select * from activities order by status`;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ status:"done",next_activity_id:rows[1].id });
    expect(rows[1]).toMatchObject({ status:"pending",owner_id:actor, company_id:company });
    await sql`update activities set status='in_progress' where id=${rows[1].id}`;
    await finishActivity(sql,actor,rows[1].id,"Em andamento concluída",next);
    expect(await sql`select * from activities where status='done'`).toHaveLength(2);
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
