import { describe, expect, it } from "vitest";
import type { Goals } from "./config";
import { goalsAnswer, goalsContext, goalsReport } from "./goals-report";
import type { User, Venda } from "./types";

const user = (id: string, role: User["role"]) => ({ id, name: id, short: id, role }) as User;
const gestor = user("Gilda", "gestor"), vitor = user("Vitor", "vendedor"), vera = user("Vera", "vendedor");
const venda = (sellerId: string | undefined, valor: number, at: string) => ({ id: `${sellerId}-${at}`, companyId: "c", sellerId, valor, at, tipo: "recompra", origem: "importada" }) as Venda;
const goals = (extra: Partial<Goals> = {}) => ({ ano: 2027, anual: 2_400_000, porVendedor: {}, participantes: [], atividades: [], ...extra }) as Goals;
const data = (vendas: Venda[], g: Goals | null = goals()) => ({ users: [gestor, vitor, vera], deals: [], vendas, config: { goals: g } });
// Metade de abril: cada vendedor tem R$ 100 mil no mês, então o esperado até aqui é R$ 50 mil.
const abril = new Date("2027-04-16T03:00:00Z");

describe("metas e vendas para a IA", () => {
  it("separa quem bateu, quem está no ritmo e quem está abaixo", () => {
    const by = (vendas: Venda[]) => Object.fromEntries(goalsReport(data(vendas), gestor, abril).pessoas.map((p) => [p.user.id, p.mes.status]));
    expect(by([venda("Vitor", 100_000, "2027-04-05T12:00:00Z"), venda("Vera", 49_000, "2027-04-05T12:00:00Z")])).toEqual({ Vitor: "bateu", Vera: "abaixo" });
    expect(by([venda("Vitor", 50_000, "2027-04-05T12:00:00Z")])).toEqual({ Vitor: "dentro", Vera: "abaixo" });
  });

  it("vendedor só recebe os próprios números", () => {
    const d = data([venda("Vitor", 60_000, "2027-04-05T12:00:00Z"), venda("Vera", 73_123, "2027-04-05T12:00:00Z")]);
    const text = JSON.stringify(goalsContext(d, vitor, abril)) + goalsAnswer(d, vitor, abril);
    expect(text).toContain("Vitor");
    expect(text).not.toMatch(/Vera|73\.123|133\.123|2\.400\.000/);
  });

  it("antes de a meta começar, diz isso e mostra as vendas", () => {
    const now = new Date("2026-12-23T15:00:00Z");
    const d = data([venda("Vitor", 60_000, "2026-12-05T12:00:00Z")]);
    expect(goalsContext(d, gestor, now).regra).toContain("janeiro de 2027");
    expect(goalsAnswer(d, gestor, now)).toMatch(/janeiro de 2027[\s\S]*Vitor: R\$\s60\.000/);
    expect(goalsAnswer(data([], null), gestor, now)).toContain("ainda não foi definida");
  });

  it("venda sem responsável conta na empresa e não some", () => {
    const report = goalsReport(data([venda(undefined, 30_000, "2027-04-05T12:00:00Z")]), gestor, abril);
    expect(report.empresa?.mes.vendido).toBe(30_000);
    expect(report.semResponsavel).toBe(30_000);
  });

  it("venda da noite do dia 31 fica no mês do Brasil", () => {
    // 31/03 às 22h em Brasília já é 01/04 em UTC.
    expect(goalsReport(data([venda("Vitor", 10_000, "2027-04-01T01:00:00Z")]), gestor, abril).pessoas.find((p) => p.user.id === "Vitor")).toMatchObject({ mes: { vendido: 0 }, mesPassado: 10_000 });
  });
});
