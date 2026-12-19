import "server-only";
import { isManager, isAdmin } from "@/lib/constants";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { AuthError, type Session } from "./auth/session";
import type { Command } from "./commands";

export function denyAccess(): never {
  const err = new AuthError("Conta indisponível para esta conta.");
  err.status = 403;
  throw err;
}

/** Mesma visibilidade da carteira do CRM, conferida de novo antes da escrita. */
export async function companyScope(companyIds: string[], session: Session) {
  const ids = [...new Set(companyIds)];
  if (isManager(session)) return new Set(ids);
  const sb = getSupabaseAdmin();
  const visible = new Set<string>();
  for (let start = 0; start < ids.length; start += 80) {
    const batch = ids.slice(start, start + 80);
    const [own, deals, routes] = await Promise.all([
      sb.from("companies").select("id").eq("organization_id", TAWPER_ORG_ID).eq("owner_id", session.userId).in("id", batch),
      sb.from("opportunities").select("company_id").eq("organization_id", TAWPER_ORG_ID).eq("owner_id", session.userId).in("company_id", batch),
      sb.from("sales_route_companies").select("company_id,sales_routes!inner(owner_id,organization_id)")
        .eq("organization_id", TAWPER_ORG_ID).eq("sales_routes.organization_id", TAWPER_ORG_ID)
        .eq("sales_routes.owner_id", session.userId).in("company_id", batch),
    ]);
    if (own.error || deals.error || routes.error) denyAccess();
    own.data.forEach(r => visible.add(r.id));
    for (const r of [...deals.data, ...routes.data]) visible.add(r.company_id);
  }
  return visible;
}

export async function checkCompanyAccess(companyId: string, session: Session) {
  if (!(await companyScope([companyId], session)).has(companyId)) denyAccess();
}

export function checkWritePolicy(status: string, session: Session, action: string) {
  if (["restoreCompany","archiveCompany","deleteCompany"].includes(action) && !isAdmin(session)) denyAccess();
  if (action === "restoreCompany") {
    if (status !== "archived") throw new Error("Esta conta já saiu do arquivo. Atualize a ficha.");
    return;
  }
  if (["archived", "merged"].includes(status)) throw new Error("Conta arquivada ou unificada. Atualize a ficha antes de continuar.");
}

export async function checkCompanyWrite(session: Session, action: string, ref: {
  companyId?: string; dealId?: string; activityId?: string;
}) {
  const sb = getSupabaseAdmin();
  let companyId = ref.companyId;
  for (const [table,id] of [["opportunities",ref.dealId],["activities",ref.activityId]] as const) {
    if (!id) continue;
    const link = await sb.from(table).select("company_id").eq("organization_id", TAWPER_ORG_ID).eq("id", id).maybeSingle();
    if (link.error || !link.data || (companyId && link.data.company_id !== companyId)) denyAccess();
    companyId = link.data.company_id;
  }
  if (!companyId) denyAccess();
  await checkCompanyAccess(companyId, session);
  const res = await sb.from("companies").select("status").eq("organization_id", TAWPER_ORG_ID).eq("id",companyId).maybeSingle();
  if (res.error || !res.data) denyAccess();
  checkWritePolicy(res.data.status, session, action);
}

export async function checkCommand(session: Session, cmd: Command) {
  const companyId = "companyId" in cmd ? cmd.companyId : "existingId" in cmd ? cmd.existingId : undefined;
  await checkCompanyWrite(session,cmd.command,{
    companyId, dealId: "dealId" in cmd ? cmd.dealId : undefined, activityId: "activityId" in cmd ? cmd.activityId : undefined,
  });
}
