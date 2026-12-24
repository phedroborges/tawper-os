import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("duplicateDueWindow", () => {
  it("abre 12 h para cada lado do prazo", async () => {
    const { duplicateDueWindow } = await import("./persist");
    expect(duplicateDueWindow("2026-11-05T13:00:00.000Z")).toEqual({ from: "2026-11-05T01:00:00.000Z", to: "2026-11-06T01:00:00.000Z" });
  });
  it("prazo inválido não gera janela (não deduplica)", async () => {
    const { duplicateDueWindow } = await import("./persist");
    expect(duplicateDueWindow("sem data")).toBeNull();
  });
});

describe("companyError", () => {
  it("CNPJ repetido vira aviso claro; os outros erros passam como vieram", async () => {
    const { companyError } = await import("./persist");
    expect(companyError({ message: 'duplicate key value violates unique constraint "companies_cnpj_unique_idx"' })).toMatch(/^Já existe um cliente com este CNPJ/);
    expect(companyError({ message: "CPF inválido" })).toBe("CPF inválido");
  });
});
