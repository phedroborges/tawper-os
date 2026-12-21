import { describe, expect, it } from "vitest";
import { roadRouteError, roadRouteSummary } from "./road-route";

const route = {
  path: [{ lat: -22, lng: -47 }, { lat: -22.1, lng: -47.1 }],
  distanceMeters: 24000,
  durationMillis: 1800000,
  legs: [{ durationMillis: 1800000 }],
};

describe("trajeto por estrada", () => {
  it("converte milissegundos e metros corretamente", () => {
    expect(roadRouteSummary(route, ["a", "b"], false)).toMatchObject({
      distanceKm: 24, durationSeconds: 1800, durationText: "30 min", legSeconds: [1800], orderedIds: ["a", "b"],
    });
  });
  it("mantém origem e destino e recusa ordem incompleta ou duplicada", () => {
    const ids = ["a", "b", "c", "d"];
    const parse = (indices: number[]) => roadRouteSummary({
      ...route,
      legs: [300000, 600000, 900000].map(durationMillis => ({ durationMillis })),
      optimizedIntermediateWaypointIndices: indices,
    }, ids, true);
    expect(parse([1, 0])).toMatchObject({ orderedIds: ["a", "c", "b", "d"], legSeconds: [300, 600, 900] });
    for (const invalid of [[0, 0], [1], [0, 2], [-1, 0]]) expect(parse(invalid)).toBeNull();
  });
  it("mantém a estimativa se faltarem trechos, geometria ou tempo", () => {
    expect(roadRouteSummary(route, ["a", "b", "c"], false)).toBeNull();
    for (const invalid of [{ path: [] }, { legs: [{}] }, { durationMillis: NaN }, { distanceMeters: -1 }]) {
      expect(roadRouteSummary({ ...route, ...invalid }, ["a", "b"], false)).toBeNull();
    }
  });
  it("distingue recusa de acesso de ausência de caminho sem expor a resposta original", () => {
    expect(roadRouteError({ code: "REQUEST_DENIED" })).toContain("autorização");
    expect(roadRouteError(new Error("403"))).toContain("autorização");
    expect(roadRouteError(new Error("ZERO_RESULTS"))).toContain("indisponível");
  });
});
