import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  updates: [] as { table: string; values: unknown }[],
  updateError: null as { message: string } | null,
}));

const TEAM = vi.hoisted(() => ({
  gestor: "00000000-0000-4000-8000-000000000001",
  vendedor: "00000000-0000-4000-8000-000000000002",
  desativado: "00000000-0000-4000-8000-000000000003",
  exGestor: "00000000-0000-4000-8000-000000000004",
  admin: "00000000-0000-4000-8000-000000000005",
}));

/** Consulta de mentira: qualquer encadeamento termina em { data, error }. */
const from = vi.hoisted(() => vi.fn((table: string) => {
  const rows: Record<string, unknown[]> = {
    memberships: [
      { profile_id: TEAM.gestor, role: "gestor", is_admin: false, is_active: true },
      { profile_id: TEAM.vendedor, role: "vendedor", is_admin: false, is_active: true },
      { profile_id: TEAM.desativado, role: "gestor", is_admin: false, is_active: false },
      { profile_id: TEAM.exGestor, role: "vendedor", is_admin: false, is_active: true },
      { profile_id: TEAM.admin, role: "admin", is_admin: true, is_active: true },
    ],
    profiles: Object.entries(TEAM).map(([nome, id]) => ({ id, full_name: nome, short_name: nome, phone_e164: id === TEAM.gestor ? "+5564988887777" : null, is_active: true })),
  };
  let result: { data: unknown; error: { message: string } | null } = { data: rows[table] ?? [], error: null };
  const query: Record<string, unknown> = {};
  for (const step of ["select", "eq", "in", "order", "limit", "is"]) query[step] = () => query;
  query.update = (values: unknown) => {
    db.updates.push({ table, values });
    result = { data: db.updateError ? null : [{ id: "x" }], error: db.updateError };
    return query;
  };
  query.maybeSingle = async () => ({ data: { id: "run-1" }, error: null });
  query.then = (ok: (value: unknown) => unknown, fail: (reason: unknown) => unknown) => Promise.resolve(result).then(ok, fail);
  return query;
}));

const rules = vi.hoisted(() => ({
  loadLearnedRules: vi.fn(async () => [{ id: "r1", rule: "Regra guardada", active: true }]),
  readLearnedRules: vi.fn(async () => [{ id: "r1", rule: "Regra guardada", active: true }]),
  saveLearnedRules: vi.fn(async (list: unknown) => list),
  appendLearnedRule: vi.fn(async () => []),
}));
const evaluateSessionById = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ from }), TAWPER_ORG_ID: "org" }));
vi.mock("@/server/ai/whatsapp/learned-rules", () => rules);
vi.mock("@/server/ai/whatsapp/evaluator", () => ({ evaluateSessionById }));
vi.mock("@/server/ai/whatsapp/config", () => ({ whatsappAgentUsers: async () => [] }));
vi.mock("@/server/integrations/stevo-proof/client", () => ({
  getStevoStatusCached: async () => ({ configured: true, loggedIn: true }),
}));

const URL_ = "http://localhost/api/whatsapp/ia-sessions";

async function cookieFor(id: string, role: "gestor" | "vendedor" | "admin") {
  const { encodeSession } = await import("@/server/auth/session");
  return `tawper_session=${encodeSession({ userId: id, role, exp: Date.now() + 60_000 })}`;
}

function get(cookie?: string) {
  return new Request(URL_, { headers: cookie ? { cookie } : {} });
}

