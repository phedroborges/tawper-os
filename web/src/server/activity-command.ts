import "server-only";
import postgres from "postgres";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { activityRuleFor, parseConfig } from "@/lib/config";
import { validateConfig } from "@/lib/validate-config";
import type { ActivityType, Prioridade } from "@/lib/types";

export const activityTypes: Record<ActivityType,string> = {
  Ligação:"call", WhatsApp:"whatsapp", "E-mail":"email", Visita:"visit", Reunião:"meeting",
  Cotação:"quote", Homologação:"homologation", Cadastro:"registration", Suporte:"support", Outro:"other",
};
export const activityPriority = { Alta:"high", Média:"medium", Baixa:"low" };

type Next = { tipo: ActivityType; titulo: string; dueAt: string; prioridade?: Prioridade; companyId: string; descricao?: string };
export async function finishActivity(sql: postgres.Sql, actor: string, id: string, result: string, next?: Next) {
  return sql.begin(async tx => {
    await tx`select app.crm_begin(${actor}::uuid,'user')`;
    const [activity] = await tx`
      select a.status, a.company_id, a.opportunity_id, a.owner_id, a.type, c.status as company_status
      from public.activities a join public.companies c on c.id=a.company_id and c.organization_id=a.organization_id
      where a.id=${id} and a.organization_id=${org} for update of a for share of c`;
    if (!activity || activity.status !== "pending") throw new Error("A atividade já foi alterada. Atualize a agenda.");
    if (["archived","merged"].includes(activity.company_status)) throw new Error("Cliente fora da carteira operacional.");
    const [raw] = await tx`select label from public.reference_options where organization_id=${org}
      and list_key='config' and value='activityRules' for share`;
    const rules = raw ? JSON.parse(raw.label) : {};
    if (validateConfig("activityRules", rules)) throw new Error("Confira a configuração das atividades.");
    const type = (Object.keys(activityTypes) as ActivityType[]).find(t => activityTypes[t] === activity.type) ?? "Outro";
    const rule = activityRuleFor(parseConfig({ activityRules:rules }), type);
    if (typeof result !== "string" || (rule.exigeResultado && !result.trim())) throw new Error("Descreva o resultado da atividade.");
    if (rule.exigeProximo && !next) throw new Error("Informe o próximo passo.");
    let nextId: string | null = null;
    if (next) {
      if (next.companyId !== activity.company_id || !next.titulo?.trim() || !Number.isFinite(Date.parse(next.dueAt)) ||
          !Object.hasOwn(activityTypes,next.tipo) || !Object.hasOwn(activityPriority,next.prioridade ?? "Média")) throw new Error("Revise os dados do próximo passo.");
      const [row] = await tx`
        insert into public.activities(organization_id,company_id,opportunity_id,type,title,description,owner_id,due_at,priority,status,origin,created_by)
        values(${org},${activity.company_id},${activity.opportunity_id},${activityTypes[next.tipo]},${next.titulo.trim()},
          ${next.descricao || null},${activity.owner_id},${new Date(next.dueAt)},${activityPriority[next.prioridade ?? "Média"]},'pending','manual',${actor})
        returning id`;
      if (!row) throw new Error("Falha ao agendar a próxima atividade.");
      nextId = row.id;
    }
    const changed = await tx`update public.activities set status='done', outcome=${result.trim() || "Concluída"},
      completed_at=now(), next_activity_id=${nextId} where id=${id} and organization_id=${org} and status='pending' returning id`;
    if (!changed.length) throw new Error("Não foi possível concluir a atividade.");
    return nextId;
  });
}

export async function finishUserActivity(actor: string, id: string, result: string, next?: Next) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Conexão para atividades indisponível.");
  const sql = postgres(url, { max:1, connect_timeout:8, ssl:"require" });
  try {
    return await finishActivity(sql, actor, id, result, next);
  } catch (err) {
    if (err instanceof Error && !("code" in err)) throw err;
    throw new Error("Confira o estado da agenda antes de repetir a operação.");
  } finally {
    await sql.end();
  }
}
