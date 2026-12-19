import "server-only";
import postgres from "postgres";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { businessDate } from "@/lib/dates";
import { MAX_STOPS, stopEligibility } from "@/lib/route-eligibility";
import { visitRouteDescription, visitConfirmationText } from "@/lib/route-text";
import { confirmationDue } from "@/lib/route-schedule";
import { canonicalWhatsApp } from "@/lib/br-ids";
import type { RouteInput } from "./routes";

type Command =
  | { action: "saveRoute"; id: string; ownerId: string; route: RouteInput }
  | { action: "confirmRoute" | "deleteRoute"; id: string };

const uuid = (id: string) => typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);

function validateRoute(input: RouteInput) {
  if (!Array.isArray(input?.paradas) || !input.paradas.length || input.paradas.length > MAX_STOPS ||
      new Set(input.paradas.map(p => p.companyId)).size !== input.paradas.length) throw new Error("Informe de 1 a 25 paradas distintas.");
  if (!Number.isFinite(input.kmEstimado) || input.kmEstimado < 0 || !input.regiao?.trim()) throw new Error("Revise a região e a distância.");
  let last = 0;
  for (const p of input.paradas) {
    const date = Date.parse(p.horario ?? "");
    if (!uuid(p.companyId) || !p.objetivo?.trim() || !Number.isFinite(date) || date <= last) throw new Error("Revise os clientes e horários da rota.");
    last = date;
  }
  if (!Number.isFinite(Date.parse(input.data)) || businessDate(input.data) !== businessDate(input.paradas[0].horario!)) throw new Error("Data da rota divergente da primeira visita.");
}

// Calcula o dia útil na hora civil de São Paulo mesmo se o processo Node estiver em UTC.
function confirmationAt(visit: Date, now: Date) {
  const civil = new Date(businessDate(visit) + "T12:00:00");
  const due = confirmationDue(civil, new Date(0));
  const day = [due.getFullYear(), String(due.getMonth()+1).padStart(2,"0"), String(due.getDate()).padStart(2,"0")].join("-");
  return new Date(Math.max(+now, Date.parse(day + "T09:00:00-03:00")));
}

