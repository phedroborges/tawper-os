"use client";

import { AdvancedMarker, APIProvider, Map, type MapMouseEvent } from "@vis.gl/react-google-maps";
import { useState } from "react";
import type { LatLng } from "@/lib/geo";
import { MAPS_API_KEY, MAPS_MAP_ID } from "./maps-config";

/**
 * Ajuste fino da localização: arraste o pino (ou toque no mapa) até o ponto exato do cliente.
 * Usado no cadastro quando o CEP ou o nome deixaram o cliente no centro da cidade.
 */
export function PinPicker({ value, onChange, hint, height = 280 }: { value: LatLng | null; onChange: (pos: LatLng) => void; hint?: string; height?: number }) {
  const [start] = useState(() => value ?? { lat: -15.8, lng: -47.9 });
  if (!MAPS_API_KEY) {
    return <div className="rounded-[8px] border border-dashed border-line p-3 text-[12px] text-muted">Google Maps não configurado neste ambiente.</div>;
  }
  const pick = (e: MapMouseEvent | google.maps.MapMouseEvent) => {
    const ll = "detail" in e ? e.detail.latLng : e.latLng?.toJSON();
    if (ll) onChange({ lat: ll.lat, lng: ll.lng });
  };
  return (
    <div className="overflow-hidden rounded-[8px] border border-line">
      <div className="bg-soft px-3 py-1.5 text-[12px] text-muted">
        Arraste o pino ou toque no mapa onde fica o cliente{hint ? ` (${hint})` : ""}. Use o satélite para achar a sede ou a usina.
      </div>
      <div style={{ height }}>
        <APIProvider apiKey={MAPS_API_KEY} authReferrerPolicy="origin">
          <Map
            defaultCenter={start}
            defaultZoom={value ? 15 : 4}
            mapId={MAPS_MAP_ID}
            mapTypeId="hybrid"
            gestureHandling="greedy"
            style={{ width: "100%", height: "100%" }}
            onClick={pick}
          >
            {value && <AdvancedMarker position={value} draggable onDragEnd={pick} title="Local do cliente" />}
          </Map>
        </APIProvider>
      </div>
    </div>
  );
}
