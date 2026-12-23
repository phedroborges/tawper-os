import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  read: { data: [] as unknown[] | null, error: null as { message: string } | null },
  inserted: [] as { metadata: { rules: { rule: string }[] } }[],
}));

vi.mock("@/server/auth/team", () => ({ supabaseOn: () => true }));
vi.mock("@/lib/supabase/admin", () => ({
  TAWPER_ORG_ID: "org",
  getSupabaseAdmin: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: async () => db.read,
        insert: async (row: (typeof db.inserted)[number]) => { db.inserted.push(row); return { error: null }; },
      };
      return query;
    },
  }),
}));

const saved = [{ id: "r1", createdAt: "2026-12-01T00:00:00Z", active: true, rule: "Regra antiga" }];
const nova = { active: true, rule: "Regra nova" } as never;

beforeEach(() => {
  // Módulo novo a cada teste = servidor recém-reiniciado, com a memória vazia.
  vi.resetModules();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  db.read = { data: [{ metadata: { rules: saved } }], error: null };
  db.inserted = [];
});
afterEach(() => vi.restoreAllMocks());

it("após reiniciar, leitura que falha recusa a gravação em vez de apagar as regras salvas", async () => {
  db.read = { data: null, error: { message: "banco fora" } };
  const { appendLearnedRule, loadLearnedRules } = await import("./learned-rules");
  await expect(appendLearnedRule(nova)).rejects.toThrow("banco fora");
  // O agente segue respondendo com a cópia em memória, e nem ela libera a gravação seguinte.
  expect(await loadLearnedRules()).toEqual([]);
  await expect(appendLearnedRule(nova)).rejects.toThrow("banco fora");
  expect(db.inserted).toEqual([]);
});

it("com a leitura em ordem, a regra nova entra junto das antigas", async () => {
  const { appendLearnedRule } = await import("./learned-rules");
  await appendLearnedRule(nova);
  expect(db.inserted[0].metadata.rules.map((r) => r.rule)).toEqual(["Regra nova", "Regra antiga"]);
});
