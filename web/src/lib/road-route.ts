import { formatDuration, formatKm, isValidLatLng, metersToKmRounded, type LatLng } from "./geo";

export type DrivingRouteSummary = {
  distanceMeters: number;
  durationSeconds: number;
  distanceKm: number;
  distanceText: string;
  durationText: string;
  /** Ordem otimizada dos ids (quando optimizeWaypoints=true). */
  orderedIds: string[];
  /** Tempo de estrada de cada trecho, na ordem final: legSeconds[i] = da parada i até a i+1. */
  legSeconds: number[];
};

type RouteResponse = {
  path?: readonly LatLng[] | null;
  distanceMeters?: number | null;
  durationMillis?: number | null;
  legs?: readonly { durationMillis?: number | null }[] | null;
  optimizedIntermediateWaypointIndices?: readonly number[] | null;
};

/** Só substituir a estimativa local quando todos os trechos forem utilizáveis. */
export function roadRouteSummary(
  route: RouteResponse | undefined,
  ids: string[],
  optimize: boolean,
): DrivingRouteSummary | null {
  if (!route || ids.length < 2) return null;
  const { path, distanceMeters, durationMillis, legs } = route;
  if (!path || path.length < 2 || !path.every(point => isValidLatLng(point))) return null;
  if (!distanceMeters || !Number.isFinite(distanceMeters) || distanceMeters < 0 ||
      !durationMillis || !Number.isFinite(durationMillis) || durationMillis < 0 ||
      legs?.length !== ids.length - 1) return null;
  const legSeconds: number[] = [];
  for (const leg of legs) {
    const ms = leg.durationMillis;
    if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
    legSeconds.push(ms / 1000);
  }
  let orderedIds = ids;
  if (optimize) {
    const indices = route.optimizedIntermediateWaypointIndices ?? [];
    if (indices.length !== ids.length - 2 || new Set(indices).size !== indices.length ||
        indices.some(i => !Number.isInteger(i) || i < 0 || i >= ids.length - 2)) return null;
    orderedIds = [ids[0]!, ...indices.map(i => ids[i + 1]!), ids[ids.length - 1]!];
  }
  const durationSeconds = durationMillis / 1000;
  return {
    distanceMeters, durationSeconds, orderedIds, legSeconds,
    distanceKm: metersToKmRounded(distanceMeters),
    distanceText: formatKm(distanceMeters),
    durationText: formatDuration(durationSeconds),
  };
}

export function roadRouteError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  return /denied|permission|403|not enabled/i.test(`${code} ${error}`)
    ? "O serviço de rotas recusou o acesso. Confira a autorização no Google Maps."
    : "Trajeto por estrada indisponível. Confira as distâncias antes de confirmar.";
}
