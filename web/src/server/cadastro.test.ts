import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: vi.fn(), TAWPER_ORG_ID: "org" }));

import { prazoUtilBrasilia } from "./cadastro";

describe("prazo da tarefa de cadastro", () => {
  it("cai no 2º dia útil às 10h de Brasília, mesmo clicando de noite", () => {
    // Domingo 20/12/2026, 22h31 em Brasília (01h31 de segunda em UTC).
    expect(prazoUtilBrasilia(2, Date.UTC(2026, 11, 21, 1, 31))).toBe("2026-12-22T13:00:00.000Z");
  });

  it("pula fim de semana e feriado", () => {
    // Quarta 23/12/2026, 15h em Brasília: +2 dias = sexta 25/12 (Natal) → segunda 28/12.
    expect(prazoUtilBrasilia(2, Date.UTC(2026, 11, 23, 18, 0))).toBe("2026-12-28T13:00:00.000Z");
  });
});
