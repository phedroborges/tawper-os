import { describe, expect, it } from "vitest";
import { alertsOf, currentDealOf, lastInteractionAt, nextStepOf, openDealOf, pendingOf, stageDistribution, timelineOf } from "./selectors";
import { buildSeed } from "./seed";

describe("busca por empresa nos seletores", () => {
  const d = buildSeed();

  it("traz só os itens da empresa, na mesma regra de uma varredura completa", () => {
    for (const c of d.companies) {
      const pending = d.activities.filter((a) => a.companyId === c.id && a.status === "pendente");
      expect(new Set(pendingOf(d, c.id))).toEqual(new Set(pending));
      expect(nextStepOf(d, c.id)?.dueAt).toBe(pending.map((a) => a.dueAt).sort((a, b) => Date.parse(a) - Date.parse(b))[0]);
      const open = d.deals.filter((x) => x.companyId === c.id && x.status === "aberta");
      expect(openDealOf(d, c.id)?.createdAt).toBe(open.map((x) => x.createdAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0]);
      expect(timelineOf(d, c.id).every((t) => (t.interaction ?? t.activity)!.companyId === c.id)).toBe(true);
    }
  });

  it("enxerga item acrescentado na mesma lista e lista trocada", () => {
    const [c] = d.companies;
    const base = d.activities.find((a) => a.companyId === c.id) ?? d.activities[0];
    const extra = { ...base, id: "nova", companyId: c.id, status: "pendente" as const, dueAt: "2000-01-01T12:00:00.000Z" };
    const grown = { ...d, activities: [...d.activities] };
    expect(nextStepOf(grown, c.id)?.id).not.toBe("nova");
    grown.activities.push(extra);
    expect(nextStepOf(grown, c.id)?.id).toBe("nova");
    expect(nextStepOf({ ...grown, activities: d.activities }, c.id)?.id).not.toBe("nova");
  });

  it("não altera as listas originais e responde vazio para empresa sem registros", () => {
    const before = JSON.stringify(d);
    alertsOf(d);
    stageDistribution(d, "aquisicao");
    d.companies.forEach((c) => currentDealOf(d, c.id));
    expect(JSON.stringify(d)).toBe(before);
    expect(pendingOf(d, "inexistente")).toEqual([]);
    expect(currentDealOf(d, "inexistente")).toBeUndefined();
    expect(lastInteractionAt(d, "inexistente")).toBeUndefined();
  });
});
