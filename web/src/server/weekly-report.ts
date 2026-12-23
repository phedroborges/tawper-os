import "server-only";

import { canonicalWhatsApp } from "@/lib/br-ids";
import { isManager } from "@/lib/constants";
import { weeklyReport, weeklyReportText, weekOf } from "@/lib/weekly-report";
import { sendWhatsAppAgentText } from "@/server/ai/whatsapp/stevo";
import { loadTeam } from "@/server/auth/team";
import { loadConfigSafe } from "@/server/config";
import { loadCrmSnapshot } from "@/server/crm";
import { allowlist, appLink, deliverOnce } from "@/server/reminders";

async function load() {
  const [team, snap, config] = await Promise.all([loadTeam(true), loadCrmSnapshot(), loadConfigSafe()]);
  return { team, data: { ...snap, config } };
}

type Data = Awaited<ReturnType<typeof load>>["data"];

function textFor(data: Data, viewerId: string, now: Date, back: number) {
  const viewer = data.users.find((u) => u.id === viewerId);
  if (!viewer) return null;
  const week = weekOf(now, back);
  return { week, text: weeklyReportText(weeklyReport(data, viewer, week, now), week, appLink(`/metas/semana?volta=${back}`)) };
}

/** Manda o relatório da semana escolhida só para o WhatsApp de quem pediu. Não depende da chave do envio automático. */
export async function sendWeeklyReportToMe(userId: string, back: number, now = new Date()) {
  const { team, data } = await load();
  const phone = canonicalWhatsApp(team.find((m) => m.id === userId)?.phone);
  if (!phone) throw new Error("Cadastre seu WhatsApp em Minha conta para receber o relatório.");
  const report = textFor(data, userId, now, back);
  if (!report) throw new Error("Não foi possível montar o relatório para o seu usuário.");
  await sendWhatsAppAgentText(phone, report.text);
}

/** Relatório da semana passada para cada gestor, uma vez por semana. Só roda com a chave ligada (Metas › Relatório semanal). */
export async function sendWeeklyReport(now = new Date()) {
  const config = await loadConfigSafe();
  const result = { enabled: config.weeklyReportEnabled, sent: 0, skipped: 0, failed: [] as string[] };
  if (!config.weeklyReportEnabled) return result;
  const { team, data } = await load();
  const only = allowlist();
  for (const user of data.users.filter((u) => isManager(u))) {
    const member = team.find((m) => m.id === user.id && m.ativo);
    const phone = canonicalWhatsApp(member?.phone);
    const report = member && phone && (!only || only.has(phone)) ? textFor(data, user.id, now, 1) : null;
    if (!member || !report) {
      result.skipped += 1;
      continue;
    }
    const sent = await deliverOnce({
      member, phone, text: report.text, dedupe: `relatorio-semanal:${member.id}:${report.week.from}`, title: "Relatório da semana pelo WhatsApp",
      link: "/metas/semana?volta=1", sourceKind: "whatsapp_weekly_report", field: "relatorio_semanal", wait: result.sent > 0,
    });
    if (typeof sent === "object") result.failed.push(sent.failed);
    else result[sent] += 1;
  }
  return result;
}
