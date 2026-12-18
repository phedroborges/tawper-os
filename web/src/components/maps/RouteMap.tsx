"use client";

import { AdvancedMarker, APIProvider, InfoWindow, Map, useMap, useMapsLibrary, type MapCameraChangedEvent } from "@vis.gl/react-google-maps";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatDuration, formatKm, googleMapsNavigateUrl, isValidLatLng, metersToKmRounded, type LatLng } from "@/lib/geo";
import type { GeoPrecisao, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { MAPS_API_KEY, MAPS_MAP_ID } from "./maps-config";

export type RouteMapStop = {
  id: string;
  nome: string;
  cidade?: string;
  uf?: string;
  latitude?: number;
  longitude?: number;
  ownerId?: string;
  geoPrecisao?: GeoPrecisao;
  /** Linha extra no balão (rota, classe, etapa). */
  sub?: string;
};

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

type Props = {
  stops: RouteMapStop[];
  /** Destaca a sequência da rota (ids na ordem). Sem isso, só mostra os pinos. */
  orderedIds?: string[] | null;
  pickedIds?: string[];
  onToggleStop?: (id: string) => void;
  className?: string;
  height?: number;
  onRouteComputed?: (summary: DrivingRouteSummary | null) => void;
  optimizeWaypoints?: boolean;
  /** Com a equipe, o pino mostra a foto (ou as iniciais) do vendedor responsável. */
  users?: Pick<User, "id" | "short" | "initials" | "color" | "avatarUrl">[];
};

type Point = { id: string; pos: LatLng; stop: RouteMapStop; approx: boolean };

/** Clientes no mesmo ponto (centro da cidade) ganham um leve espalhamento em espiral, só na tela, para cada um ser clicável. */
export function spreadPoints(stops: RouteMapStop[]): Point[] {
  const groups = new globalThis.Map<string, RouteMapStop[]>();
  for (const s of stops) {
    const pos = { lat: s.latitude ?? NaN, lng: s.longitude ?? NaN };
    if (!isValidLatLng(pos)) continue;
    const key = `${pos.lat.toFixed(4)},${pos.lng.toFixed(4)}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const out: Point[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.id.localeCompare(b.id));
    list.forEach((s, i) => {
      const base = { lat: s.latitude!, lng: s.longitude! };
      const r = i === 0 ? 0 : 0.0035 * Math.sqrt(i);
      const a = i * 2.399963;
      out.push({ id: s.id, stop: s, approx: s.geoPrecisao === "cidade", pos: { lat: base.lat + r * Math.sin(a), lng: base.lng + r * Math.cos(a) } });
    });
  }
  return out;
}

type Cluster = { key: string; pos: LatLng; points: Point[] };

/** Agrupa pinos próximos quando o mapa está afastado (grade proporcional ao zoom). */
export function clusterPoints(points: Point[], zoom: number, keepApart: Set<string>): { singles: Point[]; clusters: Cluster[] } {
  if (zoom >= 10 || points.length <= 40) return { singles: points, clusters: [] };
  const cell = (360 / 2 ** zoom) * (60 / 256);
  const cells = new globalThis.Map<string, Point[]>();
  const singles: Point[] = [];
  for (const p of points) {
    if (keepApart.has(p.id)) {
      singles.push(p);
      continue;
    }
    const key = `${Math.floor(p.pos.lat / cell)}:${Math.floor(p.pos.lng / cell)}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  const clusters: Cluster[] = [];
  for (const [key, list] of cells) {
    if (list.length === 1) {
      singles.push(list[0]!);
      continue;
    }
    const lat = list.reduce((s, p) => s + p.pos.lat, 0) / list.length;
    const lng = list.reduce((s, p) => s + p.pos.lng, 0) / list.length;
    clusters.push({ key, pos: { lat, lng }, points: list });
  }
  return { singles, clusters };
}

function DirectionsLayer({
  points,
  orderedIds,
  optimizeWaypoints,
  onRouteComputed,
}: {
  points: Point[];
  orderedIds: string[];
  optimizeWaypoints: boolean;
  onRouteComputed?: (summary: DrivingRouteSummary | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const onComputedRef = useRef(onRouteComputed);
  useEffect(() => {
    onComputedRef.current = onRouteComputed;
  }, [onRouteComputed]);

  const sequence = useMemo(() => orderedIds.map((id) => points.find((p) => p.id === id)).filter((p): p is Point => !!p), [orderedIds, points]);
  const sequenceKey = sequence.map((s) => `${s.id}:${s.pos.lat},${s.pos.lng}`).join("|");

  useEffect(() => {
    if (!routesLib || !map) return;
    if (sequence.length < 2) {
      onComputedRef.current?.(null);
      return;
    }
    const renderer = new routesLib.DirectionsRenderer({
      map,
      suppressMarkers: true,
      preserveViewport: true,
      polylineOptions: { strokeColor: "#123a7b", strokeOpacity: 0.9, strokeWeight: 5 },
    });
    let fallback: google.maps.Polyline | null = null;
    let cancelled = false;
    const waypoints = sequence.slice(1, -1).map((s) => ({ location: s.pos, stopover: true }));
    void new routesLib.DirectionsService()
      .route({
        origin: sequence[0]!.pos,
        destination: sequence[sequence.length - 1]!.pos,
        waypoints,
        travelMode: google.maps.TravelMode.DRIVING,
        optimizeWaypoints: optimizeWaypoints && waypoints.length > 0,
        provideRouteAlternatives: false,
      })
      .then((result) => {
        if (cancelled) return;
        renderer.setDirections(result);
        const route = result.routes[0];
        const distanceMeters = route?.legs.reduce((sum, leg) => sum + (leg.distance?.value ?? 0), 0) ?? 0;
        const durationSeconds = route?.legs.reduce((sum, leg) => sum + (leg.duration?.value ?? 0), 0) ?? 0;
        if (!route || distanceMeters <= 0) {
          onComputedRef.current?.(null);
          return;
        }
        const waypointOrder = route.waypoint_order ?? [];
        let ordered = sequence.map((s) => s.id);
        if (optimizeWaypoints && waypoints.length > 0 && waypointOrder.length > 0) {
          ordered = [sequence[0]!.id, ...waypointOrder.map((i) => sequence[i + 1]!.id), sequence[sequence.length - 1]!.id];
        }
        onComputedRef.current?.({
          distanceMeters,
          durationSeconds,
          distanceKm: metersToKmRounded(distanceMeters),
          distanceText: formatKm(distanceMeters),
          durationText: formatDuration(durationSeconds),
          orderedIds: ordered,
          legSeconds: route.legs.map((leg) => leg.duration?.value ?? 0),
        });
      })
      .catch(() => {
        if (cancelled) return;
        // Sem trajeto do Google: linha tracejada entre as paradas.
        fallback = new google.maps.Polyline({
          map,
          path: sequence.map((s) => s.pos),
          strokeOpacity: 0,
          icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, strokeColor: "#123a7b", scale: 3 }, offset: "0", repeat: "14px" }],
        });
        onComputedRef.current?.(null);
      });
    return () => {
      cancelled = true;
      renderer.setMap(null);
      fallback?.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sequenceKey resume a sequência
  }, [routesLib, map, sequenceKey, optimizeWaypoints]);

  return null;
}

/** Enquadra os pinos quando muda o conjunto (não a cada clique). */
function FitBounds({ points, fitKey }: { points: LatLng[]; fitKey: string }) {
  const map = useMap();
  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setCenter(points[0]!);
      map.setZoom(12);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 48);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o conjunto de pinos muda
  }, [map, fitKey]);
  return null;
}

