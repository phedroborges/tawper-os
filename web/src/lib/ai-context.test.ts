import { describe, expect, it } from "vitest";
import { CONTEXT_BUDGET, focusCompanies, systemContext } from "./ai-context";
import { buildSeed } from "./seed";
import type { DemoData } from "./types";

/** Carteira grande: repete as contas do exemplo até passar de 500 (a produção tem ~460). */
function bigData(): DemoData {
  const d = buildSeed(new Date("2026-12-20T12:00:00Z"));
  const copies = Math.ceil(520 / d.companies.length);
  const dup = <T extends { id: string; companyId?: string }>(rows: T[], k: number) =>
    rows.map((r) => ({ ...r, id: `${r.id}-${k}`, ...(r.companyId ? { companyId: `${r.companyId}-${k}` } : {}) }));
  const out = { ...d, companies: [] as DemoData["companies"], deals: [] as DemoData["deals"], activities: [] as DemoData["activities"], contacts: [] as DemoData["contacts"], interactions: [] as DemoData["interactions"] };
  for (let k = 0; k < copies; k++) {
    out.companies.push(...d.companies.map((c) => ({ ...c, id: `${c.id}-${k}`, nome: `${c.nome} Filial${k}` })));
    out.deals.push(...dup(d.deals, k));
    out.activities.push(...dup(d.activities, k));
    out.contacts.push(...dup(d.contacts, k));
    out.interactions.push(...dup(d.interactions, k));
  }
  return out;
}

describe("contexto do Pergunte à IA", () => {
  it("nunca passa do limite, mesmo com mais de 500 contas, e mantém a conta citada completa", () => {
    const d = bigData();
    const gestor = d.users.find((u) => u.role === "gestor" || u.isAdmin)!;
    const alvo = d.companies[3];
    const ctx = systemContext(d, gestor, new Date("2026-12-20T12:00:00Z"), `Como está a ${alvo.nome}?`) as Record<string, unknown>;
    expect(JSON.stringify(ctx).length).toBeLessThanOrEqual(CONTEXT_BUDGET);
    expect((ctx.empresas as { id: string }[]).map((e) => e.id)).toEqual([alvo.id]);
    const outras = (ctx.outrasEmpresas as { linhas: unknown[][] }).linhas;
    expect(outras.length).toBe(d.companies.length - 1);
    expect(String(ctx.cobertura)).toContain(alvo.nome);
  });

  it("acha a conta citada pelo nome, sem confundir com palavras genéricas", () => {
    const cs = [
      { id: "1", nome: "Agrícola São Miguel" },
      { id: "2", nome: "Usina Santa Clara" },
      { id: "3", nome: "Usina Santa Helena" },
    ];
    expect([...focusCompanies(cs, "qual o próximo passo da agricola sao miguel?")]).toEqual(["1"]);
    expect([...focusCompanies(cs, "Resumo da Santa Clara")]).toEqual(["2"]);
    expect([...focusCompanies(cs, "quais usinas estão paradas?")]).toEqual([]);
  });
});
