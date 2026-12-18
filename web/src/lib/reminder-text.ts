// Texto do lembrete diário que cada pessoa recebe no próprio WhatsApp. Função pura: o envio fica em server/reminders.ts.
// Curto de propósito (até ~12 linhas): com 100 tarefas abertas, a lista inteira não ajuda ninguém.

import { isBusinessDay } from "./route-schedule";
import type { Activity } from "./types";

const TZ = "America/Sao_Paulo";
/** Itens listados em cada bloco; o resto aparece só na contagem. */
const MAX_ITEMS = 3;
const MAX_LINE = 70;

/** Dia do calendário em Brasília ("AAAA-MM-DD"), seja qual for o fuso do servidor. */
export const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
const hour = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const fromKey = (key: string) => new Date(`${key}T12:00:00-03:00`);
const dayLabel = (key: string) => fromKey(key).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "2-digit" });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const clip = (s: string) => (s.length > MAX_LINE ? `${s.slice(0, MAX_LINE - 1).trimEnd()}…` : s);

/** Dois dias úteis à frente: quem recebe na quinta já enxerga a segunda. */
export function twoBusinessDaysAhead(todayKey: string): string {
  const d = fromKey(todayKey);
  for (let left = 2; left > 0; ) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isBusinessDay(fromLocal(d))) left -= 1;
  }
  return dayKey(d);
}

/** isBusinessDay lê dia/mês locais; aqui a data já está no meio do dia de Brasília. */
function fromLocal(d: Date) {
  const [y, m, day] = dayKey(d).split("-").map(Number);
  return new Date(y, m - 1, day, 12);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type ReminderInput = {
  nome: string;
  ownerId: string;
  activities: Activity[];
  companyName: (id: string) => string;
  now: Date;
  /** Clientes da carteira sem o cadastro mínimo (aparece numa linha só, em vez das tarefas de cadastro). */
  cadastrosIncompletos?: number;
  /** Contas foco há mais tempo que o prazo sem contato. */
  focoSemContato?: number;
  /** Endereço do Meu dia, para abrir o detalhe. */
  link?: string;
};

/**
 * Monta a mensagem de uma pessoa: até 3 de hoje, até 3 atrasadas, a contagem dos 2 dias úteis seguintes,
 * cadastros incompletos e contas foco. Devolve null quando não há nada a lembrar (ninguém recebe mensagem vazia).
 */
export function buildReminder(input: ReminderInput): string | null {
  const today = dayKey(input.now);
  const ahead = twoBusinessDaysAhead(today);
  // Tarefas de cadastro entram só na linha de cadastros: listadas uma a uma, afogariam o resto.
  const mine = input.activities
    .filter((a) => a.ownerId === input.ownerId && a.status === "pendente" && a.tipo !== "Cadastro")
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const hoje = mine.filter((a) => dayKey(a.dueAt) === today);
  const atrasadas = mine.filter((a) => dayKey(a.dueAt) < today);
  const depois = mine.filter((a) => dayKey(a.dueAt) === ahead);
  const cadastros = input.cadastrosIncompletos ?? 0;
  const foco = input.focoSemContato ?? 0;
  if (!hoje.length && !atrasadas.length && !depois.length && !cadastros && !foco) return null;

  const parts = [`*Bom dia, ${input.nome}!* Seu dia no Tawper OS (${dayLabel(today)}):`];
  if (hoje.length) {
    const items = hoje.slice(0, MAX_ITEMS).map((a) => clip(`• ${hour(a.dueAt)} ${a.tipo} — ${input.companyName(a.companyId)}: ${a.titulo}`));
    parts.push([`*Hoje (${hoje.length})*${hoje.length > MAX_ITEMS ? ` · as ${MAX_ITEMS} primeiras` : ""}`, ...items].join("\n"));
  } else {
    parts.push("*Hoje:* nada marcado.");
  }
  if (atrasadas.length) {
    // As mais recentes primeiro: são as que ainda dá para salvar.
    const items = [...atrasadas]
      .reverse()
      .slice(0, MAX_ITEMS)
      .map((a) => clip(`• ${input.companyName(a.companyId)}: ${a.titulo} (${shortDate(a.dueAt)})`));
    parts.push([`*Atrasadas (${atrasadas.length})*`, ...items].join("\n"));
  }
  const resumo: string[] = [];
  if (depois.length) resumo.push(`*Para ${dayLabel(ahead)}:* ${plural(depois.length, "tarefa", "tarefas")}`);
  if (cadastros) resumo.push(`*Cadastros incompletos:* ${plural(cadastros, "cliente", "clientes")}`);
  if (foco) resumo.push(`*Contas foco sem contato:* ${plural(foco, "cliente", "clientes")}`);
  if (resumo.length) parts.push(resumo.join("\n"));
  parts.push(input.link ? `Detalhes: ${input.link}\nOu responda aqui para registrar o que fez.` : "Responda aqui para registrar o que fez.");
  return parts.join("\n\n");
}
