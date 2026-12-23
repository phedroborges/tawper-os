import "server-only";

import { canonicalWhatsApp } from "@/lib/br-ids";
import { buildReminder, dayKey } from "@/lib/reminder-text";
import { alertsOf, cadastroOfCompany, companiesWithPhone } from "@/lib/selectors";
import type { AppConfig } from "@/lib/config";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { sendWhatsAppAgentText } from "@/server/ai/whatsapp/stevo";
import { loadTeam } from "@/server/auth/team";
import { loadConfigSafe } from "@/server/config";
import { loadCrmSnapshot } from "@/server/crm";

/** Enquanto esta lista existir (telefones separados por vírgula), só esses números recebem. Serve para o teste real. */
export function allowlist() {
  const raw = (process.env.TAWPER_REMINDERS_ONLY ?? "").split(",").map((item) => canonicalWhatsApp(item.trim())).filter(Boolean);
  return raw.length ? new Set(raw) : null;
}

export const appLink = (path: string) => {
  const base = (process.env.APP_PUBLIC_URL ?? "").replace(/\/$/, "");
  return base ? `${base}${path}` : undefined;
};

type Snapshot = Awaited<ReturnType<typeof loadCrmSnapshot>>;

/** Mensagem de hoje de uma pessoa (null quando não há nada a lembrar). */
function messageFor(member: { id: string; short: string }, snap: Snapshot, now: Date, withPhone: Set<string>, config?: AppConfig) {
  const names = new Map(snap.companies.map((c) => [c.id, c.nome]));
  const carteira = snap.companies.filter((c) => c.ownerId === member.id && (c.status === "ativa" || c.status === "espera"));
  const cadastrosIncompletos = carteira.filter((c) => !cadastroOfCompany(snap, c, withPhone).complete).length;
  const focoSemContato = carteira.some((c) => c.foco)
    ? alertsOf({ ...snap, suggestions: [], conversations: [], config: config ? { carteira: config.carteira } : undefined }, { ownerId: member.id, now }).filter((a) => a.tipo === "foco").length
    : 0;
  return buildReminder({
    nome: member.short,
    ownerId: member.id,
    activities: snap.activities,
    companyName: (id) => names.get(id) ?? "cliente",
    now,
    cadastrosIncompletos,
    focoSemContato,
    link: appLink("/meu-dia"),
  });
}

export type ReminderPreview = { userId: string; nome: string; phone: string | null; recebe: boolean; motivo?: string; texto: string | null };

/** Como ficaria a mensagem de hoje de cada pessoa da equipe (nada é enviado). */
export async function previewReminders(now = new Date()): Promise<{ enabled: boolean; previews: ReminderPreview[] }> {
  const [team, snap, config] = await Promise.all([loadTeam(true), loadCrmSnapshot(), loadConfigSafe()]);
  const withPhone = companiesWithPhone(snap);
  const off = new Set(config.remindersOff);
  const only = allowlist();
  const previews = team
    .filter((m) => m.ativo)
    .map((m) => {
      const phone = canonicalWhatsApp(m.phone) || null;
      const motivo = !phone ? "sem WhatsApp no cadastro" : off.has(m.id) ? "desligou o lembrete" : only && !only.has(phone) ? "fora da lista de teste" : undefined;
      return { userId: m.id, nome: m.short, phone, recebe: !motivo, motivo, texto: messageFor(m, snap, now, withPhone, config) };
    });
  return { enabled: config.remindersEnabled, previews };
}

async function audit(recipientId: string, value: string, metadata: Record<string, unknown>, field = "lembrete_diario") {
  await getSupabaseAdmin()
    .from("audit_events")
    .insert({ organization_id: TAWPER_ORG_ID, actor_type: "automation", entity_type: "whatsapp_reminder", entity_id: recipientId, field, new_value: value, metadata })
    .then(
      () => undefined,
      () => undefined,
    );
}

