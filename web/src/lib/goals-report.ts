// Metas e vendas para a IA responder "quem está dentro da meta?". Mesma conta e mesma regra da tela Metas.

import type { AppConfig } from "./config";
import { isManager } from "./constants";
import { annualGoalOf, elapsed, goalStartsIn, goalSummary, periodRange, recordGoalForSeller, recordRegressionPace, salesOf, sellerRecordsDone, sellersOf, sold, targetDone, TARGET_UNIT, TARGET_WINDOW, type GoalPeriod } from "./goals";
import type { Activity, Deal, Interaction, User, Venda } from "./types";
import { money, normalize } from "./utils";
import { weeklyReport, weekLabel, weekOf } from "./weekly-report";

export interface GoalsData {
  users: User[];
  deals: Deal[];
  vendas?: Venda[];
  config?: Partial<Pick<AppConfig, "goals" | "carteira">>;
}

export type GoalStatus = "bateu" | "dentro" | "abaixo" | "sem meta";

const STATUS: Record<GoalStatus, string> = { bateu: "já bateu a meta", dentro: "dentro da meta (no ritmo)", abaixo: "abaixo da meta", "sem meta": "sem meta no período" };

/** O servidor roda em UTC e a conta usa o calendário local: sem isto, uma venda das 22h do dia 31 cairia no mês seguinte. */
export const inBrazil = (at: Date) => new Date(at.getTime() + (at.getTimezoneOffset() - 180) * 60_000);

const brazilIso = (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : inBrazil(new Date(iso)).toISOString());
const RECORD_STATUS = { batida: "já bateu", no_ritmo: "no ritmo", atrasado: "abaixo do ritmo" } as const;

/** Meta de registros do mês e metas de atividade, como na tela Metas. Vendedor recebe só a própria linha. */
export function recordsContext(d: GoalsData & { activities: Activity[]; interactions: Interaction[] }, user: User, at = new Date()) {
  const now = inBrazil(at);
  const goals = d.config?.goals;
  const range = periodRange("mes", now);
  const activities = d.activities.map((a) => ({ ...a, dueAt: brazilIso(a.dueAt), completedAt: a.completedAt && brazilIso(a.completedAt) }));
  const interactions = d.interactions.map((i) => ({ ...i, at: brazilIso(i.at) }));
  return sellersOf(d.users, goals?.participantes)
    .filter((person) => isManager(user) || person.id === user.id)
    .map((person) => {
      const pace = recordRegressionPace(sellerRecordsDone(activities, interactions, person.id, range), recordGoalForSeller(goals, person.id, "mes", now).meta, range, now);
      return {
        nome: person.short,
        registrosNoMes: pace.done,
        metaDeRegistrosNoMes: pace.target,
        situacao: RECORD_STATUS[pace.status],
        ...(goals?.atividades.length ? { atividades: goals.atividades.map((t) => `${t.tipo}: ${targetDone(t, activities, person.id, now)} ${TARGET_WINDOW[t.por]}, meta ${t.quantidade} ${TARGET_UNIT[t.por]}`) } : {}),
      };
    });
}

/** Relatório da semana passada e da atual, com os mesmos números da tela. Vendedor recebe só a própria linha. */
export function weekContext(d: Parameters<typeof weeklyReport>[0], user: User, now = new Date()) {
  return [weekOf(now, 1), weekOf(now)].map((week, i) => ({
    semana: `${i ? "atual" : "passada"}, ${weekLabel(week)}`,
    vendedores: weeklyReport(d, user, week, now).map((r) => ({
      nome: r.user.short, registros: r.registros, meta: r.meta, situacao: r.situacao, visitas: r.visitas, ligacoes: r.ligacoes,
      clientesAtendidos: r.clientes, tarefasAtrasadas: r.atrasadas, clientesAtivosSemRegistro: r.semRegistro.length,
    })),
  }));
}

