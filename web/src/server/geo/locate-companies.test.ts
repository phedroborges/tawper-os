import { afterEach, expect, it, vi } from "vitest";
import { locateCompany, summarizeLocations } from "./locate-companies";

const query = vi.hoisted(() => ({
  update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ TAWPER_ORG_ID: "org", getSupabaseAdmin: () => ({ from: () => query }) }));
vi.mock("@/server/persist", () => ({ regionIdForUf: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("separa abrangência, pendências, precisão e pontos a revisar", () => {
  const r = { status:"active", latitude:null, longitude:null, geo_precision:null, geo_checked_at:null, city:null, state:"SP" };
  const located = { ...r, latitude:-22, longitude:-47 };
  expect(summarizeLocations([r, {...r,status:"archived"}, {...r,status:"lost"}, {...r,status:"standby",geo_checked_at:"ontem"},
    {...r,latitude:-23}, located, {...located,geo_precision:"address"}, {...located,geo_precision:"manual"},
    {...located,geo_precision:"place"}, {...located,geo_precision:"city"}])).toEqual({
      total:10, ativas:7, espera:1, perdidas:1, arquivadas:1, exata:2, nome:1, cidade:1,
      sem:3, pendentes:1, semResultado:1, revisar:1, semCidade:3, semPrecisao:1,
    });
});

const row = { id:"1", updated_at:"2026-12-19T12:00Z", trade_name:"Teste Agro", legal_name:null, city:"Maringa - PR", state:"PR" };
function response(type: string, uf: string) {
  return Response.json({ status:"OK", results:[{types:[type], geometry:{location:{lat:-23.42,lng:-51.93}},
    address_components:[{types:["locality"],long_name:"Maringá"},{types:["administrative_area_level_1"],short_name:uf}]}] });
}
it("descarta homônimo de outra UF, preserva grafia e ignora atualização concorrente", async () => {
  vi.stubEnv("GOOGLE_GEOCODING_API_KEY","mock");
  const fetchMock = vi.fn().mockResolvedValueOnce(response("locality","PR"))
    .mockResolvedValueOnce(response("establishment","SP")).mockResolvedValueOnce(response("establishment","PR"));
  vi.stubGlobal("fetch",fetchMock);
  query.maybeSingle.mockResolvedValueOnce({data:{id:"1"}}).mockResolvedValueOnce({data:null});
  expect(await locateCompany(row,true)).toBe("city");
  expect(query.update.mock.calls[0][0]).not.toHaveProperty("city");
  expect(query.eq).toHaveBeenCalledWith("updated_at",row.updated_at);
  expect(query.in).toHaveBeenCalledWith("status",["active","standby"]);
  for (const column of ["latitude","longitude","geo_checked_at"]) expect(query.is).toHaveBeenCalledWith(column,null);
  expect(await locateCompany(row,true)).toBe("skipped");
});

it("limite do provedor deixa a linha pendente para retomada", async () => {
  vi.stubEnv("GOOGLE_GEOCODING_API_KEY","mock");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({status:"OVER_QUERY_LIMIT"})));
  await expect(locateCompany({...row,city:"Outra"},true)).rejects.toThrow(/OVER_QUERY_LIMIT/);
  expect(query.update).not.toHaveBeenCalled();
});