/** Envia para o próprio WhatsApp de quem pediu a mensagem de hoje de uma pessoa da equipe. Não depende da chave geral. */
export async function sendReminderTest(requester: { id: string }, previewOf: string, now = new Date()) {
  const [team, snap, config] = await Promise.all([loadTeam(true), loadCrmSnapshot(), loadConfigSafe()]);
  const me = team.find((m) => m.id === requester.id);
  const phone = canonicalWhatsApp(me?.phone);
  if (!phone) throw new Error("Cadastre seu WhatsApp em Minha conta para receber o teste.");
  const target = team.find((m) => m.id === previewOf) ?? me!;
  const text = messageFor(target, snap, now, companiesWithPhone(snap), config);
  if (!text) throw new Error(`Hoje não haveria mensagem para ${target.short}: nada a lembrar.`);
  const body = target.id === me!.id ? text : `[Teste: mensagem de ${target.short}]\n\n${text}`;
  await sendWhatsAppAgentText(phone, body);
  await audit(me!.id, "teste enviado", { de: target.id });
  return { to: phone, nome: target.short };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Envia uma mensagem que só pode sair uma vez: a linha em `notifications` (dedupe_key único) é gravada antes do envio.
 * `wait` = já saiu mensagem nesta rodada, então espera 20 a 40 s para não parecer disparo em massa.
 */
export async function deliverOnce(opts: { member: { id: string; short: string }; phone: string; text: string; dedupe: string; title: string; link: string; sourceKind: string; field: string; wait: boolean }): Promise<"sent" | "skipped" | { failed: string }> {
  const { member, text } = opts;
  const sb = getSupabaseAdmin();
  const claimed = await sb.from("notifications").insert({
    organization_id: TAWPER_ORG_ID, recipient_id: member.id, type: "system", title: opts.title, body: text, link: opts.link,
    source_kind: opts.sourceKind, dedupe_key: opts.dedupe,
  });
  // 23505 = já enviado. Outro erro: não envia sem conseguir registrar.
  if (claimed.error) return claimed.error.code === "23505" ? "skipped" : { failed: `${member.short}: ${claimed.error.message}` };
  if (opts.wait) await pause(20_000 + Math.floor(Math.random() * 20_000));
  try {
    await sendWhatsAppAgentText(opts.phone, text);
    await audit(member.id, "enviado", { linhas: text.split("\n").length }, opts.field);
    return "sent";
  } catch (e) {
    // Sem idempotência no provedor, uma falha de rede pode ocorrer depois da entrega: não repetir automaticamente.
    await sb.from("notifications").update({ title: `${opts.title}: envio não confirmado`, body: `${text}\n\nNão foi possível comprovar a entrega. Confira o WhatsApp antes de repetir.` }).eq("organization_id", TAWPER_ORG_ID).eq("dedupe_key", opts.dedupe);
    await audit(member.id, "falhou", { erro: e instanceof Error ? e.message : String(e) }, opts.field);
    return { failed: `${member.short}: ${e instanceof Error ? e.message : "falha no envio"}` };
  }
}

/**
 * Lembrete diário: uma mensagem por pessoa, no WhatsApp dela, pelo número do agente.
 * Só roda com a chave geral ligada (Configurações › Lembretes). Entre uma pessoa e outra espera 20 a 40 s,
 * para o envio não parecer disparo em massa. A linha em `notifications` (dedupe_key único) é gravada antes do envio:
 * chamar duas vezes no mesmo dia não repete a mensagem.
 */
export async function sendDailyReminders(now = new Date()) {
  const config = await loadConfigSafe();
  const result = { enabled: config.remindersEnabled, sent: 0, skipped: 0, failed: [] as string[] };
  if (!config.remindersEnabled) return result;
  const [team, snap] = await Promise.all([loadTeam(true), loadCrmSnapshot()]);
  const only = allowlist();
  const off = new Set(config.remindersOff);
  const withPhone = companiesWithPhone(snap);

  for (const member of team) {
    const phone = canonicalWhatsApp(member.phone);
    if (!member.ativo || !phone || off.has(member.id) || (only && !only.has(phone))) {
      result.skipped += 1;
      continue;
    }
    const text = messageFor(member, snap, now, withPhone, config);
    if (!text) {
      result.skipped += 1;
      continue;
    }
    const sent = await deliverOnce({
      member, phone, text, dedupe: `lembrete:${member.id}:${dayKey(now)}`, title: "Lembrete diário pelo WhatsApp", link: "/meu-dia",
      sourceKind: "whatsapp_reminder", field: "lembrete_diario", wait: result.sent > 0,
    });
    if (typeof sent === "object") result.failed.push(sent.failed);
    else result[sent] += 1;
  }
  return result;
}
