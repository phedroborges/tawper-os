import { toBusinessDay } from "@/lib/route-schedule";

const DAY = 86_400_000;

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Data relativa a hoje, com hora fixa — usada pelo seed para manter a demo sempre "atual". */
export function rel(days: number, hour = 9, minute = 0, base = new Date()) {
  const x = addDays(startOfDay(base), days);
  x.setHours(hour, minute, 0, 0);
  return x.toISOString();
}

/**
 * Prazo de tarefa: soma os dias e, se cair em sábado, domingo ou feriado nacional fixo,
 * passa para o próximo dia útil (antes a tarefa podia vencer num domingo).
 */
export function relUtil(days: number, hour = 9, minute = 0, base = new Date()) {
  const x = toBusinessDay(addDays(startOfDay(base), days));
  x.setHours(hour, minute, 0, 0);
  return x.toISOString();
}

export function relMinutes(mins: number, base = new Date()) {
  return new Date(base.getTime() + mins * 60_000).toISOString();
}

export function dayDiff(a: string | Date, b: string | Date = new Date()) {
  return Math.round((startOfDay(new Date(a)).getTime() - startOfDay(new Date(b)).getTime()) / DAY);
}

export function daysSince(iso: string, now = new Date()) {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));
}

export type DueState = "atrasada" | "hoje" | "amanha" | "proxima";

export function dueState(iso: string, now = new Date()): DueState {
  const d = dayDiff(iso, now);
  if (d < 0) return "atrasada";
  if (d === 0) return "hoje";
  if (d === 1) return "amanha";
  return "proxima";
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/**
 * "2026-12-22" (só a data, como planned_date) vira meia-noite local, não UTC: no Brasil o UTC
 * mostrava o dia anterior (21/12). Data com horário segue como veio.
 */
function asDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
}

export function weekdayName(iso: string) {
  return WEEKDAYS[asDate(iso).getDay()];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Montado à mão: toLocaleDateString cria um formatador por chamada, e as listas chamam milhares de vezes. */
function fmtLocal(d: Date, build: (d: Date) => string) {
  return Number.isNaN(+d) ? "Invalid Date" : build(d);
}
const dayMonth = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

export function fmtDate(iso?: string) {
  return iso ? fmtLocal(asDate(iso), (d) => `${dayMonth(d)}/${d.getFullYear()}`) : "—";
}

export function fmtDateShort(iso?: string) {
  return iso ? fmtLocal(asDate(iso), dayMonth) : "—";
}

export function fmtTime(iso: string) {
  return fmtLocal(new Date(iso), (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`);
}

export function fmtDateTime(iso: string) {
  return `${fmtDateShort(iso)} · ${fmtTime(iso)}`;
}

/** "hoje", "amanhã", "sexta, 12/09", "há 3 dias" … */
export function fmtDue(iso: string, now = new Date()) {
  const d = dayDiff(iso, now);
  if (d === 0) return "hoje";
  if (d === 1) return "amanhã";
  if (d === -1) return "ontem";
  if (d < -1) return `há ${-d} dias`;
  if (d < 7) return `${WEEKDAYS_SHORT[new Date(iso).getDay()]}, ${fmtDateShort(iso)}`;
  return fmtDateShort(iso);
}

export function fmtAgo(iso: string, now = new Date()) {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "agora";
  if (mins < 60) return `há ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24 && dayDiff(iso, now) === 0) return `há ${h} h`;
  const d = -dayDiff(iso, now);
  if (d === 1) return "ontem";
  if (d < 30) return `há ${d} dias`;
  const m = Math.round(d / 30);
  return m === 1 ? "há 1 mês" : `há ${m} meses`;
}

export function toInputDate(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromInputDate(v: string, hour = 9) {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0).toISOString();
}

/** Próxima ocorrência de um dia da semana (0 = domingo) a partir de uma data. */
export function nextWeekday(from: Date, dow: number, allowSame = false) {
  const x = startOfDay(from);
  let diff = (dow - x.getDay() + 7) % 7;
  if (diff === 0 && !allowSame) diff = 7;
  return addDays(x, diff);
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

export function longToday(now = new Date()) {
  return now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

/** Período de filtro em datas de calendário ("AAAA-MM-DD"); vazio = sem limite daquele lado. */
export interface Period {
  from: string;
  to: string;
}

export const NO_PERIOD: Period = { from: "", to: "" };

const civilFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function businessDate(iso: string | Date) {
  if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isFinite(+d) ? civilFormatter.format(d) : "";
}

function validDay(day: string) {
  if (!day) return true;
  const d = new Date(day + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === day;
}

/** Último período conferido: os filtros testam a lista inteira contra o mesmo período. */
let checked = { ...NO_PERIOD, error: "" };

export function periodError({ from, to }: Period) {
  if (checked.from !== from || checked.to !== to) {
    const error = !validDay(from) || !validDay(to) ? "Confira as datas informadas."
      : from && to && from > to ? "A data inicial deve ser anterior ou igual à final." : "";
    checked = { from, to, error };
  }
  return checked.error;
}

export function inPeriod(iso: string | undefined, p: Period): boolean {
  if (!iso || periodError(p)) return false;
  const day = businessDate(iso);
  return !!day && (!p.from || day >= p.from) && (!p.to || day <= p.to);
}

export type PeriodPreset = "tudo" | "mes" | "mes_passado" | "30" | "90" | "ano";

export function presetPeriod(preset: PeriodPreset, now = new Date()): Period {
  const today = businessDate(now);
  const anchor = new Date(today + "T12:00:00Z");
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const y = anchor.getUTCFullYear();
  const m = anchor.getUTCMonth();
  switch (preset) {
    case "mes":
      return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
    case "mes_passado":
      return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
    case "30":
    case "90":
      return { from: iso(new Date(+anchor - (Number(preset) - 1) * DAY)), to: today };
    case "ano":
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    default:
      return NO_PERIOD;
  }
}
