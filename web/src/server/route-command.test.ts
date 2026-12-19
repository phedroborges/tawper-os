import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, it } from "vitest";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { stopEligibility } from "@/lib/route-eligibility";
import { executeRoute } from "./route-command";

it("valida coordenadas inclusive em seleção individual e coletiva", () => {
  const c = { latitude: -23, longitude: -50, status: "ativa" };
  expect(stopEligibility({ ...c, geoPrecisao: "cidade" })).toMatchObject({ valid: true, approximate: true });
  for (const patch of [{ latitude: NaN }, { longitude: null }, { latitude: 91 }, { longitude: -185 }, { latitude: 0, longitude: 0 }, { status: "arquivada" }]) {
    expect(stopEligibility({ ...c, ...patch }).valid).toBe(false);
  }
});

// Só usa o socket local de QA. Nunca consome DATABASE_URL do projeto.
const socket = process.env.TAWPER_QA_SOCKET;
it.skipIf(!socket)("rotas em PostgreSQL descartável · rollback, reenvio, concorrência, escopo e cancelamento", async () => {
  if (!socket || !/^\/tmp\/tawper-qa\.[a-zA-Z0-9]+$/.test(socket)) throw new Error("Exige socket local de QA.");
  const opts = { host: socket, port: 55538, username: "qa", ssl: false as const, max: 3 };
  const admin = postgres({ ...opts, database: "postgres" });
  const database = "test_" + randomUUID().replaceAll("-", "");
  const sql = postgres({ ...opts, database });
  const actor = randomUUID(), other = randomUUID(), a = randomUUID(), b = randomUUID();
  const input = {
    action: "saveRoute" as const, id: randomUUID(), ownerId: actor,
    route: { data: "2099-04-06T12:00Z", regiao: "Teste", kmEstimado: 1, confirm: true,
      paradas: [a,b].map((companyId,i) => ({ companyId, objetivo: "Visita", motivo: "", horario: "2099-04-06T" + (12 + 2*i) + ":00Z" })) },
  };
  try {
    await admin`create database ${admin(database)}`;
    await sql.unsafe(`
      create schema app;
      create function app.crm_begin(uuid,text) returns void language sql as $$ select $$;
      create table memberships(organization_id uuid, profile_id uuid, role text, is_admin boolean, is_active boolean);
      create table profiles(id uuid, short_name text, is_active boolean);
      create table companies(organization_id uuid,id uuid,status text,trade_name text,owner_id uuid,latitude numeric,longitude numeric,geo_precision text);
      create table contacts(id uuid,organization_id uuid, company_id uuid, name text, whatsapp_e164 text,is_active boolean);
      create table route_plans(id uuid primary key,organization_id uuid,created_by uuid,owner_id uuid,status text,planned_date date,notes text,region_label text,estimated_km numeric);
      create table route_stops(id uuid default gen_random_uuid(),organization_id uuid,route_plan_id uuid references route_plans(id),company_id uuid,position int,objective text,reason text,scheduled_at timestamptz,activity_id uuid,unique(route_plan_id,company_id));
      create table activities(id uuid default gen_random_uuid(),organization_id uuid,company_id uuid,type text,title text,description text,owner_id uuid,due_at timestamptz,priority text,status text,origin text,created_by uuid);`);
    for (const u of [actor,other]) {
      await sql`insert into memberships values (${org},${u},'vendedor',false,true)`;
      await sql`insert into profiles values (${u},'Teste',true)`;
    }
    for (const c of [a,b]) await sql`insert into companies values (${org},${c},'active','Cliente',${actor},-23,${c === a ? -45 : null},'gps')`;
    await expect(executeRoute(sql,input,actor)).rejects.toThrow(/Parada 2/);
    for (const table of ["activities","route_plans","route_stops"]) expect(await sql`select * from ${sql(table)}`).toHaveLength(0);
    await sql`update companies set longitude=-46 where id=${b}`;
    await expect(executeRoute(sql,input,other)).rejects.toThrow(/indisponível/);
    const planned = { ...input, route: { ...input.route, confirm: false } };
    await expect(executeRoute(sql,planned,actor)).resolves.toEqual(input.id);
    await executeRoute(sql,planned,actor);
    expect(await sql`select * from activities`).toHaveLength(0);
    const confirm = { action: "confirmRoute" as const, id: input.id };
    const cancel = { action: "deleteRoute" as const, id: input.id };
    await expect(executeRoute(sql,confirm,other)).rejects.toThrow();
    await Promise.all([executeRoute(sql,confirm,actor),executeRoute(sql,confirm,actor)]);
    await executeRoute(sql,input,actor);
    expect(await sql`select * from activities`).toHaveLength(4);
    expect(await sql`select * from activities where type='visit' and origin='rule' and created_by=${actor}`).toHaveLength(2);
    await expect(executeRoute(sql,cancel,actor)).rejects.toThrow(/planejadas/);
    expect(await sql`select * from route_stops where activity_id is not null`).toHaveLength(2);
    const id = randomUUID();
    await executeRoute(sql,{ ...planned,id },actor);
    await executeRoute(sql,{ ...cancel,id },actor);
    await expect(executeRoute(sql,{ ...confirm,id },actor)).rejects.toThrow(/cancelada/);
    expect(await sql`select * from activities`).toHaveLength(4);
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
