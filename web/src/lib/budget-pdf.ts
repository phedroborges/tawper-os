import { PDFDocument } from "pdf-lib";

export const EXECUTIVE_PAGES = 9;
export const PDF_LIMIT = 10 * 1024 * 1024;
export async function openBudgetPdf(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > PDF_LIMIT) throw new Error("O PDF deve ter entre 1 byte e 10 MiB.");
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new Error("O arquivo precisa ser um PDF válido.");
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: true })
    .catch(() => { throw new Error("PDF inválido ou corrompido."); });
  if (pdf.isEncrypted) throw new Error("PDF protegido. Anexe uma versão sem senha.");
  if (!pdf.getPageCount()) throw new Error("O PDF não contém páginas.");
  return pdf;
}

export async function checkBudgetPdf(bytes: Uint8Array) {
  return (await openBudgetPdf(bytes)).getPageCount();
}
