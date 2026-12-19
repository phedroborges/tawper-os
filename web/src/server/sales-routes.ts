import "server-only";

import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { routeNameKey } from "@/lib/sales-routes";

const isUuid = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function cleanName(nome: string) {
  return String(nome ?? "").replace(/\s+/g, " ").trim();
}

function missingTable(message: string) {
  return /sales_route_companies|schema cache|does not exist/i.test(message);
}

const NEEDS_0031 = "O banco ainda não tem rotas com várias empresas. Aplique a migration 0031.";

/** Recusa nome repetido do mesmo vendedor, sem diferença de acento ou maiúscula ("Goiás" = "Goias"). */
async function assertFreeName(nome: string, ownerId: string | null, exceptId?: string) {
  const sb = getSupabaseAdmin();
  const list = await sb.from("sales_routes").select("id, name, owner_id").eq("organization_id", TAWPER_ORG_ID);
  if (list.error) throw new Error(list.error.message);
  const key = routeNameKey(nome);
  const clash = (list.data ?? []).find((r) => r.id !== exceptId && ((r.owner_id as string | null) ?? null) === ownerId && routeNameKey(r.name as string) === key);
  if (clash) throw new Error(`Já existe a rota "${clash.name}" para este vendedor. Abra essa rota e acrescente as empresas nela.`);
}

/** Troca as empresas da rota pela lista dada (acrescenta as novas e tira as que saíram). */
async function setRouteCompanies(routeId: string, companyIds: string[]) {
  const sb = getSupabaseAdmin();
  const wanted = [...new Set(companyIds.filter(isUuid))];
  const current = await sb.from("sales_route_companies").select("company_id").eq("organization_id", TAWPER_ORG_ID).eq("route_id", routeId);
  if (current.error) throw new Error(missingTable(current.error.message) ? NEEDS_0031 : current.error.message);
  const have = new Set((current.data ?? []).map((r) => r.company_id as string));
  const add = wanted.filter((id) => !have.has(id));
  const drop = [...have].filter((id) => !wanted.includes(id));
  if (drop.length) {
    const del = await sb.from("sales_route_companies").delete().eq("organization_id", TAWPER_ORG_ID).eq("route_id", routeId).in("company_id", drop);
    if (del.error) throw new Error(del.error.message);
  }
  if (add.length) {
    const ins = await sb
      .from("sales_route_companies")
      .insert(add.map((company_id) => ({ organization_id: TAWPER_ORG_ID, route_id: routeId, company_id })));
    if (ins.error) throw new Error(ins.error.message);
  }
}

export async function previousRouteCompanies(routeId?: string): Promise<string[]> {
  if (!routeId) return [];
  if (!isUuid(routeId)) throw new Error("Rota inválida.");
  const { data, error } = await getSupabaseAdmin().from("sales_route_companies").select("company_id").eq("organization_id", TAWPER_ORG_ID).eq("route_id", routeId);
  if (error) throw new Error("Falha ao conferir os vínculos da rota.");
  return data.map(row => row.company_id as string);
}

export type SalesRouteInput = { id?: string; nome: string; ownerId?: string | null; companyIds?: string[] };

/** Cria ou edita a rota (nome, vendedor responsável e empresas). Devolve o id. */
export async function saveSalesRoute(input: SalesRouteInput): Promise<string> {
  const sb = getSupabaseAdmin();
  const nome = cleanName(input.nome);
  if (nome.length < 2) throw new Error("Dê um nome à rota (pelo menos 2 letras).");
  const ownerId = isUuid(input.ownerId) ? input.ownerId : null;
  await assertFreeName(nome, ownerId, input.id);
  let id = input.id;
  if (id) {
    if (!isUuid(id)) throw new Error("Esta rota ainda não está no banco.");
    const upd = await sb.from("sales_routes").update({ name: nome, owner_id: ownerId }).eq("id", id).eq("organization_id", TAWPER_ORG_ID);
    if (upd.error) throw new Error(upd.error.message);
  } else {
    const ins = await sb.from("sales_routes").insert({ organization_id: TAWPER_ORG_ID, name: nome, owner_id: ownerId }).select("id").single();
    if (ins.error || !ins.data) throw new Error(ins.error?.message ?? "Não foi possível criar a rota.");
    id = ins.data.id as string;
  }
  if (input.companyIds) await setRouteCompanies(id, input.companyIds);
  return id;
}

export async function deleteSalesRoute(id: string) {
  if (!isUuid(id)) throw new Error("Esta rota ainda não está no banco.");
  const del = await getSupabaseAdmin().from("sales_routes").delete().eq("id", id).eq("organization_id", TAWPER_ORG_ID);
  if (del.error) throw new Error(del.error.message);
}

/** Rotas de uma empresa, pelo cadastro do cliente: acrescenta e tira só as ligações dela. */
export async function setCompanyRoutes(companyId: string, routeIds: string[]) {
  if (!isUuid(companyId)) return;
  const sb = getSupabaseAdmin();
  const wanted = [...new Set(routeIds.filter(isUuid))];
  const current = await sb.from("sales_route_companies").select("route_id").eq("organization_id", TAWPER_ORG_ID).eq("company_id", companyId);
  if (current.error) {
    if (!missingTable(current.error.message)) throw new Error(current.error.message);
    // Banco ainda na 0030: uma rota por empresa.
    if (wanted.length > 1) throw new Error(NEEDS_0031);
    const upd = await sb.from("companies").update({ route_id: wanted[0] ?? null }).eq("id", companyId).eq("organization_id", TAWPER_ORG_ID);
    if (upd.error) throw new Error(upd.error.message);
    return;
  }
  const have = new Set((current.data ?? []).map((r) => r.route_id as string));
  const add = wanted.filter((id) => !have.has(id));
  const drop = [...have].filter((id) => !wanted.includes(id));
  if (drop.length) {
    const del = await sb.from("sales_route_companies").delete().eq("organization_id", TAWPER_ORG_ID).eq("company_id", companyId).in("route_id", drop);
    if (del.error) throw new Error(del.error.message);
  }
  if (add.length) {
    const ins = await sb.from("sales_route_companies").insert(add.map((route_id) => ({ organization_id: TAWPER_ORG_ID, route_id, company_id: companyId })));
    if (ins.error) throw new Error(ins.error.message);
  }
}
