import "server-only";

import { juntarLocais, type PlaceHit } from "@/lib/place-search";

/**
 * Procura um lugar pelo nome, sem endereço. Três fontes ao mesmo tempo, na ordem de confiança:
 * Google Places (a busca do Google Maps, só se a API estiver ativada na chave), OpenStreetMap e Google Geocoding.
 */

const TIMEOUT = 8_000;
type Component = { types?: string[]; longText?: string; shortText?: string; long_name?: string; short_name?: string };

function apiKey() {
  return (process.env.GOOGLE_GEOCODING_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();
}

function cidadeUf(components: Component[] = []) {
  const pick = (type: string) => components.find((c) => c.types?.includes(type));
  const cidade = pick("administrative_area_level_2") ?? pick("locality");
  const uf = pick("administrative_area_level_1");
  return { cidade: cidade?.longText ?? cidade?.long_name, uf: uf?.shortText ?? uf?.short_name };
}

/** Chave sem a Places API: não insiste a cada busca, volta a tentar depois de 10 minutos. */
let placesOffUntil = 0;

async function googlePlaces(query: string, key: string): Promise<PlaceHit[]> {
  if (Date.now() < placesOffUntil) return [];
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location,places.addressComponents" },
    body: JSON.stringify({ textQuery: query, languageCode: "pt-BR", regionCode: "BR", pageSize: 6 }),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (res.status === 403) {
    placesOffUntil = Date.now() + 10 * 60_000;
    return [];
  }
  if (!res.ok) throw new Error(`Google Places HTTP ${res.status}`);
  const body = (await res.json()) as { places?: { displayName?: { text?: string }; formattedAddress?: string; location?: { latitude: number; longitude: number }; addressComponents?: Component[] }[] };
  return (body.places ?? []).flatMap((p) =>
    p.location ? [{ nome: p.displayName?.text ?? "", endereco: p.formattedAddress ?? "", lat: p.location.latitude, lng: p.location.longitude, ...cidadeUf(p.addressComponents) }] : [],
  );
}

/** Rua, CEP, cidade e estado parecidos com o nome não são o lugar. */
const FORA = new Set(["route", "street_address", "postal_code", "administrative_area_level_1", "administrative_area_level_2", "country"]);

async function googleGeocoding(query: string, key: string): Promise<PlaceHit[]> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.search = new URLSearchParams({ address: query, components: "country:BR", region: "br", language: "pt-BR", key }).toString();
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const body = (await res.json()) as { status: string; results?: { types?: string[]; formatted_address?: string; geometry?: { location?: { lat: number; lng: number } }; address_components?: Component[] }[] };
  if (body.status !== "OK" && body.status !== "ZERO_RESULTS") throw new Error(`Google: ${body.status}`);
  return (body.results ?? []).flatMap((r) => {
    const loc = r.geometry?.location;
    if (!loc || r.types?.some((t) => FORA.has(t))) return [];
    const [nome = "", ...resto] = (r.formatted_address ?? "").split(", ");
    return [{ nome, endereco: resto.join(", "), lat: loc.lat, lng: loc.lng, ...cidadeUf(r.address_components) }];
  });
}

async function openStreetMap(query: string): Promise<PlaceHit[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({ q: query, format: "json", limit: "8", countrycodes: "br", addressdetails: "1", "accept-language": "pt-BR" }).toString();
  const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": "crm-rotas/1.0" }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`OpenStreetMap HTTP ${res.status}`);
  const rows = (await res.json()) as { lat: string; lon: string; class?: string; name?: string; display_name?: string; address?: Record<string, string> }[];
  return rows.filter((r) => r.class !== "highway" && r.class !== "boundary").map((r) => {
    const a = r.address ?? {};
    const [nome = "", ...resto] = (r.display_name ?? "").split(", ");
    return {
      nome: r.name || nome,
      endereco: resto.filter((x) => !x.startsWith("Região ") && x !== "Brasil").join(", "),
      lat: Number(r.lat), lng: Number(r.lon),
      cidade: a.city ?? a.town ?? a.municipality ?? a.village,
      uf: a["ISO3166-2-lvl4"]?.replace("BR-", ""),
    };
  });
}

export async function searchPlaces(nome: string, onde: { cidade?: string; uf?: string }): Promise<PlaceHit[]> {
  const key = apiKey();
  const query = [nome, onde.cidade, onde.uf].filter(Boolean).join(", ");
  const found = await Promise.allSettled([key ? googlePlaces(query, key) : [], openStreetMap(query), key ? googleGeocoding(`${query}, Brasil`, key) : []]);
  const failed = found.filter((r) => r.status === "rejected");
  const hits = juntarLocais(nome, found.flatMap((r) => (r.status === "fulfilled" ? r.value : [])), onde);
  // Sem resultado e com fonte fora do ar, "não achei" seria mentira.
  if (!hits.length && failed.length) {
    console.warn("[local pelo nome] busca falhou", failed.map((r) => String(r.reason)));
    throw new Error("A busca no mapa falhou agora. Tente de novo em instantes.");
  }
  return hits;
}
