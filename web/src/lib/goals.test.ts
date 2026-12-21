import { describe, expect, it } from "vitest";
import { validateGoals } from "./validate-goals";
import type { Goals } from "./config";
import {
  annualGoalOf,
  goalSummary,
  DEFAULT_AWARD_CONFIG,
  elapsed,
  multidimensionalRanking,
  goalStartOf,
  goalStartsIn,
  periodGoal,
  startedPeriodGoal,
  periodRange,
  ranking,
  recordGoalForSeller,
  recordRegressionPace,
  salesPath,
  sellerDailyActivityMatrix,
  sellerRecordsDone,
  sellersOf,
  sold,
  targetDone,
  workdaysInRange,
  type Sale,
} from "./goals";
import type { Activity, Deal, Interaction, User } from "./types";

const user = (id: string, role: User["role"] = "vendedor"): User => ({ id, name: id, short: id, role, title: "", initials: "X", color: "#000", phone: "", regions: [] });
const users = [user("a"), user("b"), user("c"), user("chefe", "admin")];
const goals: Goals = { ano: 2026, anual: 1_200_000, porVendedor: { a: 600_000 }, atividades: [] };
const sale = (ownerId: string, valor: number, at: string): Sale => ({ ownerId, valor, at: new Date(at) });
const now = new Date(2026, 10, 12); // 12/11/2026