function post(body: unknown, cookie?: string) {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

const ACTIONS = [
  { action: "authorize_caller", callerPhone: "5564999990000", profileId: TEAM.vendedor },
  { action: "save_rule", rule: { rule: "Regra do invasor" } },
  { action: "toggle_rule", ruleId: "r1" },
  { action: "delete_rule", ruleId: "r1" },
  { action: "auto_evaluate", sessionId: "s1" },
  { action: "resolve", sessionId: "s1" },
  { action: "flag", sessionId: "s1" },
];

function expectNothingWritten() {
  expect(db.updates).toEqual([]);
  expect(rules.saveLearnedRules).not.toHaveBeenCalled();
  expect(rules.appendLearnedRule).not.toHaveBeenCalled();
  expect(evaluateSessionById).not.toHaveBeenCalled();
}

describe("/api/whatsapp/ia-sessions", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_TAWPER_USE_SUPABASE", "true");
    vi.stubEnv("TAWPER_APP_SECRET", "segredo-de-teste");
    vi.stubEnv("DATABASE_URL", "postgres://teste.invalid/teste");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.resetModules();
    db.updates.length = 0;
    db.updateError = null;
  });

  describe("GET com resposta guardada", () => {
    /** Um gestor carrega a tela; a resposta fica guardada por 8 s. */
    async function cachedRoute() {
      const { GET } = await import("./route");
      const cookie = await cookieFor(TEAM.gestor, "gestor");
      const first = await GET(get(cookie));
      expect(first.status).toBe(200);
      expect(JSON.stringify(await first.json())).toContain("Regra guardada");
      return { GET, cookie };
    }

    it("entrega a guardada ao gestor, sem consultar de novo", async () => {
      const { GET, cookie } = await cachedRoute();
      const res = await GET(get(cookie));
      expect(res.status).toBe(200);
      expect(rules.loadLearnedRules).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["cookie inventado", "tawper_session=inventado"],
      ["cookie com assinatura errada", `tawper_session=${Buffer.from(JSON.stringify({ userId: TEAM.gestor, role: "gestor", exp: 9e15 })).toString("base64url")}.falsa`],
      ["sem cookie", undefined],
    ])("recusa %s com 401", async (_caso, cookie) => {
      const { GET } = await cachedRoute();
      const res = await GET(get(cookie));
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("Regra guardada");
    });

    it("recusa vendedor com 403", async () => {
      const { GET } = await cachedRoute();
      const res = await GET(get(await cookieFor(TEAM.vendedor, "vendedor")));
      expect(res.status).toBe(403);
      expect(await res.text()).not.toContain("Regra guardada");
    });

    it("pedido de gravação recusado não apaga a guardada", async () => {
      const { GET, cookie } = await cachedRoute();
      const { POST } = await import("./route");
      expect((await POST(post(ACTIONS[1], await cookieFor(TEAM.vendedor, "vendedor")))).status).toBe(403);
      await GET(get(cookie));
      expect(rules.loadLearnedRules).toHaveBeenCalledTimes(1);
    });

    it("vale o papel de agora, não o do login, e recusa quem foi desativado", async () => {
      const { GET } = await cachedRoute();
      expect((await GET(get(await cookieFor(TEAM.exGestor, "gestor")))).status).toBe(403);
      expect((await GET(get(await cookieFor(TEAM.desativado, "gestor")))).status).toBe(401);
    });
  });

  describe("POST", () => {
    it.each(ACTIONS)("$action sem sessão válida: 401 e nada gravado", async (body) => {
      const { POST } = await import("./route");
      expect((await POST(post(body))).status).toBe(401);
      expect((await POST(post(body, "tawper_session=inventado"))).status).toBe(401);
      expectNothingWritten();
    });

    it.each(ACTIONS)("$action por vendedor: 403 e nada gravado", async (body) => {
      const { POST } = await import("./route");
      expect((await POST(post(body, await cookieFor(TEAM.vendedor, "vendedor")))).status).toBe(403);
      expectNothingWritten();
    });

    it.each(["gestor", "admin"] as const)("aceita %s", async (role) => {
      const { POST } = await import("./route");
      const res = await POST(post({ action: "flag", sessionId: "s1" }, await cookieFor(TEAM[role], role)));
      expect(res.status).toBe(200);
      expect(db.updates).toEqual([expect.objectContaining({ table: "ai_agent_runs" })]);
    });

    it.each(ACTIONS.slice(1, 4).map((a) => (a.rule ? { ...a, rule: { ...a.rule, id: "r1" } } : a)))("$action não grava quando a leitura das regras falha", async (body) => {
      rules.readLearnedRules.mockRejectedValueOnce(new Error("banco fora"));
      const { POST } = await import("./route");
      expect((await POST(post(body, await cookieFor(TEAM.gestor, "gestor")))).status).toBe(500);
      expectNothingWritten();
    });

    describe("vincular número", () => {
      const link = async (role: "gestor" | "admin", callerPhone: string, profileId: string = TEAM.vendedor) => {
        const { POST } = await import("./route");
        const res = await POST(post({ action: "authorize_caller", callerPhone, profileId }, await cookieFor(TEAM[role], role)));
        return { status: res.status, body: await res.json() };
      };

      it("gestor não vincula", async () => {
        expect(await link("gestor", "5564999990000")).toMatchObject({ status: 403, body: { ok: false } });
        expectNothingWritten();
      });

      it.each(["5564999990000", "556499990000"])("administrador grava %s como o banco exige, com + e o 9º dígito", async (peer) => {
        expect(await link("admin", peer)).toEqual({ status: 200, body: { ok: true } });
        expect(db.updates).toEqual([{ table: "profiles", values: { phone_e164: "+5564999990000" } }]);
      });

      it("recusa número de outra pessoa, número inválido e pessoa desativada", async () => {
        expect(await link("admin", "556488887777")).toMatchObject({ status: 400, body: { error: "Esse WhatsApp já está com gestor." } });
        expect(await link("admin", "123")).toMatchObject({ status: 400, body: { ok: false } });
        expect(await link("admin", "5564999990000", TEAM.desativado)).toMatchObject({ status: 400, body: { ok: false } });
        expectNothingWritten();
      });

      it("devolve o erro do banco", async () => {
        db.updateError = { message: "violates check constraint profiles_phone_e164_check" };
        expect(await link("admin", "5564999990000")).toMatchObject({ status: 400, body: { ok: false, error: expect.stringContaining("profiles_phone_e164_check") } });
      });
    });
  });
});
