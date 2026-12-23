import { canonicalWhatsApp, formatCNPJ } from "../br-ids";
import { EMPTY_CONFIG } from "../config";
import { confirmationDue, scheduleRoute } from "../route-schedule";
import { composeRouteDescription, visitConfirmationText, visitRouteDescription } from "../route-text";
import { buildSeed } from "../seed";
import type { AuditEntry, Company, DemoData, Interaction, RouteStop } from "../types";
import { useUI } from "../ui-store";
import { money, uid } from "../utils";
import { DEFAULT_USER_ID, USE_SUPABASE, type AppState, type Session } from "./types";

export const nowIso = () => new Date().toISOString();

export function auditEntry(p: Omit<AuditEntry, "id" | "at"> & { at?: string }): AuditEntry {
  return { id: uid("au"), at: p.at ?? nowIso(), ...p };
}

export function interaction(p: Omit<Interaction, "id" | "at"> & { at?: string }): Interaction {
  return { id: uid("i"), at: p.at ?? nowIso(), ...p };
}

export function fmtField(key: keyof Company, v: unknown, users: DemoData["users"], companies: Company[]) {
  if (v === undefined || v === null || v === "") return undefined;
  if (key === "ownerId") return users.find((u) => u.id === v)?.name ?? String(v);
  if (key === "influenciadoraId") return companies.find((c) => c.id === v)?.nome ?? String(v);
  if (key === "potencialMensal") return money(v as number);
  if (key === "cnpj") return formatCNPJ(String(v));
  if (Array.isArray(v)) return v.length ? v.join(", ") : undefined;
  return String(v);
}

/** Mostra o erro para quem usou. Nenhuma gravação falha em silêncio. */
export function reportError(e: unknown, prefix = "Não foi possível concluir") {
  const message = e instanceof Error ? e.message : String(e);
  useUI.getState().toast(prefix, { tone: "warn", sub: message });
}

/** Sessão vencida, antiga ou acesso desativado no painel Equipe: volta para a tela de login. */
export function goToLogin() {
  if (typeof window === "undefined" || window.location.pathname === "/entrar") return;
  window.location.assign(`/entrar?next=${encodeURIComponent(window.location.pathname)}`);
}

export function emptyCrm(): DemoData & Session {
  const seed = buildSeed();
  return {
    ...seed,
    companies: [],
    contacts: [],
    deals: [],
    strategies: [],
    strategyHistory: [],
    suggestions: [],
    activities: [],
    interactions: [],
    conversations: [],
    quotes: [],
    audit: [],
    notifications: [],
    routes: [],
    salesRoutes: [],
    vendas: [],
    seq: { codigo: 1, quote: 1 },
    currentUserId: DEFAULT_USER_ID,
    config: EMPTY_CONFIG,
  };
}

export function freshState(): DemoData & Session {
  return USE_SUPABASE ? emptyCrm() : { ...buildSeed(), currentUserId: DEFAULT_USER_ID, config: EMPTY_CONFIG };
}

export const memoryStorage: Storage = {
  get length() {
    return 0;
  },
  clear() {},
  getItem() {
    return null;
  },
  key() {
    return null;
  },
  removeItem() {},
  setItem() {},
};

export function routeNarrative(companies: Company[], paradas: RouteStop[], km: number, aiText?: string) {
  const stops = paradas.map((stop) => {
    const company = companies.find((item) => item.id === stop.companyId);
    return {
      nome: company?.nome ?? "Conta",
      cidade: company?.cidade,
      uf: company?.uf,
      motivo: stop.motivo || stop.objetivo,
    };
  });
  return composeRouteDescription(aiText, stops, km);
}

export function scheduleRouteVisits(
  get: () => AppState,
  route: { ownerId: string; data: string; paradas: RouteStop[]; descricao?: string },
) {
  // Rota antiga, sem horário gravado: agenda com 1h de estrada entre as paradas.
  const fallback = scheduleRoute(
    new Date(route.data),
    route.paradas.map((stop, i) => ({ id: stop.companyId, driveMinutes: i === 0 ? 0 : 60 })),
  );
  route.paradas.forEach((stop, index) => {
    const s = get();
    const company = s.companies.find((item) => item.id === stop.companyId);
    const nome = company?.nome ?? stop.objetivo.replace(/^Visita:\s*/i, "");
    const visitAt = stop.horario ? new Date(stop.horario) : fallback.stops[index].arrive;
    s.addActivity({
      companyId: stop.companyId,
      ownerId: route.ownerId,
      tipo: "Visita",
      titulo: `Visita: ${nome}`,
      descricao: visitRouteDescription(route.descricao ?? "", index, route.paradas.length),
      dueAt: visitAt.toISOString(),
      prioridade: "Média",
      origem: "ia",
    });
    // Confirmação com o cliente no dia útil anterior: sem ela a viagem pode ser perdida.
    const contato =
      s.contacts.find((c) => c.companyId === stop.companyId && c.ativo !== false && c.whatsapp) ??
      s.contacts.find((c) => c.companyId === stop.companyId);
    const texto = visitConfirmationText(contato?.nome, visitAt, s.users.find((u) => u.id === route.ownerId)?.short);
    const link = contato?.whatsapp ? `\nEnviar: https://wa.me/${canonicalWhatsApp(contato.whatsapp)}?text=${encodeURIComponent(texto)}` : "";
    s.addActivity({
      companyId: stop.companyId,
      ownerId: route.ownerId,
      tipo: "WhatsApp",
      titulo: `Confirmar visita: ${nome}`,
      descricao: `Mensagem pronta para ${contato?.nome ?? "o contato"}:\n"${texto}"${link}`,
      dueAt: confirmationDue(visitAt).toISOString(),
      prioridade: "Alta",
      origem: "regra",
    });
  });
}