describe("metas", () => {
  it("meta por vendedor: a digitada vale; o resto divide o que sobra por igual; gestor não tem meta", () => {
    const sellers = users.filter((u) => u.role === "vendedor");
    expect(annualGoalOf(goals, sellers, "a")).toBe(600_000);
    expect(annualGoalOf(goals, sellers, "b")).toBe(300_000);
    expect(annualGoalOf(goals, sellers, "chefe")).toBe(0);
  });

  it("o diretor (admin) entra nas metas quando marcado como participante", () => {
    expect(sellersOf(users).map((u) => u.id)).toEqual(["a", "b", "c"]);
    expect(sellersOf(users, ["chefe"]).map((u) => u.id)).toEqual(["a", "b", "c", "chefe"]);
    const comChefe = { ...goals, participantes: ["chefe"] };
    // 1.200.000 − 600.000 (de "a") = 600.000 para b, c e chefe: 200.000 cada
    expect(annualGoalOf(comChefe, sellersOf(users, ["chefe"]), "chefe")).toBe(200_000);
    expect(ranking(comChefe, users, [sale("chefe", 10_000, "2026-11-04")], "mes", now).find((r) => r.user.id === "chefe")?.meta).toBeGreaterThan(0);
  });

  it("meta regressiva: o que falta antes do período, dividido pelos períodos que restam", () => {
    const sales = [sale("a", 500_000, "2026-06-10"), sale("a", 100_000, "2026-11-05")];
    // novembro: faltam 1.200.000 − 500.000 = 700.000 para 2 meses (nov e dez). A venda de novembro não muda a meta do mês.
    expect(periodGoal(1_200_000, sales, "mes", now)).toBe(350_000);
    // 4º trimestre: 700.000 para 1 trimestre
    expect(periodGoal(1_200_000, sales, "trimestre", now)).toBe(700_000);
    expect(periodGoal(1_200_000, sales, "ano", now)).toBe(1_200_000);
    // já bateu: nunca negativa
    expect(periodGoal(100_000, sales, "mes", now)).toBe(0);
  });

  it("meta que começa no meio do ano não joga o ano inteiro num mês", () => {
    const dez = new Date(2026, 11, 10);
    // começou em dezembro, nada vendido: dezembro cobra 1/12 da meta, não a meta toda
    expect(periodGoal(1_200_000, [], "mes", dez, undefined, 11)).toBe(100_000);
    expect(periodGoal(1_200_000, [], "trimestre", dez, undefined, 11)).toBe(100_000);
    expect(periodGoal(1_200_000, [], "ano", dez, undefined, 11)).toBe(100_000);
    // mês antes do início: nada a cobrar
    expect(periodGoal(1_200_000, [], "mes", new Date(2026, 9, 10), undefined, 11)).toBe(0);
  });

  it("período e ritmo", () => {
    const r = periodRange("trimestre", now);
    expect(r.from.getMonth()).toBe(9);
    expect(r.to.getFullYear()).toBe(2027);
    expect(elapsed(periodRange("mes", now), now)).toBeCloseTo(11 / 30, 2);
    expect(sold([sale("a", 10, "2026-11-01T12:00:00"), sale("b", 5, "2026-11-30T12:00:00"), sale("a", 99, "2026-10-31T12:00:00")], periodRange("mes", now))).toBe(15);
  });

  it("ranking ordena por valor vendido e ignora quem não tem meta nem venda", () => {
    const sales = [sale("b", 90_000, "2026-11-03"), sale("a", 40_000, "2026-11-04"), sale("chefe", 10_000, "2026-11-04")];
    const rows = ranking(goals, users, sales, "mes", now);
    expect(rows.map((r) => r.user.id)).toEqual(["b", "a", "chefe", "c"]);
    expect(rows[0].pct).toBeGreaterThan(rows[1].pct);
  });

  it("caminho da meta: vendas pelo ticket médio e orçamentos pela conversão; sem histórico usa o padrão e avisa", () => {
    const deal = (status: Deal["status"], valor: number) => ({ status, valorRealizado: valor }) as Deal;
    const path = salesPath(100_000, [deal("ganha", 20_000), deal("ganha", 30_000), deal("ganha", 25_000), deal("perdida", 0), deal("perdida", 0)]);
    expect(path.ticketMedio).toBe(25_000);
    expect(path.vendas).toBe(4);
    expect(path.conversao).toBeCloseTo(0.6);
    expect(path.orcamentos).toBe(7);
    expect(path.estimado).toBe(false);
    expect(salesPath(100_000, []).estimado).toBe(true);
  });

  it("meta de atividade conta só o que a pessoa concluiu na janela", () => {
    const act = (completedAt: string, extra: Partial<Activity> = {}) => ({ ownerId: "a", tipo: "Ligação", status: "concluida", completedAt, ...extra }) as Activity;
    const acts = [act("2026-11-12T10:00:00"), act("2026-11-11T10:00:00"), act("2026-11-12T11:00:00", { ownerId: "b" }), act("2026-11-12T11:00:00", { tipo: "Visita" })];
    expect(targetDone({ tipo: "Ligação", quantidade: 10, por: "dia" }, acts, "a", new Date(2026, 10, 12, 15))).toBe(1);
    expect(targetDone({ tipo: "Ligação", quantidade: 10, por: "semana" }, acts, "a", new Date(2026, 10, 12, 15))).toBe(2);
  });

  it("meta de registros por vendedor calcula proporção por período, conta registros e faz regressão nos dias úteis restantes", () => {
    const withRec: Goals = { ...goals, registros: { meta: 40, por: "mes", porVendedor: { a: 60 } } };
    expect(recordGoalForSeller(withRec, "a", "mes", now).meta).toBe(60);
    expect(recordGoalForSeller(withRec, "b", "mes", now).meta).toBe(40);
    expect(recordGoalForSeller(withRec, "b", "trimestre", now).meta).toBe(120);

    const weekCfg: Goals = { ...goals, registros: { meta: 10, por: "semana" } };
    const workdays = workdaysInRange(periodRange("mes", now).from, periodRange("mes", now).to);
    expect(recordGoalForSeller(weekCfg, "b", "mes", now).meta).toBe(Math.round(10 * (workdays / 5)));

    const acts = [
      { ownerId: "a", status: "concluida", completedAt: "2026-11-05T10:00:00" } as Activity,
      { ownerId: "a", status: "pendente", dueAt: "2026-11-05T10:00:00" } as Activity,
    ];
    const ints = [
      { id: "i1", companyId: "c1", canal: "Nota", autorId: "a", titulo: "Nota", kind: "note", at: "2026-11-10T10:00:00" } as Interaction,
      { id: "i2", companyId: "c1", canal: "Sistema", autorId: "a", titulo: "Cobrança", kind: "cobranca", at: "2026-11-10T10:00:00" } as Interaction,
    ];
    expect(sellerRecordsDone(acts, ints, "a", periodRange("mes", now))).toBe(2);

    const pace = recordRegressionPace(10, 42, periodRange("mes", now), now);
    expect(pace.missing).toBe(32);
    expect(pace.remainingWorkdays).toBeGreaterThan(0);
    expect(pace.neededPerWorkday).toBeGreaterThan(pace.basePerWorkday);
    expect(pace.status).toBe("atrasado");
  });

  it("ranking multidimensional combina vendas, atividades, registros e qualidade IA e gera matriz diária", () => {
    const sales = [sale("a", 50_000, "2026-11-05"), sale("b", 25_000, "2026-11-06")];
    const acts = [
      { ownerId: "a", status: "concluida", dueAt: "2026-11-10T18:00:00", completedAt: "2026-11-10T14:00:00" } as Activity,
      { ownerId: "b", status: "concluida", dueAt: "2026-11-04T18:00:00", completedAt: "2026-11-10T14:00:00" } as Activity,
    ];
    const ints = [
      { id: "i1", companyId: "c1", canal: "Nota", autorId: "a", titulo: "Visita", kind: "note", at: "2026-11-11T10:00:00" } as Interaction,
    ];
    const multi = multidimensionalRanking({
      goals,
      users,
      sales,
      activities: acts,
      interactions: ints,
      iaByUser: {
        a: { whatsappGravados: 15, qualidadeMedia: 95 },
        b: { whatsappGravados: 2, qualidadeMedia: 60 },
      },
      period: "mes",
      now,
    });
    expect(multi[0].user.id).toBe("a");
    expect(multi[0].pontualidadePct).toBe(100);
    expect(multi[0].qualidadeIaPct).toBe(95);
    expect(multi[0].scoreGeral).toBeGreaterThan(multi[1].scoreGeral);

    const matrix = sellerDailyActivityMatrix({
      sellers: users.filter((u) => u.role === "vendedor"),
      activities: acts,
      interactions: ints,
      now,
      days: 7,
    });
    expect(matrix).toHaveLength(3);
    expect(matrix[0].cells).toHaveLength(7);
    expect(matrix[0].total).toBe(2);
  });
});

