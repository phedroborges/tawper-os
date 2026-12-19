import "server-only";
import { checkCompanyAccess } from "./company-access";
export { checkCompanyAccess as checkQuoteAccess, companyScope as quoteScope } from "./company-access";
export { PDF_LIMIT, checkBudgetPdf } from "@/lib/budget-pdf";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { readRegistration } from "./cadastro";
import type { Session } from "./auth/session";

export async function checkProposal(session: Session, input: { companyId: string; dealId?: string; contactId?: string }) {
  const { companyId, dealId, contactId } = input;
  if (!companyId) throw new Error("Selecione a empresa.");
  await checkCompanyAccess(companyId, session);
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
