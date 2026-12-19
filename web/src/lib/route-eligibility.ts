import { isCountryCentroid, isValidLatLng } from "./geo";

export const MAX_STOPS = 25;
type StopSource = { status?: string; latitude?: number | null; longitude?: number | null; geoPrecisao?: string | null };

export function stopEligibility(c?: StopSource) {
  if (!c || !["ativa", "espera", "active", "standby"].includes(c.status ?? "")) return { valid: false, reason: "Conta fora da carteira operacional" };
  if (c.latitude == null || c.longitude == null) return { valid: false, reason: "Sem localização completa" };
  const pos = { lat: c.latitude, lng: c.longitude };
  if (!isValidLatLng(pos) || isCountryCentroid(pos.lat, pos.lng)) return { valid: false, reason: "Coordenadas inválidas" };
  const approximate = c.geoPrecisao === "cidade" || c.geoPrecisao === "city";
  return { valid: true, pos, approximate, reason: approximate ? "Centro da cidade · local aproximado" : "" };
}
