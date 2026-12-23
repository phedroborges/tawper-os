"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { reverseGeocode } from "@/server/geo/geocode";
import { getCurrentPosition } from "./browser-geo";
import { formatCEP } from "./cep";
import type { PlaceHit } from "./place-search";
import { regionForUf } from "./regions";
import type { Company } from "./types";
import { useUI } from "./ui-store";

type LocationFields = Partial<Pick<Company, "cidade" | "uf" | "regiao" | "cep" | "latitude" | "longitude" | "geoPrecisao">>;

/** Preenche cidade, UF, região, CEP e coordenadas do formulário com a posição do GPS. */
export function useCurrentLocation<F extends LocationFields>({ setF, setCepStatus, setCepHint }: {
  setF: Dispatch<SetStateAction<F>>;
  setCepStatus: (status: "ok" | "error") => void;
  setCepHint: (hint: string) => void;
}) {
  const toast = useUI((s) => s.toast);
  const [gpsLoading, setGpsLoading] = useState(false);
  /** Ponto veio do GPS ou da busca pelo nome: o CEP deixa de ser obrigatório. */
  const [fromGps, setFromGps] = useState(false);

  const fillCurrentLocation = async () => {
    setGpsLoading(true);
    setCepHint("Obtendo GPS…");
    try {
      const pos = await getCurrentPosition();
      setCepHint("Identificando cidade…");
      const place = await reverseGeocode(pos.lat, pos.lng);
      if (!place.ok) {
        setCepStatus("error");
        setCepHint(place.reason);
        toast("Não foi possível ler a localização", { tone: "warn", sub: place.reason });
        return;
      }
      setFromGps(true);
      setF((x) => ({
        ...x,
        cidade: place.cidade,
        uf: place.uf,
        regiao: regionForUf(place.uf),
        cep: place.cep ? formatCEP(place.cep) : x.cep,
        latitude: place.lat,
        longitude: place.lng,
        geoPrecisao: "manual",
      }));
      setCepStatus("ok");
      setCepHint(`GPS · ${place.cidade}/${place.uf} · ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
      toast("Localização atual aplicada", {
        tone: "ok",
        sub: `${place.cidade}/${place.uf} — coordenadas salvas para as rotas`,
      });
    } catch (e) {
      setCepStatus("error");
      const msg = e instanceof Error ? e.message : "Falha ao obter GPS";
      setCepHint(msg);
      toast("Localização atual", { tone: "warn", sub: msg });
    } finally {
      setGpsLoading(false);
    }
  };

  /** Muda a cada lugar escolhido: usado como `key` do mapa, para ele abrir no ponto novo. */
  const [pickKey, setPickKey] = useState(0);

  /** Lugar escolhido na busca pelo nome. A cidade digitada fica; só preenche quando está vazia. */
  const applyPlace = (place: PlaceHit) => {
    setFromGps(true);
    setPickKey((k) => k + 1);
    setF((x) => ({
      ...x,
      ...(!x.cidade?.trim() && place.cidade ? { cidade: place.cidade, ...(place.uf ? { uf: place.uf, regiao: regionForUf(place.uf) } : {}) } : {}),
      latitude: place.lat,
      longitude: place.lng,
      geoPrecisao: "manual",
    }));
    setCepStatus("ok");
    setCepHint(`${place.nome} · confira o pino no mapa`);
  };

  return { gpsLoading, fromGps, setFromGps, fillCurrentLocation, applyPlace, pickKey };
}
