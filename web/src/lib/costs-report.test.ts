import { describe, expect, it } from "vitest";
import { assistantAnswer } from "./ai";
import { systemContext } from "./ai-context";
import { asksAboutCosts, costsAnswer, costsContext, type CostsData } from "./costs-report";
import { isManager } from "./constants";
import { recordsContext } from "./goals-report";
import { buildSeed } from "./seed";
import type { Activity, User, Venda } from "./types";

const user = (id: string, role: User["role"]) => ({ id, name: id, short: id, role }) as User;
const gestor = user("Gilda", "gestor"), douglas = user("Douglas", "vendedor"), vera = user("Vera", "vendedor");
const venda = (sellerId: string, companyId: string, valor: number, at: string) => ({ id: `${companyId}-${at}`, companyId, sellerId, valor, at, tipo: "primeira", origem: "importada" }) as Venda;
const abril = new Date("2027-04-16T15:00:00Z");
const d: CostsData = {
  users: [gestor, douglas, vera],
  deals: [],
  vendas: [venda("Douglas", "c1", 30_000, "2027-04-05T12:00:00Z"), venda("Douglas", "c2", 10_000, "2027-04-06T12:00:00Z")],
  orcamento: { geral: 2500, porVendedor: {}, meses: [{ profileId: "Douglas", mes: "2027-04", gasto: 1800 }] },
};
const flat = (v: unknown) => JSON.stringify(v).replace(/\u00a0/g, " ");

describe("gasto e CAC dos RCAs para a IA", () => {
  it("gestor recebe gasto, orçamento e CAC de cada RCA, e sabe quando é previsão", () => {
    const mes = costsContext(d, gestor, abril)?.periodos?.[0];
    expect(mes?.periodo).toBe("Este mês");
    const rca = (nome: string) => flat(mes?.rcas.find((r) => r.nome === nome));
    expect(rca("Douglas")).toMatch(/"gastoInformado":"R\$ 1\.800.*gasto real.*"cac":"R\$ 900/);
    expect(rca("Vera")).toMatch(/nenhum gasto lançado.*pelo orçamento.*sem cliente novo/);
    expect(flat(costsAnswer(d, gestor, abril))).toMatch(/Douglas: orçamento R\$ 2\.500[^,]*, gasto R\$ 1\.800[^,]*, CAC R\$ 900/);
  });

  it("vendedor não recebe custo nenhum, nem com o orçamento na mão", () => {
    const seed = { ...buildSeed(abril), orcamento: d.orcamento };
    const vendedor = seed.users.find((u) => u.role === "vendedor" && !isManager(u))!;
    expect(costsContext(d, douglas, abril)).toBeUndefined();
    expect(systemContext(seed, vendedor, abril)).not.toHaveProperty("custosDosRcas");
    expect(systemContext(seed, seed.users.find((u) => u.role === "gestor")!, abril)).toHaveProperty("custosDosRcas");
    expect(assistantAnswer(seed, vendedor, "Como está o CAC dos RCAs?", abril).texto).toContain("só aparecem para gestor");
  });

  it("sem conseguir ler o orçamento, avisa em vez de inventar", () => {
    expect(costsContext({ ...d, orcamento: undefined }, gestor, abril)).toEqual({ regra: expect.stringContaining("não estime") });
    expect(costsAnswer({ ...d, orcamento: undefined }, gestor, abril)).toContain("Não consegui ler");
  });

  it("reconhece a pergunta sem confundir com proposta de cliente", () => {
    for (const q of ["Como está o CAC dos RCAs?", "Quanto o Douglas gastou?", "Qual o orçamento dos vendedores?"]) expect(asksAboutCosts(q)).toBe(true);
    for (const q of ["Quais orçamentos estão abertos?", "Quem está na meta?"]) expect(asksAboutCosts(q)).toBe(false);
  });

  it("meta de registros: gestor vê todos, vendedor só a própria linha", () => {
    const feito = { id: "a", companyId: "c1", ownerId: "Douglas", tipo: "Visita", status: "concluida", dueAt: "2027-04-05T12:00:00Z", completedAt: "2027-04-05T12:00:00Z" } as Activity;
    const base = { ...d, activities: [feito], interactions: [] };
    expect(recordsContext(base, gestor, abril).map((r) => [r.nome, r.registrosNoMes])).toEqual([["Douglas", 1], ["Vera", 0]]);
    expect(recordsContext(base, vera, abril).map((r) => r.nome)).toEqual(["Vera"]);
  });
});
