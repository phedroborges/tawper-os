import { describe, expect, it } from "vitest";
import { custoDoMes, indicadoresDoPeriodo, type OrcamentoRca } from "./indicadores";
import type { Venda } from "./types";

const venda = (id: string, companyId: string, sellerId: string, valor: number, at: string): Venda => ({ id, companyId, sellerId, valor, at, tipo: "recompra", origem: "importada" });
const orc: OrcamentoRca = { geral: 2500, porVendedor: { b: 3000 }, meses: [{ profileId: "a", mes: "2027-02", gasto: 1800 }] };

describe("indicadores comerciais", () => {
  it("custo do mês: gasto real > orçamento do vendedor > geral", () => {
    expect(custoDoMes(orc, "a", "2027-02")).toEqual({ valor: 1800, real: true });
    expect(custoDoMes(orc, "a", "2027-03")).toEqual({ valor: 2500, real: false });
    expect(custoDoMes(orc, "b", "2027-03")).toEqual({ valor: 3000, real: false });
  });

  it("receita, ticket, novos, CAC e ROI do mês", () => {
    const vendas = [venda("1", "c1", "a", 10_000, "2027-01-10T12:00:00Z"), venda("2", "c1", "a", 20_000, "2027-02-05T12:00:00Z"), venda("3", "c2", "b", 30_000, "2027-02-20T12:00:00Z")];
    const r = indicadoresDoPeriodo({ vendas, sellers: ["a", "b"], orcamento: orc, from: new Date(2027, 1, 1), to: new Date(2027, 2, 1), now: new Date(2027, 1, 25) });
    expect(r.receita).toBe(50_000);
    expect(r.ticketMedio).toBe(25_000);
    expect(r.clientesNovos).toBe(1); // c1 comprou a primeira vez em janeiro
    expect(r.custo).toBe(1800 + 3000);
    expect(r.cac).toBe(4800);
    expect(r.roi).toBeCloseTo((50_000 - 4800) / 4800);
    expect(r.ltv).toBeNull(); // só 2 meses de histórico
  });

  it("ativos, perdidos e LTV com histórico", () => {
    const vendas = [venda("1", "c1", "a", 12_000, "2026-01-10T12:00:00Z"), venda("2", "c2", "a", 6_000, "2026-09-10T12:00:00Z")];
    const r = indicadoresDoPeriodo({ vendas, sellers: ["a"], orcamento: orc, from: new Date(2026, 11, 1), to: new Date(2027, 0, 1), now: new Date(2026, 11, 15) });
    expect(r.clientesAtivos).toBe(1);
    expect(r.clientesPerdidos).toBe(1);
    expect(r.mesesHistorico).toBe(12);
    expect(r.ltv).toBeCloseTo((18_000 / 2 / 12) * 12);
  });

  it("recorte do vendedor: só a receita e o custo dele", () => {
    const vendas = [venda("1", "c1", "a", 10_000, "2027-02-10T12:00:00Z"), venda("2", "c2", "b", 30_000, "2027-02-20T12:00:00Z")];
    const r = indicadoresDoPeriodo({ vendas, sellers: ["a", "b"], orcamento: orc, from: new Date(2027, 1, 1), to: new Date(2027, 2, 1), now: new Date(2027, 1, 25), sellerId: "b" });
    expect(r.receita).toBe(30_000);
    expect(r.custo).toBe(3000);
    expect(r.clientesNovos).toBe(1);
  });
});

it("mostra o previsto sem vendas e distingue gasto ausente de zero", () => {
  const p = { vendas: [], sellers: [..."abcdefg"], from: new Date(2026,11,1), to: new Date(2027,0,1), now: new Date(2026,11,18), orcamento: { geral: 2500, porVendedor: {}, meses: [] } };
  expect(indicadoresDoPeriodo(p)).toMatchObject({ previsto: 17500, gastoInformado: null, custo: 0, cac: null, roi: null });
  expect(indicadoresDoPeriodo({ ...p, orcamento: { ...p.orcamento, meses: [{ profileId: "a", mes: "2026-12", gasto: 0 }] } }).gastoInformado).toBe(0);
});