/** Uma transação por comando. O ID criado no rascunho é reutilizado se a resposta se perder. */
export async function executeRoute(sql: postgres.Sql, cmd: Command, actor: string) {
  if (!uuid(cmd.id) || !uuid(actor)) throw new Error("Identificação de rota ou sessão inválida.");
  const id = cmd.id;
  if (cmd.action === "saveRoute") validateRoute(cmd.route);
  return sql.begin(async tx => {
    await tx`select app.crm_begin(${actor}::uuid, 'user')`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${id}::text, 0))`;
    const [member] = await tx`select role, is_admin from public.memberships where organization_id=${org} and profile_id=${actor} and is_active for share`;
    if (!member) throw new Error("Sessão sem vínculo ativo.");
    const manager = member.is_admin || member.role === "admin" || member.role === "gestor";
    const [plan] = await tx`select owner_id, created_by, status, notes, planned_date::text from public.route_plans where organization_id=${org} and id=${id} for update`;
    const input = cmd.action === "saveRoute" ? cmd.route : undefined;
    const owner = cmd.action === "saveRoute" ? cmd.ownerId : plan?.owner_id;
    if (!uuid(owner) || (!manager && owner !== actor)) throw new Error("Rota indisponível para este usuário.");
    if (input && plan && (plan.created_by !== actor || plan.owner_id !== owner || plan.planned_date !== businessDate(input.data))) throw new Error("Identificador já utilizado por outro plano.");
    if (cmd.action === "deleteRoute") {
      if (plan.status === "cancelled") return id;
      if (plan.status !== "planned") throw new Error("Somente rotas planejadas podem ser canceladas.");
      await tx`update public.route_plans set status='cancelled' where organization_id=${org} and id=${id} and status='planned'`;
      return id;
    }
    if (plan && !["planned","confirmed"].includes(plan.status)) throw new Error("A rota já foi encerrada ou cancelada.");
    const [seller] = await tx`select p.short_name from public.memberships m join public.profiles p on p.id=m.profile_id
      where m.organization_id=${org} and m.profile_id=${owner} and m.is_active and p.is_active for share`;
    if (!seller) throw new Error("Responsável inativo.");
    if (input && !plan) {
      await tx`insert into public.route_plans (id,organization_id,owner_id,planned_date,status,estimated_km,notes,region_label,created_by)
        values (${id},${org},${owner},${businessDate(input.data)},'planned',${input.paradas.length === 1 ? null : input.kmEstimado},${input.descricao?.slice(0,4000) ?? null},${input.regiao.slice(0,80)},${actor})`;
      await tx`insert into public.route_stops ${tx(input.paradas.map((p,i) => ({
        organization_id: org, route_plan_id: id, company_id: p.companyId, position: i+1,
        objective: p.objetivo, reason: p.motivo || null, scheduled_at: p.horario!,
      })))}`;
    }
    const stops = await tx`select s.id, s.company_id, s.scheduled_at, s.activity_id, c.status, c.latitude, c.longitude, c.geo_precision, c.trade_name, c.owner_id
      from public.route_stops s join public.companies c on c.organization_id=s.organization_id and c.id=s.company_id
      where s.organization_id=${org} and s.route_plan_id=${id} order by s.position for update of s for share of c`;
    if (!stops.length || stops.length > MAX_STOPS) throw new Error("Revise as paradas do plano.");
    if (input && (input.paradas.length !== stops.length || stops.some((s,i) => s.company_id !== input.paradas[i].companyId || +new Date(s.scheduled_at) !== Date.parse(input.paradas[i].horario!)))) throw new Error("O plano foi alterado. Recarregue as rotas.");
    if (plan?.status === "confirmed") return id;
    const confirm = cmd.action === "confirmRoute" || input?.confirm === true;
    const now = new Date();
    for (const [index, s] of stops.entries()) {
      if (!manager && s.owner_id !== actor) throw new Error("Cliente fora da carteira.");
      const check = stopEligibility({ status: s.status, geoPrecisao: s.geo_precision,
        latitude: s.latitude == null ? null : Number(s.latitude), longitude: s.longitude == null ? null : Number(s.longitude) });
      if (!check.valid) throw new Error(`Parada ${index + 1} · ${check.reason}.`);
      if (s.activity_id || !s.scheduled_at) throw new Error("Plano com visita já vinculada ou sem horário. Revise antes de confirmar.");
      const visit = new Date(s.scheduled_at);
      if (visit <= now) throw new Error("O horário da visita já passou. Revise a agenda.");
      if (!confirm) continue;
      const [contact] = await tx`select name, whatsapp_e164 from public.contacts where organization_id=${org} and company_id=${s.company_id} and is_active order by whatsapp_e164 is null, id limit 1`;
      const text = visitConfirmationText(contact?.name, visit, seller.short_name);
      const link = contact?.whatsapp_e164 ? `\nEnviar: https://wa.me/${canonicalWhatsApp(contact.whatsapp_e164)}?text=${encodeURIComponent(text)}` : "";
      // Só atividades internas. Nenhum envio ao cliente.
      const rows = await tx`insert into public.activities
        (organization_id,company_id,type,title,description,owner_id,due_at,priority,status,origin,created_by)
        values (${org},${s.company_id},'visit',${"Visita: " + s.trade_name},${visitRouteDescription(plan?.notes ?? input?.descricao ?? "",index,stops.length)},${owner},${visit},'medium','pending','rule',${actor}),
        (${org},${s.company_id},'whatsapp',${"Confirmar visita: " + s.trade_name},${text+link},${owner},${confirmationAt(visit, now)},'high','pending','rule',${actor})
        returning id, type`;
      const activityId = rows.find(r => r.type === "visit")?.id;
      if (!activityId) throw new Error("Não foi possível criar a visita.");
      await tx`update public.route_stops set activity_id=${activityId} where organization_id=${org} and id=${s.id}`;
    }
    if (confirm) await tx`update public.route_plans set status='confirmed' where organization_id=${org} and id=${id} and status='planned'`;
    return id;
  });
}

export async function routeCommand(cmd: Command, actor: string) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Conexão transacional de rotas indisponível.");
  const sql = postgres(url, { max: 1, ssl: "require", connect_timeout: 8 });
  try {
    return await executeRoute(sql, cmd, actor);
  } catch (error) {
    if (error instanceof Error && !("code" in error)) throw error;
    throw new Error("Não foi possível concluir a operação no banco. Confira o plano antes de repetir.");
  } finally {
    await sql.end();
  }
}
