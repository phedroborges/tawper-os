import { describe, expect, it } from "vitest";
import type { Goals } from "./config";
import type { Activity, Company, Interaction, User } from "./types";
import { weeklyReport, weeklyReportText, weekOf, weekRecordGoal, type WeeklyData } from "./weekly-report";

const user = (id: string, role: User["role"]) => ({ id, name: id, short: id, role }) as User;
const gestor = user("Gilda", "gestor"), ana = user("Ana", "vendedor"), beto = user("Beto", "vendedor");
const act = (id: string, extra: Partial<Activity>) => ({ id, companyId: "c1", tipo: "Ligação", titulo: id, ownerId: "Ana", dueAt: "2026-12-16T12:00:00Z", status: "concluida", ...extra }) as Activity;
const note = (id: string, extra: Partial<Interaction>) => ({ id, companyId: "c1", canal: "Nota", at: "2026-12-16T12:00:00Z", autorId: "Ana", titulo: id, kind: "note", ...extra }) as Interaction;
const company = (id: string, extra: Partial<Company> = {}) => ({ id, nome: id, ownerId: "Ana", status: "ativa", ...extra }) as Company;
const quarta = new Date("2026-12-23T15:00:00Z");
const passada = weekOf(quarta, 1);
const goals = { ano: 2026, anual: 0, porVendedor: {}, atividades: [], registros: { meta: 4, por: "semana" } } as unknown as Goals;
const data = (extra: Partial<WeeklyData>): WeeklyData => ({ users: [gestor, ana, beto], companies: [], activities: [], interactions: [], config: { goals }, ...extra });

describe("relatório semanal de registros", () => {
  it("a semana vai de segunda a domingo, pelo dia de Brasília", () => {
    expect(weekOf(quarta)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(passada).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    // Domingo às 23h em Brasília já é segunda em UTC: continua na semana que termina.
    expect(weekOf(new Date("2026-12-21T02:00:00Z"))).toEqual(passada);
  });

  it("soma registros, visitas, ligações e clientes, e ignora cobrança do gestor e outra semana", () => {
    const [row] = weeklyReport(data({
      activities: [act("a1", {}), act("a2", { tipo: "Visita", companyId: "c2", completedAt: "2026-12-21T01:00:00Z" }), act("fora", { completedAt: "2026-12-21T12:00:00Z" })],
      interactions: [note("n1", {}), note("n2", { canal: "Visita", companyId: "c3" }), note("cob", { kind: "cobranca" }), note("robo", { autorId: "ia", companyId: "c4" })],
    }), ana, passada, quarta);
    expect(row).toMatchObject({ registros: 4, meta: 4, situacao: "bateu", visitas: 2, ligacoes: 1, clientes: 3, tarefasFeitas: 2 });
  });

  it("aponta cliente ativo sem registro e tarefa vencida ainda aberta", () => {
    const [row] = weeklyReport(data({
      companies: [company("c1"), company("c4"), company("espera", { status: "espera" }), company("outro", { ownerId: "Beto" })],
      activities: [act("aberta", { status: "pendente" }), act("futura", { status: "pendente", dueAt: "2026-12-22T12:00:00Z" })],
      interactions: [note("n1", { autorId: "Beto" }), note("robo", { autorId: "ia", companyId: "c4" })],
    }), ana, passada, quarta);
    expect(row!.semRegistro.map((c) => c.id)).toEqual(["c4"]);
    expect(row).toMatchObject({ atrasadas: 1, carteira: 2, registros: 0, situacao: "abaixo" });
  });

  it("vendedor só vê a própria linha; gestor vê a equipe", () => {
    expect(weeklyReport(data({}), beto, passada, quarta).map((r) => r.user.id)).toEqual(["Beto"]);
    expect(weeklyReport(data({}), gestor, passada, quarta).map((r) => r.user.id)).toEqual(["Ana", "Beto"]);
  });

  it("semana em andamento compara com o esperado para hoje", () => {
    const notes = ["2026-12-21", "2026-12-22"].map((day) => note(day, { at: `${day}T12:00:00Z` }));
    expect(weeklyReport(data({ interactions: notes }), ana, weekOf(quarta), quarta)[0]!.situacao).toBe("no ritmo");
    expect(weeklyReport(data({ interactions: notes }), ana, weekOf(quarta), new Date("2026-12-25T15:00:00Z"))[0]!.situacao).toBe("abaixo");
  });

  it("converte a meta do mês e a do dia para a semana", () => {
    const by = (registros: Goals["registros"]) => weekRecordGoal({ ...goals, registros }, "Ana", passada);
    expect(by({ meta: 46, por: "mes" })).toBe(10); // dezembro/2026 tem 23 dias úteis
    expect(by({ meta: 3, por: "dia" })).toBe(15);
    expect(by({ meta: 4, por: "semana", porVendedor: { Ana: 9 } })).toBe(9);
  });

  it("a mensagem do gestor é curta e traz o link", () => {
    const text = weeklyReportText(weeklyReport(data({ activities: [act("a1", {})] }), gestor, passada, quarta), passada, "https://exemplo/metas/semana");
    expect(text).toContain("*Relatório da semana* (14/12 a 20/12)");
    expect(text).toContain("*Ana*: 1 de 4 (abaixo), 1 cliente, 0 visitas, 1 ligação");
    expect(text).toContain("https://exemplo/metas/semana");
  });
});
