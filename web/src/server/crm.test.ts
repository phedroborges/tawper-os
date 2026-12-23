import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), quotes: vi.fn(), routes: vi.fn(), operators: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ from: mocks.from }), TAWPER_ORG_ID: "org" }));
vi.mock("@/server/quotes", () => ({ listQuotes: mocks.quotes }));
vi.mock("@/server/routes", () => ({ loadRoutes: mocks.routes }));
vi.mock("@/server/persist", () => ({ ensureOperators: mocks.operators }));
vi.mock("@/server/config", () => ({ loadConfigSafe: mocks.config }));

import { EMPTY_CONFIG } from "@/lib/config";
import { getCrmRevision, invalidateCrmReadCache, loadCrmSnapshot, readCrmBootstrap, readCrmPulse } from "./crm";

beforeEach(() => {
  vi.resetAllMocks();
  invalidateCrmReadCache();
  mocks.from.mockImplementation((table: string) => {
    const result = { data: table === "organizations" ? { name: "Tawper" } : [], count: 0, error: null };
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "order", "range", "limit", "is", "maybeSingle"]) query[method] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  });
  mocks.quotes.mockResolvedValue([]);
  mocks.routes.mockResolvedValue([]);
  mocks.operators.mockResolvedValue({});
  mocks.config.mockResolvedValue(EMPTY_CONFIG);
});

it("inicia orçamentos, rotas e histórico antes de terminar as consultas principais", async () => {
  const pending = loadCrmSnapshot();
  expect(mocks.quotes).toHaveBeenCalledOnce();
  expect(mocks.routes).toHaveBeenCalledOnce();
  expect(mocks.from).toHaveBeenCalledWith("interactions");
  expect(mocks.from).toHaveBeenCalledWith("audit_events");
  expect(await pending).toMatchObject({ companies: [], deals: [], audit: [] });
});

it("retorna uma falha controlada quando consultas paralelas falham", async () => {
  mocks.quotes.mockRejectedValue(new Error("consulta recusada"));
  mocks.operators.mockRejectedValue(new Error("permissão recusada"));
  const pending = readCrmBootstrap();
  expect(mocks.config).toHaveBeenCalledOnce();
  expect(await pending).toMatchObject({ health: { ok: false, reason: "error" }, snapshot: null });
});

it("pulso leve devolve revisão + notificações não lidas e invalida cache quando surge auditoria externa", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proj.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  let auditId = 100;
  mocks.from.mockImplementation((table: string) => {
    const result =
      table === "audit_events"
        ? { data: { id: auditId }, count: null, error: null }
        : table === "notifications"
          ? { data: [{ id: "n-1" }], count: 3, error: null }
          : { data: table === "organizations" ? { name: "Tawper" } : [], count: 0, error: null };
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "order", "range", "limit", "is", "maybeSingle"]) query[method] = () => query;
    query.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return query;
  });

  const first = await readCrmPulse("11111111-1111-4111-8111-111111111111");
  expect(first.ok).toBe(true);
  expect(first.unreadNotifications).toBe(3);
  expect(first.rev).toContain(":100:3:n-1");

  const revBefore = getCrmRevision();
  auditId = 101;
  const second = await readCrmPulse("11111111-1111-4111-8111-111111111111");
  expect(second.rev).not.toBe(first.rev);
  expect(second.rev).toContain(":101:3:n-1");
  expect(getCrmRevision()).toBeGreaterThanOrEqual(revBefore);
});
