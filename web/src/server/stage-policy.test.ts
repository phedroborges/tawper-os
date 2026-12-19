import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { expect, it } from "vitest";
import { dealRisks, isStagnant, type Data } from "@/lib/selectors";
import type { Deal } from "@/lib/types";
import { checklistFromRequirements } from "@/lib/crm-map";
import { createStepTasks, verifyStep, validateTransition } from "./stage-policy";

it("duas etapas históricas, uma coluna, sem inventar confirmações", () => {
  for (const stage of ["apresentacao_empresa","apresentacao_tecnica"]) {
    expect(validateTransition("aquisicao",stage,"cadastro",{}).map(c => c.id)).toEqual(["apresentacao_realizada","interesse_tecnico"]);
    expect(() => validateTransition("aquisicao",stage,"homologacao",{})).toThrow();
    expect(() => validateTransition("aquisicao",stage,"lead",{})).toThrow();
  }
  const checks = checklistFromRequirements([{ key:"presentation_done",isMet:true },{key:"interest_confirmed",isMet:false}]);
  expect(checks.apresentacao_realizada).toBe(true);
  expect(checks.interesse_tecnico).toBeUndefined();
  expect(checks.technical_need).toBeUndefined();
});

it("considera a configuração vigente sem modificar regras de outras sessões", () => {
  const criteria = validateTransition("aquisicao","apresentacao","cadastro",{
    "aquisicao:apresentacao":{ removidos:["interesse_tecnico"],extras:[{id:"e1",label:"Novo critério"}] },
  });
  expect(criteria.map(c => c.id)).toEqual(["apresentacao_realizada","e1"]);
  expect(validateTransition("aquisicao","apresentacao","cadastro",{}).at(-1)?.id).toBe("interesse_tecnico");
});

it("prazo de 21 dias, dependências e espera", () => {
  const deal = { status:"aberta",companyId:"c",stageEnteredAt:"2026-01-01T12:00Z",stageId:"apresentacao",funnel:"aquisicao" } as Deal;
  const now = new Date("2026-01-23T12:00Z");
  expect(isStagnant(deal,new Date("2026-01-22T12:00Z"))).toBe(false);
  expect(isStagnant(deal,now)).toBe(true);
  const data = { companies:[{id:"c",status:"ativa"},{id:"i"}], activities:[] } as unknown as Data;
  expect(dealRisks(data,deal,now)).toEqual(["Sem próximo passo","Etapa acima do prazo"]);
  data.companies[0].influenciadoraId="i";
  expect(dealRisks(data,deal,now)).toEqual(["Sem próximo passo"]);
  data.companies[0].status="espera";
  expect(dealRisks(data,deal,now)).toEqual([]);
});

const socket = process.env.TAWPER_QA_SOCKET;
it.skipIf(!socket)("confere versão e critérios antes de criar tarefas da etapa no PostgreSQL", async () => {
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
      create table opportunities(organization_id uuid,id uuid,company_id uuid,owner_id uuid,stage_id uuid,funnel_id uuid,status text,stage_entered_at timestamptz);
      create table companies(organization_id uuid,id uuid,status text,city text,state text,industry text,harvesters_count int,press_type text,current_brand text,potential text);
      create table contacts(organization_id uuid,company_id uuid,is_active boolean);
      create table funnels(organization_id uuid,id uuid,key text);
      create table stages(organization_id uuid,id uuid,key text);
      create table reference_options(organization_id uuid,list_key text,value text,label text);
      create table stage_requirements(organization_id uuid,id uuid default gen_random_uuid(),stage_id uuid,key text,kind text);
      create table opportunity_requirement_values(requirement_id uuid,opportunity_id uuid,is_met boolean);
      create table activities(id uuid default gen_random_uuid(),organization_id uuid,company_id uuid,opportunity_id uuid,type text,title text,
        description text,owner_id uuid,due_at timestamptz,priority text,status text,origin text,created_by uuid);
    `);
    const stage = randomUUID(), funnel = randomUUID(), at = "2026-12-19T12:00:00.654321Z";
    await sql`insert into companies(organization_id,id,status,state) values(${org},${company},'active','PR')`;
    await sql`insert into funnels values(${org},${funnel},'aquisicao')`;
    await sql`insert into stages values(${org},${stage},'apresentacao_empresa')`;
    await sql`insert into opportunities values(${org},${id},${company},${actor},${stage},${funnel},'open',${at}::text::timestamptz)`;
    await sql`insert into stage_requirements(organization_id,stage_id,key,kind)
      values (${org},${stage},'presentation_done','check'), (${org},${stage},'interest_confirmed','check'), (${org},${stage},'technical_need','check')`;
    const step = {dealId:id,toStageId:"cadastro",expectedAt:at,checks:{apresentacao_realizada:true,interesse_tecnico:true}};
    await expect(sql.begin(tx => verifyStep(tx,{...step,expectedAt:at.replace("4321","4320")},stage))).rejects.toThrow(/mudou/);
    await expect(sql.begin(tx => verifyStep(tx,{...step,checks:{}},stage))).rejects.toThrow(/pendente/);
    await expect(sql.begin(tx => verifyStep(tx,step,stage))).rejects.toThrow(/tarefa/);
    const create = (tarefas: typeof next[]) => sql.begin(async tx => {
      const input = {...step,tarefas};
      const data = await verifyStep(tx,input,stage);
      await createStepTasks(tx,input,actor,data.ownerId,data.companyId);
      return data.keys;
    });
    await expect(create([next,{...next,companyId:actor}])).rejects.toThrow(/tarefa/);
    expect(await sql`select * from activities`).toHaveLength(0);
    expect((await create([next])).sort()).toEqual(["interest_confirmed","presentation_done"]);
    expect(await sql`select * from activities where opportunity_id=${id} and owner_id=${actor}`).toHaveLength(1);
    await sql`update companies set status='archived'`;
    await expect(create([next])).rejects.toThrow(/ativa/);
  } finally {
    await sql.end();
    await admin`drop database if exists ${admin(database)}`;
    await admin.end();
  }
});