function OwnerPin({ user, order, picked, approx }: { user?: Props["users"] extends (infer U)[] | undefined ? U : never; order?: number; picked: boolean; approx: boolean }) {
  const color = user?.color ?? "#123a7b";
  return (
    <div className="relative" style={{ opacity: approx && !picked && !order ? 0.85 : 1 }}>
      <div
        className={cn("grid size-8 place-items-center overflow-hidden rounded-full bg-white text-[11px] font-bold shadow-md", picked && "ring-4 ring-[#7c3aed]/40")}
        style={{ border: `3px ${approx ? "dashed" : "solid"} ${color}`, color }}
      >
        {user?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto do perfil, dentro do pino do mapa
          <img src={user.avatarUrl} alt="" className="size-full object-cover" />
        ) : (
          (user?.initials ?? "•")
        )}
      </div>
      {order ? (
        <span className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-[#0b244a] text-[10px] font-bold text-white shadow">{order}</span>
      ) : null}
      <span className="absolute left-1/2 top-full -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent" style={{ borderTopColor: color }} />
    </div>
  );
}

function ClusterPin({ cluster, colors }: { cluster: Cluster; colors: string[] }) {
  const map = useMap();
  const size = cluster.points.length >= 50 ? 46 : cluster.points.length >= 15 ? 40 : 34;
  // Anel com as cores dos vendedores do grupo.
  const ring = colors.length > 1 ? `conic-gradient(${colors.map((c, i) => `${c} ${(i / colors.length) * 360}deg ${((i + 1) / colors.length) * 360}deg`).join(",")})` : colors[0] ?? "#123a7b";
  return (
    <AdvancedMarker
      position={cluster.pos}
      zIndex={10}
      onClick={() => {
        if (!map) return;
        map.panTo(cluster.pos);
        map.setZoom((map.getZoom() ?? 6) + 2);
      }}
      title={`${cluster.points.length} clientes`}
    >
      <div className="grid place-items-center rounded-full p-[3px] shadow-md" style={{ width: size, height: size, background: ring }}>
        <div className="grid size-full place-items-center rounded-full bg-white text-[12px] font-bold text-[#0b244a]">{cluster.points.length}</div>
      </div>
    </AdvancedMarker>
  );
}

