import "server-only";

import type { Session } from "@/server/auth/session";
import type { CrmBootstrap } from "@/server/crm";

type Snapshot = NonNullable<CrmBootstrap["snapshot"]>;

/**
 * O que cada pessoa recebe do CRM.
 * Gestor e admin: tudo. Vendedor e representante: a carteira dele e as empresas das rotas dele.
 * Atividades, interações e vendas dos outros vão sem texto nem cliente: servem só para Metas e ranking.
 */
export function scopeBootstrapForUser(body: CrmBootstrap, session: Pick<Session, "userId" | "role" | "isAdmin">): CrmBootstrap {
  const snap = body.snapshot;
  if (!snap) return body;
  if (session.isAdmin || session.role === "admin" || session.role === "gestor") return body;
  return { ...body, snapshot: scopeSnapshot(snap, session.userId) };
}

export function scopeSnapshot(snap: Snapshot, userId: string): Snapshot {
  const myRoutes = new Set(snap.salesRoutes.filter((r) => r.ownerId === userId).map((r) => r.id));
  const myDealCompanies = new Set(snap.deals.filter((d) => d.ownerId === userId).map((d) => d.companyId));
  const visible = new Set(
    snap.companies
      .filter((c) => c.ownerId === userId || c.rotaIds?.some((id) => myRoutes.has(id)) || myDealCompanies.has(c.id))
      .map((c) => c.id),
  );
  const seen = (companyId?: string) => Boolean(companyId && visible.has(companyId));

  return {
    ...snap,
    companies: snap.companies.filter((c) => visible.has(c.id)),
    contacts: snap.contacts.filter((c) => seen(c.companyId)),
    // Negócio ganho dos outros fica (sem título) porque o "vendido" de Metas sai dele.
    deals: snap.deals.flatMap((d) => (seen(d.companyId) ? [d] : d.status === "ganha" ? [{ ...d, titulo: "" }] : [])),
    activities: snap.activities.map((a) => (seen(a.companyId) ? a : { ...a, titulo: "", descricao: undefined, resultado: undefined })),
    interactions: snap.interactions.map((i) => (seen(i.companyId) ? i : { ...i, titulo: "", conteudo: undefined })),
    quotes: snap.quotes.filter((q) => seen(q.companyId)),
    audit: snap.audit.filter((a) => seen(a.companyId) && a.entidade !== "Orçamentos dos representantes" && a.entidade !== "seller_budgets"),
    strategies: snap.strategies.filter((s) => seen(s.companyId)),
    strategyHistory: snap.strategyHistory.filter((s) => seen(s.companyId)),
    routes: snap.routes.filter((r) => r.ownerId === userId),
    salesRoutes: snap.salesRoutes.filter((r) => r.ownerId === userId),
    // Valor e data das vendas dos outros ficam (ranking de Metas); o que foi vendido, não.
    vendas: (snap.vendas ?? []).map((v) => (seen(v.companyId) ? v : { ...v, descricao: undefined })),
  };
}