describe("meta que ainda não começou", () => {
  const meta2027 = { ano: 2027 };

  it("em dezembro de 2026 a meta de 2027 não cobra nada e diz quando começa", () => {
    const dez = new Date(2026, 11, 19);
    expect(goalStartsIn(meta2027, dez)).toBe("janeiro de 2027");
    for (const p of ["mes", "trimestre", "semestre", "ano"] as const) expect(startedPeriodGoal(1_200_000, p, dez, goalStartOf(meta2027, dez))).toBe(0);
  });

  it("em janeiro de 2027 cobra um doze avos por mês", () => {
    const jan = new Date(2027, 0, 5);
    expect(goalStartsIn(meta2027, jan)).toBeNull();
    expect(startedPeriodGoal(1_200_000, "mes", jan, goalStartOf(meta2027, jan))).toBe(100_000);
    expect(startedPeriodGoal(1_200_000, "ano", jan, goalStartOf(meta2027, jan))).toBe(1_200_000);
    expect(periodGoal(1_200_000, [], "mes", jan, undefined, goalStartOf(meta2027, jan))).toBe(100_000);
  });

  it("meta que começa no meio do trimestre conta só os meses dela", () => {
    const abr = { ano: 2026, inicioMes: 4 };
    expect(startedPeriodGoal(1_200_000, "trimestre", new Date(2026, 4, 10), goalStartOf(abr, new Date(2026, 4, 10)))).toBe(200_000);
    expect(goalStartsIn(abr, new Date(2026, 3, 10))).toBe("maio de 2026");
  });
});

