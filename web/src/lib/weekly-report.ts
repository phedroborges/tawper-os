// Relatório semanal de registros: o que cada vendedor registrou de segunda a domingo.
// Um registro é o mesmo da tela Metas (atividade concluída ou relato no histórico). Tudo pelo dia de Brasília, então serve na tela e no servidor.

import type { AppConfig, Goals } from "./config";
import { isManager } from "./constants";
import { businessDate, inPeriod, type Period } from "./dates";
import { DEFAULT_RECORD_GOAL, sellersOf, workdaysInRange } from "./goals";
import type { Activity, Company, Interaction, User } from "./types";

const DAY = 86_400_000;
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const shift = (day: string, days: number) => new Date(at(day).getTime() + days * DAY).toISOString().slice(0, 10);
const local = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Segunda a domingo da semana de `now`; `back` = quantas semanas antes. */
export function weekOf(now: Date, back = 0): Period {
  const today = businessDate(now);
  const from = shift(today, -((at(today).getUTCDay() + 6) % 7) - back * 7);
  return { from, to: shift(from, 6) };
}

export const weekLabel = (week: Period) => `${ddmm(week.from)} a ${ddmm(week.to)}`;

/** Meta de registros da pessoa convertida para uma semana de 5 dias úteis. */
export function weekRecordGoal(goals: Goals | null | undefined, sellerId: string, week: Period): number {
  const cfg = goals?.registros && goals.registros.meta > 0 ? goals.registros : DEFAULT_RECORD_GOAL;
  const own = cfg.porVendedor?.[sellerId];
  const base = own && own > 0 ? own : cfg.meta;
  if (cfg.por === "semana") return Math.max(1, Math.round(base));
  if (cfg.por === "dia") return Math.max(1, Math.round(base * 5));
  const monday = local(week.from);
  const month = workdaysInRange(new Date(monday.getFullYear(), monday.getMonth(), 1), new Date(monday.getFullYear(), monday.getMonth() + 1, 1));
  return Math.max(1, Math.round((base * 5) / month));
}

export type WeekStatus = "bateu" | "no ritmo" | "abaixo";

export interface WeekRow {
  user: User;
  registros: number;
  meta: number;
  situacao: WeekStatus;
  visitas: number;
  ligacoes: number;
  /** Clientes diferentes com registro da pessoa na semana. */
  clientes: number;
  tarefasFeitas: number;
  /** Tarefas ainda abertas que venceram até o fim da semana. */
  atrasadas: number;
  carteira: number;
  /** Clientes ativos da carteira em que ninguém da equipe registrou nada na semana. */
  semRegistro: Company[];
}

export interface WeeklyData {
  users: User[];
  companies: Company[];
  activities: Activity[];
  interactions: Interaction[];
  config?: Partial<Pick<AppConfig, "goals">>;
}

/** Gestor vê a equipe; vendedor, só a própria linha. */
export function weeklyReport(d: WeeklyData, viewer: User, week: Period, now = new Date()): WeekRow[] {
  const today = businessDate(now);
  const goals = d.config?.goals;
  const team = new Set(d.users.map((u) => u.id));
  const done = d.activities.filter((a) => a.status === "concluida" && inPeriod(a.completedAt ?? a.dueAt, week));
  const notes = d.interactions.filter((i) => i.kind !== "cobranca" && team.has(i.autorId) && inPeriod(i.at, week));
  const touched = new Set([...done, ...notes].map((x) => x.companyId));
  const late = d.activities.filter((a) => a.status === "pendente" && businessDate(a.dueAt) <= week.to && businessDate(a.dueAt) < today);
  // Semana em andamento: o esperado para hoje. Semana fechada: a meta inteira.
  const fraction = today > week.to ? 1 : Math.min(5, workdaysInRange(local(week.from), local(shift(today, 1)))) / 5;
  return sellersOf(d.users, goals?.participantes)
    .filter((u) => isManager(viewer) || u.id === viewer.id)
    .map((user) => {
      const acts = done.filter((a) => a.ownerId === user.id);
      const own = notes.filter((i) => i.autorId === user.id);
      const kind = (name: "Visita" | "Ligação") => acts.filter((a) => a.tipo === name).length + own.filter((i) => i.canal === name).length;
      const carteira = d.companies.filter((c) => c.ownerId === user.id && c.status === "ativa");
      const registros = acts.length + own.length;
      const meta = weekRecordGoal(goals, user.id, week);
      return {
        user, registros, meta,
        situacao: (registros >= meta ? "bateu" : fraction < 1 && registros >= Math.round(meta * fraction) ? "no ritmo" : "abaixo") as WeekStatus,
        visitas: kind("Visita"),
        ligacoes: kind("Ligação"),
        clientes: new Set([...acts, ...own].map((x) => x.companyId)).size,
        tarefasFeitas: acts.length,
        atrasadas: late.filter((a) => a.ownerId === user.id).length,
        carteira: carteira.length,
        semRegistro: carteira.filter((c) => !touched.has(c.id)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      };
    })
    .sort((a, b) => b.registros / b.meta - a.registros / a.meta || a.user.short.localeCompare(b.user.short, "pt-BR"));
}

export function weekTotals(rows: WeekRow[]) {
  const sum = (pick: (r: WeekRow) => number) => rows.reduce((total, r) => total + pick(r), 0);
  return {
    registros: sum((r) => r.registros), meta: sum((r) => r.meta), visitas: sum((r) => r.visitas), ligacoes: sum((r) => r.ligacoes),
    atrasadas: sum((r) => r.atrasadas), carteira: sum((r) => r.carteira), semRegistro: sum((r) => r.semRegistro.length),
  };
}

const n = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** A mensagem que o gestor recebe no WhatsApp. Uma linha por vendedor, sem lista de clientes. */
export function weeklyReportText(rows: WeekRow[], week: Period, link?: string): string {
  const t = weekTotals(rows);
  return [
    `*Relatório da semana* (${weekLabel(week)})`,
    `Equipe: ${n(t.registros, "registro", "registros")} de ${t.meta}, ${n(t.visitas, "visita", "visitas")}, ${n(t.ligacoes, "ligação", "ligações")}`,
    "",
    ...rows.map((r) => `*${r.user.short}*: ${r.registros} de ${r.meta} (${r.situacao}), ${n(r.clientes, "cliente", "clientes")}, ${n(r.visitas, "visita", "visitas")}, ${n(r.ligacoes, "ligação", "ligações")}, ${n(r.atrasadas, "tarefa atrasada", "tarefas atrasadas")}, ${n(r.semRegistro.length, "cliente", "clientes")} sem registro`),
    ...(link ? ["", `Ver tudo: ${link}`] : []),
  ].join("\n");
}
