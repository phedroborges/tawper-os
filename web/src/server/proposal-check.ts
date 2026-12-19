import "server-only";
import { checkCompanyAccess } from "./company-access";
export { checkCompanyAccess as checkQuoteAccess, companyScope as quoteScope } from "./company-access";
import { PDFDocument } from "pdf-lib";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { readRegistration } from "./cadastro";
import type { Session } from "./auth/session";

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