describe("conciliação das metas", () => {
  const corte = new Date("2026-12-18T12:00:00-03:00");
  const team = [..."abcdefg"].map((id) => user(id, id === "g" ? "representante" : "vendedor")).concat(user("x", "gestor"));
  const config = { ...goals, anual: 8_000_000, porVendedor: { a: 2e6, b: 2e6, c: 2e6, d: 5e5, e: 5e5, f: 5e5, g: 5e5, x: 2e6 } };
  it("ignora o valor residual sem apagar a venda do gestor", () => {
    const rows = ranking(config, team, [], "ano", corte);
    expect(rows).toHaveLength(7);
    expect(rows.reduce((sum, r) => sum + r.meta, 0)).toBe(config.anual);
    expect(ranking(config, team, [sale("x", 50, "2026-12-10")], "ano", corte).find(r => r.user.id === "x")).toMatchObject({ meta: 0, vendido: 50 });
    expect(config.porVendedor.x).toBe(2e6);
  });
  it("divide R$ 100 sem perder centavos, mesmo em ordem inversa", () => {
    const ids = sellersOf(users).reverse();
    expect(ids.map(u => annualGoalOf({ ...goals, anual: 100, porVendedor: {} }, ids, u.id))).toEqual([33.33, 33.33, 33.34]);
  });
  it("não carrega metas vencidas para outro ano", () => {
    expect(goalStartOf({ ano: 2025 }, corte)).toBe(12);
  });
  it("não soma à meta vendas anteriores à vigência ou posteriores ao corte", () => {
    const rows = ranking({ ...goals, inicioMes: 11 }, users, [sale("a", 10, "2026-11-04"), sale("a", 20, "2026-12-09"), sale("a", 30, "2026-12-28")], "trimestre", corte, true);
    expect(rows.find(r => r.user.id === "a")).toMatchObject({ vendido: 20, meta: 50000 });
  });
});

describe("validação prévia de metas", () => {
  it("mantém valores inativos e recusa IDs externos, duplicados, excedentes, saldos e pesos impossíveis", () => {
    expect(validateGoals({ ...goals, porVendedor: { chefe: 2e6 } }, users)).toBeNull();
    for (const patch of [
      { participantes: ["externo"] }, { participantes: ["chefe", "chefe"] },
      { anual: Infinity }, { porVendedor: { a: -1 } }, { porVendedor: { a: 2e6 } },
      { porVendedor: { a: 1, b: 2, c: 3 } }, { premiacao: { ...DEFAULT_AWARD_CONFIG, pesoVendas: -5 } },
    ]) expect(validateGoals({ ...goals, ...patch }, users)).toBeTruthy();
  });
  it("saldo atual não reduz retroativamente o alvo de recuperação", () => {
    const cut = new Date(2026, 11, 18, 12);
    const r = goalSummary(goals, 1200000, [sale("a", 350, "2026-12-05")], "mes", cut);
    expect(r).toMatchObject({ baseTarget: 100000, recoveryTarget: 1200000, remainingInYear: 1199650, soldInPeriod: 350 });
  });
  it("nota arredondada em 69,5 e ausência de amostra preservam o corte existente", () => {
    for (const [valor, eligible] of [[6949, false], [6950, true]] as const) {
      const [row] = multidimensionalRanking({
        goals: { ...goals, anual: 120000, porVendedor: {}, premiacao: { ...DEFAULT_AWARD_CONFIG, pesoVendas: 100, pesoAtividades: 0, pesoRegistros: 0, pesoQualidadeIA: 0 } },
        users: [user("a")], sales: [sale("a", valor, "2026-11-04")], activities: [], interactions: [], period: "mes", now,
      });
      expect(row.elegivelPremio).toBe(eligible);
    }
  });
});

it("desconta o Natal do ritmo e respeita o fim do período", () => {
  const period = { from: new Date(2026,11,1), to: new Date(2027,0,1) };
  expect(workdaysInRange(period.from,period.to)).toBe(22);
  expect(recordRegressionPace(0,40,period,new Date(2026,11,20))).toMatchObject({ remainingWorkdays: 8, neededPerWorkday: 5 });
  expect(recordRegressionPace(0,40,period,period.to)).toMatchObject({ remainingWorkdays: 0, neededPerWorkday: 0 });
});