/** Quem pergunta vê o que pode: gestor, a equipe toda; vendedor, só ele mesmo. */
export function goalsReport(d: GoalsData, user: User, at = new Date()) {
  const now = inBrazil(at);
  const manager = isManager(user);
  const goals = d.config?.goals && d.config.goals.anual > 0 ? d.config.goals : null;
  const sales = salesOf(d.deals, d.vendas).map((sale) => ({ ...sale, at: inBrazil(sale.at) })).filter((sale) => sale.at <= now);
  const sellers = sellersOf(d.users, goals?.participantes);
  const comecaEm = goals ? goalStartsIn(goals, now) : null;
  const month = periodRange("mes", now);
  const lastMonth = periodRange("mes", new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const year = periodRange("ano", now);

  const line = (annual: number, period: GoalPeriod, ownerId?: string) => {
    const summary = goals && !comecaEm ? goalSummary(goals, annual, sales, period, now, ownerId) : null;
    const meta = summary?.baseTarget ?? 0;
    const vendido = summary?.soldInPeriod ?? sold(sales, period === "ano" ? year : month, ownerId);
    const esperado = summary ? meta * elapsed(summary.range, now) : 0;
    const status: GoalStatus = meta <= 0 ? "sem meta" : vendido >= meta ? "bateu" : vendido >= esperado ? "dentro" : "abaixo";
    return { meta, vendido, falta: Math.max(0, meta - vendido), abaixoDoRitmo: status === "abaixo" ? esperado - vendido : 0, status };
  };

  const eligible = new Set(sellers.map((seller) => seller.id));
  const people = d.users.filter((person) => (manager || person.id === user.id) && (eligible.has(person.id) || sales.some((sale) => sale.ownerId === person.id)));
  const pessoas = people
    .map((person) => {
      const anual = goals ? annualGoalOf(goals, sellers, person.id) : 0;
      return { user: person, anual, mes: line(anual, "mes", person.id), ano: line(anual, "ano", person.id), mesPassado: sold(sales, lastMonth, person.id) };
    })
    .sort((a, b) => b.mes.vendido - a.mes.vendido || b.ano.vendido - a.ano.vendido);

  return {
    comecaEm,
    definida: Boolean(goals),
    empresa: manager ? { anual: goals?.anual ?? 0, mes: line(goals?.anual ?? 0, "mes"), ano: line(goals?.anual ?? 0, "ano"), mesPassado: sold(sales, lastMonth) } : null,
    pessoas,
    /** Venda sem responsável entra no total da empresa e não conta para ninguém. */
    semResponsavel: manager ? sold(sales.filter((sale) => !sale.ownerId), year) : 0,
  };
}

type Line = ReturnType<typeof goalsReport>["pessoas"][number]["mes"];

/** O relatório em texto curto, para entrar no contexto do modelo. */
export function goalsContext(d: GoalsData, user: User, now = new Date()) {
  const report = goalsReport(d, user, now);
  const show = (line: Line) => ({
    vendido: money(line.vendido),
    ...(line.meta > 0 ? { meta: money(line.meta), falta: money(line.falta), situacao: STATUS[line.status], ...(line.abaixoDoRitmo ? { abaixoDoRitmoDeHoje: money(line.abaixoDoRitmo) } : {}) } : {}),
  });
  return {
    regra: !report.definida
      ? "A meta ainda não foi definida no sistema. Responda só com as vendas."
      : report.comecaEm
        ? `A meta começa a contar em ${report.comecaEm}. Até lá ninguém está dentro nem abaixo: diga isso e mostre as vendas que já existem.`
        : "Já bateu = vendeu a meta inteira do período. Dentro da meta = vendeu pelo menos o esperado para o dia de hoje. Abaixo = vendeu menos que o esperado para hoje.",
    fonte: "Vendas do funil e vendas importadas. Para total vendido, use estes números, não os de execucaoDoTime.",
    ...(report.empresa ? { empresa: { metaAnual: report.definida ? money(report.empresa.anual) : undefined, mes: show(report.empresa.mes), mesPassado: money(report.empresa.mesPassado), ano: show(report.empresa.ano) } } : {}),
    vendedores: report.pessoas.map((person) => ({
      nome: person.user.short,
      ...(person.anual > 0 ? { metaAnual: money(person.anual), metaPorMes: money(person.anual / 12) } : {}),
      mes: show(person.mes),
      mesPassado: money(person.mesPassado),
      ano: show(person.ano),
    })),
    ...(report.semResponsavel ? { vendidoNoAnoSemResponsavel: money(report.semResponsavel) } : {}),
  };
}

export const asksAboutGoals = (question: string) => /\bmetas?\b/.test(normalize(question));

/** Resposta pronta, com os mesmos números, para quando a IA está fora do ar. */
export function goalsAnswer(d: GoalsData, user: User, now = new Date()): string {
  const report = goalsReport(d, user, now);
  const own = !isManager(user);
  const sales = report.pessoas.map((person) => `• ${person.user.short}: ${money(person.mes.vendido)} no mês, ${money(person.ano.vendido)} no ano`).join("\n");
  const semMeta = (motivo: string) => `${motivo}${sales ? `\n\n${own ? "Suas vendas" : "Vendas"} até agora:\n${sales}` : "\n\nNão há vendas registradas neste ano."}`;
  if (!report.definida) return semMeta("A meta ainda não foi definida no sistema.");
  if (report.comecaEm) return semMeta(`A meta começa a contar em ${report.comecaEm}. Até lá, ninguém está dentro nem abaixo.`);
  const group = (title: string, ...status: GoalStatus[]) => {
    const rows = report.pessoas.filter((person) => status.includes(person.mes.status));
    return rows.length ? `${title}\n${rows.map(({ user: person, mes }) => `• ${person.short}: vendeu ${money(mes.vendido)} de ${money(mes.meta)}${mes.status === "bateu" ? " (bateu)" : `, faltam ${money(mes.falta)}`}`).join("\n")}` : "";
  };
  const total = report.empresa ? `Empresa no mês: ${money(report.empresa.mes.vendido)} de ${money(report.empresa.mes.meta)} (${STATUS[report.empresa.mes.status]}).` : "";
  return [total, group("Dentro da meta do mês:", "bateu", "dentro"), group("Abaixo da meta do mês:", "abaixo"), "“Dentro” é ter vendido o esperado para o dia de hoje."].filter(Boolean).join("\n\n");
}
