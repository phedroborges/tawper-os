import "server-only";

import { haversineMeters, isValidLatLng, type LatLng } from "@/lib/geo";
import { cidadesDoCadastro, mesmaCidade, nomeBuscavelSemCidade, normBusca as norm } from "@/lib/geo-busca";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { regionIdForUf } from "@/server/persist";

/**
 * Localização automática dos clientes, feita uma vez no servidor.
 * 1) procura a empresa pelo nome (e pela razão social) na cidade/UF: achou um estabelecimento na mesma UF → "place";
 * 2) senão, o centro da cidade → "city" (aproximado, o vendedor ajusta no cadastro);
 * 3) senão, fica sem localização e entra na pendência do cadastro.
 * Quando a cidade gravada não é cidade (ex.: "Nordeste") e o Google acha a empresa, a cidade real é gravada.
 * Sem cidade para conferir, nome curto não é procurado; sem UF, só vale o resultado que o Google não marcou como parcial.
 */

type Hit = LatLng & { types: string[]; uf?: string; cidade?: string; parcial: boolean };

const PLACE_TYPES = new Set(["establishment", "point_of_interest", "premise", "subpremise", "industrial"]);
const CITY_TYPES = new Set(["locality", "administrative_area_level_2"]);

function apiKey() {
  return (process.env.GOOGLE_GEOCODING_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();
}

async function geocode(query: string, key: string): Promise<Hit[]> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", query);
  url.searchParams.set("components", "country:BR");
  url.searchParams.set("region", "br");
  url.searchParams.set("language", "pt-BR");
  url.searchParams.set("key", key);
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const body = (await res.json()) as {
    status: string;
    error_message?: string;
    results?: { types?: string[]; partial_match?: boolean; geometry?: { location?: { lat: number; lng: number } }; address_components?: { long_name: string; short_name: string; types: string[] }[] }[];
  };
  if (body.status === "ZERO_RESULTS") return [];
  if (body.status !== "OK") throw new Error(body.error_message || `Google: ${body.status}`);
  return (body.results ?? []).flatMap((r) => {
    const loc = r.geometry?.location;
    if (!loc || !isValidLatLng(loc)) return [];
    const comp = r.address_components ?? [];
    const uf = comp.find((c) => c.types.includes("administrative_area_level_1"))?.short_name;
    const cidade = (comp.find((c) => c.types.includes("locality")) ?? comp.find((c) => c.types.includes("administrative_area_level_2")))?.long_name;
    return [{ lat: loc.lat, lng: loc.lng, types: r.types ?? [], uf, cidade, parcial: Boolean(r.partial_match) }];
  });
}

const cityCache = new Map<string, Hit | null>();

async function findCity(cidade: string | null, uf: string | null, key: string): Promise<Hit | null> {
  if (!cidade || cidade.trim().length < 3) return null;
  const cacheKey = `${norm(cidade)}|${uf ?? ""}`;
  if (cityCache.has(cacheKey)) return cityCache.get(cacheKey)!;
  const hits = await geocode([cidade, uf, "Brasil"].filter(Boolean).join(", "), key);
  // Só vale se o Google devolveu uma cidade de verdade, na mesma UF e com o mesmo nome (sem acento).
  const hit = hits.find((h) => h.types.some((t) => CITY_TYPES.has(t)) && (!uf || h.uf === uf) && mesmaCidade(h.cidade, cidade)) ?? null;
  cityCache.set(cacheKey, hit);
  return hit;
}

async function findPlace(names: string[], city: Hit | null, cidade: string | null, uf: string | null, key: string): Promise<Hit | null> {
  for (const name of names) {
    if (!city && !nomeBuscavelSemCidade(name)) continue;
    const hits = await geocode([name, city ? cidade : null, uf, "Brasil"].filter(Boolean).join(", "), key);
    const hit = hits.find(
      (h) =>
        h.types.some((t) => PLACE_TYPES.has(t)) &&
        (uf ? h.uf === uf : Boolean(city) || !h.parcial) &&
        // Usina fica na zona rural, mas não a mais de 80 km da sede do município.
        (!city || haversineMeters(city, h) <= 80_000),
    );
    if (hit) return hit;
  }
  return null;
}

export type LocateRow = { id: string; trade_name: string; legal_name: string | null; city: string | null; state: string | null };
export type LocateOutcome = "place" | "city" | "none";