function InnerMap({ stops, orderedIds, pickedIds, onToggleStop, height, onRouteComputed, optimizeWaypoints, users }: Omit<Props, "className">) {
  const points = useMemo(() => spreadPoints(stops), [stops]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(5);
  const pickedSet = useMemo(() => new Set(pickedIds ?? []), [pickedIds]);
  const orderIndex = useMemo(() => {
    const index = new globalThis.Map<string, number>();
    orderedIds?.forEach((id, i) => index.set(id, i + 1));
    return index;
  }, [orderedIds]);
  const userById = useMemo(() => new globalThis.Map((users ?? []).map((u) => [u.id, u])), [users]);
  const keepApart = useMemo(() => new Set([...pickedSet, ...orderIndex.keys()]), [pickedSet, orderIndex]);
  const { singles, clusters } = useMemo(() => clusterPoints(points, zoom, keepApart), [points, zoom, keepApart]);
  const selected = selectedId ? points.find((p) => p.id === selectedId) : undefined;
  const fitKey = points.map((p) => p.id).join("|");

  return (
    <Map
      defaultCenter={{ lat: -15.8, lng: -49.5 }}
      defaultZoom={5}
      mapId={MAPS_MAP_ID}
      gestureHandling="greedy"
      style={{ width: "100%", height: "100%", minHeight: height }}
      className="h-full w-full"
      onClick={() => setSelectedId(null)}
      onZoomChanged={(e: MapCameraChangedEvent) => setZoom(Math.round(e.detail.zoom))}
    >
      {points.length > 0 && <FitBounds points={points.map((p) => p.pos)} fitKey={fitKey} />}
      {orderedIds && orderedIds.length >= 2 && (
        <DirectionsLayer points={points} orderedIds={orderedIds} optimizeWaypoints={!!optimizeWaypoints} onRouteComputed={onRouteComputed} />
      )}
      {clusters.map((c) => (
        <ClusterPin key={c.key} cluster={c} colors={[...new Set(c.points.map((p) => userById.get(p.stop.ownerId ?? "")?.color ?? "#123a7b"))].slice(0, 6)} />
      ))}
      {singles.map((p) => (
        <AdvancedMarker
          key={p.id}
          position={p.pos}
          title={p.stop.nome}
          zIndex={orderIndex.has(p.id) || pickedSet.has(p.id) ? 20 : 5}
          onClick={() => setSelectedId(selectedId === p.id ? null : p.id)}
        >
          <OwnerPin user={userById.get(p.stop.ownerId ?? "")} order={orderIndex.get(p.id)} picked={pickedSet.has(p.id)} approx={p.approx} />
        </AdvancedMarker>
      ))}
      {selected && (
        <InfoWindow position={selected.pos} pixelOffset={[0, -40]} onCloseClick={() => setSelectedId(null)} headerDisabled>
          <div style={{ minWidth: 180, maxWidth: 250, padding: "2px 0" }}>
            {orderIndex.get(selected.id) ? <div style={{ fontSize: 11, color: "#6b7c93", marginBottom: 2 }}>Parada {orderIndex.get(selected.id)}</div> : null}
            <Link href={`/empresas/${selected.id}`} style={{ fontSize: 13.5, fontWeight: 700, color: "#0b244a", lineHeight: 1.3, textDecoration: "none" }}>
              {selected.stop.nome}
            </Link>
            <div style={{ fontSize: 12, color: "#5a6a7e", marginTop: 2 }}>
              {[selected.stop.cidade, selected.stop.uf].filter(Boolean).join("/")}
              {userById.get(selected.stop.ownerId ?? "") ? ` · ${userById.get(selected.stop.ownerId ?? "")!.short}` : ""}
            </div>
            {selected.stop.sub ? <div style={{ fontSize: 11.5, color: "#5a6a7e", marginTop: 2 }}>{selected.stop.sub}</div> : null}
            {selected.approx ? <div style={{ fontSize: 11, color: "#b45309", marginTop: 4 }}>Local aproximado (centro da cidade): ajuste no cadastro.</div> : null}
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
              {onToggleStop && (
                <button
                  type="button"
                  onClick={() => onToggleStop(selected.id)}
                  style={{
                    border: "1px solid #cbd5e1",
                    borderRadius: 5,
                    padding: "5px 8px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: pickedSet.has(selected.id) ? "#fef2f2" : "#0b244a",
                    color: pickedSet.has(selected.id) ? "#b91c1c" : "#ffffff",
                  }}
                >
                  {pickedSet.has(selected.id) ? "Tirar da rota" : "+ Incluir na rota"}
                </button>
              )}
              <a href={googleMapsNavigateUrl(selected.pos)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 600, color: "#123a7b", textDecoration: "none" }}>
                Navegar no Google Maps →
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </Map>
  );
}

export function RouteMap({ stops, orderedIds, pickedIds, onToggleStop, className, height = 320, onRouteComputed, optimizeWaypoints = true, users }: Props) {
  const [authError, setAuthError] = useState<string | null>(null);

  if (!MAPS_API_KEY) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 rounded-[8px] border border-dashed border-line bg-soft/60 px-4 text-center", className)} style={{ height }}>
        <div className="text-[13px] font-medium text-ink">Google Maps não configurado</div>
        <div className="max-w-sm text-[12px] text-muted">
          Defina <code className="text-[11px]">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> no ambiente de <strong>build</strong> (EasyPanel / Docker ARG) e faça rebuild.
        </div>
      </div>
    );
  }

  return (
    <div className={cn("relative overflow-hidden rounded-[8px] border border-line bg-soft/30", className)} style={{ height }}>
      {authError ? (
        <div className="grid h-full place-items-center bg-soft/50 px-4 text-center text-[12.5px] text-muted">{authError}</div>
      ) : (
        <APIProvider
          apiKey={MAPS_API_KEY}
          libraries={["routes"]}
          /* No celular o Safari/Chrome mandam só a origem; alinhar com restrição de site no Cloud. */
          authReferrerPolicy="origin"
          onError={() =>
            setAuthError("Falha ao carregar o Google Maps. No Cloud Console, libere o domínio em Restrições de site, ative Maps JavaScript + Directions e confira o faturamento.")
          }
        >
          <InnerMap
            stops={stops}
            orderedIds={orderedIds}
            pickedIds={pickedIds}
            onToggleStop={onToggleStop}
            height={height}
            onRouteComputed={onRouteComputed}
            optimizeWaypoints={optimizeWaypoints}
            users={users}
          />
        </APIProvider>
      )}
      {stops.length === 0 && !authError && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-[1] -translate-x-1/2 rounded-[6px] bg-white/95 px-3 py-1.5 text-[12px] text-muted shadow-sm">
          Nenhum cliente com localização neste filtro
        </div>
      )}
    </div>
  );
}
