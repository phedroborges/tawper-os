import "server-only";
import type postgres from "postgres";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { baseStage, stageRuleKey, type StageRule } from "@/lib/config";
import { FUNNELS, stageIndex, type Criterion } from "@/lib/constants";
import { stageKeyToUi, requirementUiKey } from "@/lib/crm-map";
import { validateConfig } from "@/lib/validate-config";
import { regionForUf } from "@/lib/regions";
import type { FunnelId, ActivityType, Prioridade } from "@/lib/types";
import { activityTypes, activityPriority } from "./activity-map";

type Step = {
  dealId:string; toStageId:string; expectedAt?:string; checks?:Record<string,boolean>;
  tarefas?:{titulo:string; tipo:ActivityType; dueAt:string; prioridade?:Prioridade; descricao?:string; companyId:string}[];
};

/** A interface consolida duas chaves históricas de apresentação na mesma coluna. */
export function validateTransition(funnel: FunnelId, source: string, target: string, rules: Record<string,StageRule>) {
  const current = stageKeyToUi(source);
  const index = stageIndex(funnel,current);
  const next = FUNNELS[funnel].stages[index+1];
  const base = baseStage(funnel,current);
  if (!base || index < 0 || !next || next.terminal || stageKeyToUi(target) !== next.id)
    throw new Error("Avance uma etapa por vez e registre o ganho separadamente.");
  const rule = rules[stageRuleKey(funnel,current)] ?? {};
  const off = new Set(rule.removidos);
  const extras: Criterion[] = (rule.extras ?? []).map(e => ({...e,kind:"check"}));
  return [...base.criterios.filter(c => !off.has(c.id)), ...extras];
}

export async function verifyStep(tx: postgres.TransactionSql, input: Step, fromId: string) {
  const [deal] = await tx`
    select o.company_id, o.owner_id, o.stage_id, f.key as funnel, s.key as stage, c.status,
      c.city, c.state, c.industry, c.harvesters_count, c.press_type, c.current_brand, c.potential,
      exists(select 1 from public.contacts ct where ct.organization_id=o.organization_id and ct.company_id=c.id and ct.is_active) as has_contact
    from public.opportunities o join public.companies c on c.organization_id=o.organization_id and c.id=o.company_id
    join public.funnels f on f.id=o.funnel_id and f.organization_id=o.organization_id
    join public.stages s on s.id=o.stage_id and s.organization_id=o.organization_id
    where o.organization_id=${org} and o.id=${input.dealId} and o.status='open'
      and o.stage_entered_at=${input.expectedAt ?? null}::text::timestamptz for update of o for share of c`;
  if (!deal || deal.stage_id !== fromId || deal.status !== "active") throw new Error("A oportunidade mudou ou não está ativa. Atualize o funil.");
  const [settings] = await tx`select label from public.reference_options where organization_id=${org}
    and list_key='config' and value='stageRules' for share`;
  const rules = settings ? JSON.parse(settings.label) : {};
  if (validateConfig("stageRules",rules)) throw new Error("Revise as regras das etapas.");
  const criteria = validateTransition(deal.funnel,deal.stage,input.toStageId,rules);
  const fields: Record<string,unknown> = {
    cidade:deal.city && deal.state,regiao:regionForUf(deal.state),ramo:deal.industry,colhedoras:Number(deal.harvesters_count),
    prensa:deal.press_type,marcaAtual:deal.current_brand,potencial:deal.potential,
  };
  const requirements = await tx`
    select r.key,v.is_met from public.stage_requirements r
    left join public.opportunity_requirement_values v on v.requirement_id=r.id and v.opportunity_id=${input.dealId}
    where r.organization_id=${org} and r.stage_id=${deal.stage_id} and r.kind='check'`;
  const met = new Set(requirements.filter(r => r.is_met).map(r => requirementUiKey(r.key)));
  const confirmed = new Set<string>();
  for (const item of criteria) {
    const ok = item.kind === "field" ? fields[item.id] : item.kind === "contact" ? deal.has_contact :
      met.has(item.id) || input.checks?.[item.id] === true;
    if (!ok) throw new Error("Critério pendente: " + item.label);
    if (item.kind === "check" && !met.has(item.id)) confirmed.add(item.id);
  }
  const keys = requirements.filter(r => confirmed.has(requirementUiKey(r.key))).map(r => r.key as string);
  const labels = criteria.filter(c => confirmed.has(c.id)).map(c => c.label);
  if (!input.tarefas?.length) {
    const [task] = await tx`select id from public.activities where organization_id=${org} and company_id=${deal.company_id}
      and status in ('pending','in_progress') limit 1 for share`;
    if (!task) throw new Error("Defina uma tarefa para a próxima etapa.");
  }
  return { keys, labels, companyId:String(deal.company_id), ownerId:String(deal.owner_id) };
}

export async function createStepTasks(tx: postgres.TransactionSql, input: Step, actor: string | null, owner: string, company: string) {
  for (const task of input.tarefas ?? []) {
    if (task.companyId !== company || !task.titulo?.trim() || !Object.hasOwn(activityTypes,task.tipo) ||
      !Object.hasOwn(activityPriority, task.prioridade ?? "Média") || !Number.isFinite(Date.parse(task.dueAt))) throw new Error("Confira os dados da tarefa de etapa.");
    await tx`insert into public.activities(organization_id,company_id,opportunity_id,type,title,description,owner_id,due_at,priority,status,origin,created_by)
      values(${org},${company},${input.dealId},${activityTypes[task.tipo]},${task.titulo.trim()},${task.descricao || null},
        ${owner},${new Date(task.dueAt)},${activityPriority[task.prioridade ?? "Média"]},'pending','rule',${actor})`;
  }
}
