import type { Company, SalesRoute, User } from "./types";
import { foldKey } from "./utils";

/** Chave do nome da rota: sem acento, minúscula e com espaços únicos ("Goiás" = "Goias" = " goias "). */
export const routeNameKey = foldKey;

/** "Barretos · Renan": o mesmo nome pode existir para vendedores diferentes. */
export function routeLabel(route: SalesRoute, users: Pick<User, "id" | "short">[]) {
  const owner = route.ownerId ? users.find((u) => u.id === route.ownerId)?.short : undefined;
  return owner ? `${route.nome} · ${owner}` : `${route.nome} · sem vendedor`;
}

export function companiesOfRoute(companies: Company[], routeId: string) {
  return companies.filter((c) => c.rotaIds?.includes(routeId));
}

/** Nomes de rota distintos (sem repetir grafia), para filtros por nome. */
export function distinctRouteNames(companies: { rotas?: string[] }[]) {
  const byKey = new Map<string, string>();
  for (const c of companies) for (const nome of c.rotas ?? []) if (!byKey.has(routeNameKey(nome))) byKey.set(routeNameKey(nome), nome);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
