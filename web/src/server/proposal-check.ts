import "server-only";
import { isManager } from "@/lib/constants";
import { PDFDocument } from "pdf-lib";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { readRegistration } from "./cadastro";
import { AuthError, type Session } from "./auth/session";

export const PDF_LIMIT = 10 * 1024 * 1024;
export async function checkBudgetPdf(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > PDF_LIMIT) throw new Error("O PDF deve ter entre 1 byte e 10 MiB.");
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new Error("O arquivo precisa ser um PDF válido.");
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: true })
    .catch(() => { throw new Error("PDF inválido ou corrompido."); });
  if (pdf.isEncrypted) throw new Error("PDF protegido. Anexe uma versão sem senha.");
  if (!pdf.getPageCount()) throw new Error("O PDF não contém páginas.");
  return pdf.getPageCount();
}

export function denyQuoteAccess(): never {
  const err = new AuthError("Orçamento indisponível para esta conta.");
  err.status = 403;
  throw err;
}

/** Mesma visibilidade da carteira do CRM, conferida de novo antes da escrita. */
export async function quoteScope(companyIds: string[], session: Session) {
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
    if (own.error || deals.error || routes.error) denyQuoteAccess();
    own.data.forEach(r => visible.add(r.id));
    for (const r of [...deals.data, ...routes.data]) visible.add(r.company_id);
  }
  return visible;
}

export async function checkQuoteAccess(companyId: string, session: Session) {
  if (!(await quoteScope([companyId], session)).has(companyId)) denyQuoteAccess();
}

export async function checkProposal(session: Session, input: { companyId: string; dealId?: string; contactId?: string }) {
  const { companyId, dealId, contactId } = input;
  if (!companyId) throw new Error("Selecione a empresa.");
  await checkQuoteAccess(companyId, session);
  const { c, cad, contacts } = await readRegistration(companyId);
  if (!["active", "standby"].includes(c.status)) throw new Error("Cliente fora da carteira operacional.");
  if (contactId && !contacts.some(ct => ct.id === contactId)) throw new Error("Selecione um contato ativo desta empresa.");
  if (dealId) {
    const deal = await getSupabaseAdmin().from("opportunities").select("id").eq("organization_id", TAWPER_ORG_ID)
      .eq("company_id", companyId).eq("id", dealId).eq("status", "open").maybeSingle();
    if (deal.error || !deal.data) throw new Error("A oportunidade não está aberta nesta empresa. Atualize a ficha.");
  }
  return cad;
}
