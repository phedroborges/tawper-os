import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { checkBudgetPdf, checkProposal, PDF_LIMIT } from "./proposal-check";
import { readRegistration } from "./cadastro";

vi.mock("./cadastro", () => ({ readRegistration: vi.fn() }));
const manager = { userId: "test", role: "gestor" as const, exp: 0 };
const registration = (status: string, complete: boolean) => ({
  c: { status }, contacts: [{ id: "ativo" }], cad: { complete, missing: complete ? [] : [{ key: "rota" }] },
}) as unknown as Awaited<ReturnType<typeof readRegistration>>;

describe("pré-validação de propostas", () => {
  it("reconsulta o cadastro em cada tentativa, mesmo depois de 8/8", async () => {
    vi.mocked(readRegistration).mockResolvedValueOnce(registration("active", true))
      .mockResolvedValueOnce(registration("active", false))
      .mockResolvedValueOnce(registration("archived", true))
      .mockResolvedValueOnce(registration("active", true));
    const input = { companyId: "c1", contactId: "ativo" };
    expect((await checkProposal(manager, input)).complete).toBe(true);
    expect((await checkProposal(manager, input)).complete).toBe(false);
    await expect(checkProposal(manager, input)).rejects.toThrow(/carteira/);
    await expect(checkProposal(manager, { ...input, contactId: "outro" })).rejects.toThrow(/contato/);
  });
  it("aceita PDF de duas páginas e o limite inclusivo", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    const bytes = await pdf.save();
    expect(await checkBudgetPdf(bytes)).toBe(2);
    const limit = new Uint8Array(PDF_LIMIT).fill(32);
    limit.set(bytes);
    expect(await checkBudgetPdf(limit)).toBe(2);
  });
  it("rejeita PDF vazio, corrompido, protegido, sem páginas e acima do limite", async () => {
    const pdf = await PDFDocument.create();
    const empty = await pdf.save({ addDefaultPage: false });
    await expect(checkBudgetPdf(empty)).rejects.toThrow(/páginas/);
    for (const invalid of [new Uint8Array(), new Uint8Array(PDF_LIMIT+1), new TextEncoder().encode("imagem"), new TextEncoder().encode("%PDF-1.7")]) {
      await expect(checkBudgetPdf(invalid)).rejects.toThrow();
    }
    pdf.addPage();
    const original = new TextDecoder("latin1").decode(await pdf.save({ useObjectStreams: false }));
    const protectedPdf = original.replace("trailer\n<<", "trailer\n<< /Encrypt << /Filter /Standard >>");
    await expect(checkBudgetPdf(new TextEncoder().encode(protectedPdf))).rejects.toThrow(/protegido/);
  });
});
