import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  evaluate: vi.fn(),
  loadRules: vi.fn(),
  saveRules: vi.fn(),
  appendRule: vi.fn(),
  update: vi.fn(),
  rows: { data: [] as unknown[], error: null as { message: string } | null },
  updated: { data: [] as unknown[], error: null as { message: string } | null },
}));

vi.mock("@/lib/supabase/admin", () => ({
  TAWPER_ORG_ID: "org",
  getSupabaseAdmin: () => ({
    from: () => {
      let updating = false;
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        update: (value: unknown) => { updating = true; mocks.update(value); return query; },
        then: (done: (value: unknown) => unknown, fail: (error: unknown) => unknown) =>
          Promise.resolve(updating ? mocks.updated : mocks.rows).then(done, fail),
      };
      return query;
    },
  }),
}));
vi.mock("@/server/auth/manager", () => ({ requireManager: vi.fn(async () => ({ userId: "u", role: "gestor" })) }));
vi.mock("@/server/ai/whatsapp/evaluator", async (original) => ({
  sessionRunsFilter: (await original<typeof import("@/server/ai/whatsapp/evaluator")>()).sessionRunsFilter,
  evaluateSessionById: mocks.evaluate,
}));
vi.mock("@/server/ai/whatsapp/learned-rules", () => ({ loadLearnedRules: mocks.loadRules, saveLearnedRules: mocks.saveRules, appendLearnedRule: mocks.appendRule }));
vi.mock("@/server/integrations/stevo-proof/client", () => ({ getStevoStatusCached: vi.fn() }));

import { POST } from "./route";

const SESSION = "11111111-1111-4111-8111-111111111111";
const rule = { id: "r1", createdAt: "2026-12-01T00:00:00Z", active: true, rule: "Regra" };
const post = async (body: unknown) => {
  const res = await POST(new Request("http://localhost/api/whatsapp/ia-sessions", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("DATABASE_URL", "postgres://teste");
  mocks.rows = { data: [], error: null };
  mocks.updated = { data: [], error: null };
  mocks.loadRules.mockResolvedValue([rule]);
});
afterEach(() => vi.unstubAllEnvs());

describe("ações do Atendimento IA", () => {
  it("auto-correção sem banco não finge que corrigiu nem cria regra", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(await post({ action: "auto_evaluate", sessionId: "demo-1" })).toEqual({ status: 200, body: { ok: true, mode: "demo" } });
    expect(mocks.appendRule).not.toHaveBeenCalled();
  });

  it("auto-correção sem atendimento ou com erro devolve erro", async () => {
    mocks.evaluate.mockResolvedValue(null);
    expect(await post({ action: "auto_evaluate", sessionId: SESSION })).toMatchObject({ status: 404, body: { ok: false } });
    mocks.evaluate.mockRejectedValue(new Error("banco fora"));
    expect(await post({ action: "auto_evaluate", sessionId: SESSION })).toMatchObject({ status: 500, body: { ok: false } });
  });

  it("vínculo recusado pelo banco ou sem perfil alterado não responde ok", async () => {
    const body = { action: "authorize_caller", callerPhone: "5534999990001", profileId: SESSION };
    mocks.updated = { data: [], error: { message: "duplicate key" } };
    expect(await post(body)).toMatchObject({ status: 500, body: { ok: false, error: expect.stringContaining("duplicate key") } });
    mocks.updated = { data: [], error: null };
    expect(await post(body)).toMatchObject({ status: 404, body: { ok: false } });
    mocks.updated = { data: [{ id: SESSION }], error: null };
    expect(await post(body)).toEqual({ status: 200, body: { ok: true } });
  });

  it("revisado grava a marca que a tela lê, e só nas falhas pendentes", async () => {
    mocks.rows = {
      data: [
        { id: "a", status: "completed", error_message: null, output_summary: { resposta: "x", marcas: ["errou"] } },
        { id: "b", status: "completed", error_message: null, output_summary: { marcas: [] } },
        { id: "c", status: "completed", error_message: null, output_summary: { marcas: ["errou", "revisado:Gestor"] } },
      ],
      error: null,
    };
    expect(await post({ action: "resolve", sessionId: SESSION })).toEqual({ status: 200, body: { ok: true } });
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.update.mock.calls[0][0].output_summary).toEqual({ resposta: "x", marcas: ["errou", "revisado:Gestor"] });
  });

  it("revisado sem nada a marcar ou com recusa do banco não responde ok", async () => {
    expect(await post({ action: "resolve", sessionId: SESSION })).toMatchObject({ status: 409, body: { ok: false } });
    mocks.rows = { data: [{ id: "a", status: "failed", error_message: "x", output_summary: null }], error: null };
    mocks.updated = { data: [], error: { message: "recusado" } };
    expect(await post({ action: "resolve", sessionId: SESSION })).toMatchObject({ status: 500, body: { ok: false } });
  });

  it("regra inexistente ou não gravada devolve erro", async () => {
    expect(await post({ action: "toggle_rule", ruleId: "sumiu" })).toMatchObject({ status: 404, body: { ok: false } });
    expect(await post({ action: "delete_rule", ruleId: "sumiu" })).toMatchObject({ status: 404, body: { ok: false } });
    expect(mocks.saveRules).not.toHaveBeenCalled();
    mocks.saveRules.mockRejectedValue(new Error("sem banco"));
    expect(await post({ action: "toggle_rule", ruleId: "r1" })).toMatchObject({ status: 500, body: { ok: false } });
  });

  it("regra nova devolve a lista completa para a tela", async () => {
    mocks.appendRule.mockResolvedValue(rule);
    expect(await post({ action: "save_rule", rule: { rule: "Regra" } })).toEqual({ status: 200, body: { ok: true, learnedRules: [rule] } });
  });
});
