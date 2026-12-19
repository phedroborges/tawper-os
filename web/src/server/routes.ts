import "server-only";

import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import type { RoutePlan } from "@/lib/types";
/** Rotas do banco. Nunca derruba a leitura do CRM: sem a migration 0023 ou sem rotas, volta lista vazia. */
export async function loadRoutes(): Promise<RoutePlan[]> {
  try {
    const sb = getSupabaseAdmin();
    const [plans, stops] = await Promise.all([
      sb.from("route_plans").select("*").eq("organization_id", TAWPER_ORG_ID).neq("status", "cancelled").order("planned_date", { ascending: false }).limit(200),
      sb.from("route_stops").select("*, route_plans!inner(status)").eq("organization_id", TAWPER_ORG_ID).neq("route_plans.status", "cancelled"),
    ]);
    if (plans.error || stops.error) return [];
    const byPlan = new Map<string, typeof stops.data>();
    for (const stop of stops.data ?? []) byPlan.set(stop.route_plan_id as string, [...(byPlan.get(stop.route_plan_id as string) ?? []), stop]);
    return (plans.data ?? []).map((p) => ({
      id: p.id as string,
      ownerId: p.owner_id as string,
      regiao: (p.region_label as string) || "Todas as regiões",
      data: p.planned_date as string,
      kmEstimado: Number(p.estimated_km ?? 0),
      status: p.status === "planned" ? ("planejada" as const) : ("confirmada" as const),
      descricao: (p.notes as string) ?? undefined,
      paradas: (byPlan.get(p.id as string) ?? [])
        .sort((a, b) => Number(a.position) - Number(b.position))
        .map((s) => ({ companyId: s.company_id as string, objetivo: s.objective as string, motivo: (s.reason as string) ?? "", horario: (s.scheduled_at as string) ?? undefined })),
    }));
  } catch {
    return [];
  }
}

export interface RouteInput {
  regiao: string;
  /** Início da primeira visita (ISO). */
  data: string;
  paradas: { companyId: string; objetivo: string; motivo: string; horario?: string }[];
  kmEstimado: number;
  descricao?: string;
  confirm?: boolean;
}