/** Localiza um cliente e grava. Devolve o que achou. */
export async function locateCompany(row: LocateRow): Promise<LocateOutcome> {
  const key = apiKey();
  if (!key) throw new Error("Falta a chave do Google (GOOGLE_GEOCODING_API_KEY) no servidor.");
  const uf = row.state?.trim().toUpperCase() || null;
  const cidades = cidadesDoCadastro(row.city, uf);
  let city: Hit | null = null;
  for (const c of cidades) {
    city = await findCity(c, uf, key);
    if (city) break;
  }
  const names = [...new Set([row.trade_name, row.legal_name].map((n) => (n ?? "").replace(/\s+/g, " ").trim()).filter((n) => n.length >= 3))];
  const place = await findPlace(names, city, city?.cidade ?? null, uf, key);
  const update: Record<string, unknown> = { geo_checked_at: new Date().toISOString() };
  let outcome: LocateOutcome = "none";
  if (place) {
    Object.assign(update, { latitude: place.lat, longitude: place.lng, geo_precision: "place" });
    outcome = "place";
    // Cidade gravada não é cidade (ex.: "Nordeste"): fica a cidade onde o Google achou a empresa.
    if (!city && place.cidade) {
      update.city = place.cidade;
      if (!uf && place.uf) {
        update.state = place.uf;
        update.region_id = await regionIdForUf(place.uf);
      }
    }
  } else if (city) {
    Object.assign(update, { latitude: city.lat, longitude: city.lng, geo_precision: "city" });
    outcome = "city";
  }
  // Mesma cidade com outra grafia ("Chapadao do Sul", "Maringá - Pr") fica com o nome certo; cadastro com duas cidades não muda.
  if (city?.cidade && cidades.length === 1 && city.cidade !== row.city && mesmaCidade(city.cidade, cidades[0])) update.city = city.cidade;
  const upd = await getSupabaseAdmin().from("companies").update(update).eq("id", row.id).eq("organization_id", TAWPER_ORG_ID);
  if (upd.error) {
    if (/geo_precision|geo_checked_at/.test(upd.error.message)) throw new Error("Aplique a migration 0031 antes de localizar os clientes.");
    throw new Error(upd.error.message);
  }
  return outcome;
}

export type LocateBatchResult = { processed: number; place: number; city: number; none: number; remaining: number; errors: string[] };

/** Processa um lote de clientes ainda sem coordenada (e nunca procurados). Chamado em sequência pela tela até acabar. */
export async function locatePendingCompanies(opts: { batch?: number } = {}): Promise<LocateBatchResult> {
  const sb = getSupabaseAdmin();
  const batch = Math.min(Math.max(opts.batch ?? 25, 1), 60);
  const pending = () =>
    sb
      .from("companies")
      .select("id, trade_name, legal_name, city, state", { count: "exact" })
      .eq("organization_id", TAWPER_ORG_ID)
      .neq("status", "merged")
      .is("geo_checked_at", null)
      .is("latitude", null);
  const list = await pending().order("created_at").limit(batch);
  if (list.error) {
    if (/geo_checked_at|geo_precision/.test(list.error.message)) throw new Error("Aplique a migration 0031 antes de localizar os clientes.");
    throw new Error(list.error.message);
  }
  const rows = (list.data ?? []) as LocateRow[];
  const out: LocateBatchResult = { processed: 0, place: 0, city: 0, none: 0, remaining: 0, errors: [] };
  // 4 de cada vez: rápido o bastante e longe do limite da API.
  for (let i = 0; i < rows.length; i += 4) {
    const results = await Promise.allSettled(rows.slice(i, i + 4).map((r) => locateCompany(r)));
    results.forEach((r, j) => {
      out.processed += 1;
      if (r.status === "fulfilled") out[r.value] += 1;
      else out.errors.push(`${rows[i + j]!.trade_name}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
    });
    if (out.errors.length >= 4) break;
  }
  const left = await pending().limit(1);
  out.remaining = left.count ?? 0;
  return out;
}

/** Resumo da localização da base (para o painel de rotas). */
export async function locationSummary() {
  const rows: { latitude: number | null; geo_precision: string | null }[] = [];
  const sb = getSupabaseAdmin();
  for (let from = 0; from < 20_000; from += 1000) {
    const res = await sb.from("companies").select("latitude, geo_precision").eq("organization_id", TAWPER_ORG_ID).neq("status", "merged").range(from, from + 999);
    if (res.error) throw new Error(res.error.message);
    rows.push(...((res.data ?? []) as typeof rows));
    if ((res.data ?? []).length < 1000) break;
  }
  const count = (p: string | null) => rows.filter((r) => r.latitude != null && (r.geo_precision ?? "address") === p).length;
  return {
    total: rows.length,
    exata: count("manual") + count("address"),
    nome: count("place"),
    cidade: count("city"),
    sem: rows.filter((r) => r.latitude == null).length,
  };
}
