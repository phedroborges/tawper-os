import { describe, expect, it } from "vitest";
import { buildProposalPdfFileName, buildTextOptionsList, slugFileName } from "./assets";

describe("propostas/_components/assets", () => {
  it("normaliza slugs removendo acentos, caracteres especiais e limitando tamanho", () => {
    expect(slugFileName("Usina São João · Filial 01")).toBe("Usina-Sao-Joao-Filial-01");
    expect(slugFileName("   ---   ")).toBe("Tawper");
    expect(slugFileName("A".repeat(80)).length).toBe(48);
  });

  it("monta nome de arquivo PDF seguro com fallbacks", () => {
    expect(buildProposalPdfFileName("PROP-2026-001", "Usina Santa Fé")).toBe(
      "Proposta-Executiva-PROP-2026-001-Usina-Santa-Fe.pdf",
    );
    expect(buildProposalPdfFileName("", "")).toBe("Proposta-Executiva-Tawper-Cliente.pdf");
  });

  it("mantém valor customizado no topo quando fora da lista padrão", () => {
    expect(buildTextOptionsList(["28 dias", "30/60 dias"], "28 dias")).toEqual(["28 dias", "30/60 dias"]);
    expect(buildTextOptionsList(["28 dias", "30/60 dias"], "45 dias especial")).toEqual([
      "45 dias especial",
      "28 dias",
      "30/60 dias",
    ]);
  });
});
