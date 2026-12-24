import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), rows: [] as unknown[] }));
vi.mock("@/server/auth/http", async () => {
  const { authErrorResponse } = await import("@/server/auth/session");
  return { withSession: mocks.session, jsonAuthError: authErrorResponse };
});
vi.mock("@/server/auth/team", () => ({ supabaseOn: () => true }));
vi.mock("@/lib/supabase/admin", () => {
  const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: mocks.rows, error: null }).then(ok) };
  for (const name of ["select", "eq", "gte", "order", "limit"]) query[name] = () => query;
  return { TAWPER_ORG_ID: "org", getSupabaseAdmin: () => ({ from: () => query }) };
});

import { GET } from "./route";

const get = async (search = "") => {
  const response = await GET(new Request("http://localhost/api/registros" + search));
  return { status: response.status, text: await response.text() };
};

describe("registros do WhatsApp", () => {
  beforeEach(() => {
    mocks.session.mockResolvedValue({ userId: "v1", role: "vendedor" });
    const row = { actor_profile_id: "v2", company_id: "cliente-secreto", created_at: "2026-12-20T10:00:00Z", input_summary: { pergunta: "texto secreto" } };
    mocks.rows = [
      { ...row, id: "r1", output_summary: { resposta: "resposta secreta", gravou: ["ganhar_negocio"], marcas: [] } },
      { ...row, id: "r2", output_summary: { resposta: "resposta secreta", gravou: ["criar_tarefa"], marcas: ["excecao:criar_tarefa"] } },
      { ...row, id: "r3", output_summary: { resposta: "resposta secreta", gravou: [], marcas: [] } },
    ];
  });

  it("vendedor não lê os registros completos", async () => {
    const r = await get();
    expect(r.status).toBe(403);
    expect(r.text).not.toMatch(/secret/);
  });

  it("no resumo, vendedor recebe só pessoa, data e resultado", async () => {
    const r = await get("?resumo=1");
    expect(r.status).toBe(200);
    expect(r.text).not.toMatch(/secret|ganhar_negocio|criar_tarefa|excecao|r1/);
    const { recordResult } = await import("@/lib/registros");
    expect(JSON.parse(r.text).records.map(recordResult)).toEqual(["gravado", "erro", "consulta"]);
  });

  it("gestor continua lendo tudo", async () => {
    mocks.session.mockResolvedValue({ userId: "g1", role: "gestor" });
    expect((await get()).text).toMatch(/texto secreto/);
  });
});
