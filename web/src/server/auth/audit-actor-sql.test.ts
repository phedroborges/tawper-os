import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, it } from "vitest";

const MIGRATION_0035 = resolve(process.cwd(), "../supabase/migrations/20261222190000_0035_auditoria_autor_header.sql");
const socket = process.env.TAWPER_QA_SOCKET;

it.skipIf(!socket)("migration 0035 lê x-tawper-actor somente sob service_role e preserva precedência", async () => {
  if (!socket || !/^\/tmp\/tawper-qa\.[a-zA-Z0-9]+$/.test(socket)) throw new Error("Exige socket local de QA.");
  const opts = { host: socket, port: 55538, username: "qa", ssl: false as const };
  const admin = postgres({ ...opts, database: "postgres" });
  const database = "test_" + randomUUID().replaceAll("-", "");
  const sql = postgres({ ...opts, database });
  const headerActor = randomUUID();
  const txActor = randomUUID();
  const jwtActor = randomUUID();

  try {
    await admin`create database ${admin(database)}`;
    await sql.unsafe(`
      create schema if not exists app;
      create schema if not exists auth;
      create type public.actor_type as enum ('user', 'ai', 'integration', 'automation', 'system');
      create or replace function app.try_uuid(p text) returns uuid language plpgsql immutable as $$
      begin return p::uuid; exception when others then return null; end $$;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select app.try_uuid(nullif(current_setting('request.jwt.claim.sub', true), ''))
      $$;
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      end $$;
      grant usage on schema app, auth, public to service_role, authenticated;
    `);
    await sql.unsafe(readFileSync(MIGRATION_0035, "utf8"));
    await sql.unsafe(`grant execute on all functions in schema app, auth to service_role, authenticated;`);

    // 1. Sob service_role, x-tawper-actor e x-tawper-actor-type são reconhecidos.
    const [asService] = await sql.begin(async (tx) => {
      await tx.unsafe(`set local role service_role`);
      await tx`select set_config('request.headers', ${JSON.stringify({ "x-tawper-actor": headerActor, "x-tawper-actor-type": "ai" })}, true)`;
      return tx`select app.actor_uid() as uid, app.current_actor_type()::text as kind`;
    });
    expect(asService).toEqual({ uid: headerActor, kind: "ai" });

    // 2. Sob authenticated, cabeçalho forjado é ignorado (não permite spoofing).
    const [asAuthSpoof] = await sql.begin(async (tx) => {
      await tx.unsafe(`set local role authenticated`);
      await tx`select set_config('request.headers', ${JSON.stringify({ "x-tawper-actor": headerActor, "x-tawper-actor-type": "ai" })}, true)`;
      return tx`select app.actor_uid() as uid, app.current_actor_type()::text as kind`;
    });
    expect(asAuthSpoof).toEqual({ uid: null, kind: "system" });

    // 3. Precedência: app.actor_id (crm_begin) vence o cabeçalho; auth.uid() vence ambos.
    const [crmWins] = await sql.begin(async (tx) => {
      await tx.unsafe(`set local role service_role`);
      await tx`select set_config('request.headers', ${JSON.stringify({ "x-tawper-actor": headerActor })}, true)`;
      await tx`select set_config('app.actor_id', ${txActor}, true)`;
      return tx`select app.actor_uid() as uid, app.current_actor_type()::text as kind`;
    });
    expect(crmWins).toEqual({ uid: txActor, kind: "user" });

    const [jwtWins] = await sql.begin(async (tx) => {
      await tx.unsafe(`set local role service_role`);
      await tx`select set_config('request.headers', ${JSON.stringify({ "x-tawper-actor": headerActor })}, true)`;
      await tx`select set_config('app.actor_id', ${txActor}, true)`;
      await tx`select set_config('request.jwt.claim.sub', ${jwtActor}, true)`;
      return tx`select app.actor_uid() as uid`;
    });
    expect(jwtWins).toEqual({ uid: jwtActor });

    // 4. Cabeçalho inválido ou JSON malformado nunca gera erro.
    const [malformed] = await sql.begin(async (tx) => {
      await tx.unsafe(`set local role service_role`);
      await tx`select set_config('request.headers', 'not-json', true)`;
      return tx`select app.actor_uid() as uid, app.current_actor_type()::text as kind`;
    });
    expect(malformed).toEqual({ uid: null, kind: "system" });
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
