import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { withSession } from "@/server/auth/http";
import { saveConfig, RevisionConflict, loadConfig } from "@/server/config";
import { EMPTY_CONFIG } from "@/lib/config";

vi.mock("@/server/auth/http", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/auth/http")>(), withSession: vi.fn(),
}));
vi.mock("@/server/config", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/config")>(), loadConfig: vi.fn(), saveConfig: vi.fn(),
}));
vi.mock("@/server/crm", () => ({ invalidateCrmReadCache: vi.fn() }));
const payload = { key:"carteira", value:EMPTY_CONFIG.carteira, revision:"2026-12-18T12:34:56.123456Z" };
const send = (data: unknown) => POST(new Request("http://localhost/api/config",{method:"POST",body:JSON.stringify(data)}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(withSession).mockResolvedValue({userId:"teste",role:"admin",exp:1});
  vi.mocked(loadConfig).mockResolvedValue(EMPTY_CONFIG);
});
it("bloqueia alteração administrativa por cargo sem permissão", async () => {
  for (const role of ["gestor","representante","vendedor"] as const) {
    vi.mocked(withSession).mockResolvedValue({userId:"teste",role,exp:1});
    expect((await send(payload)).status).toBe(403);
  }
  expect(saveConfig).not.toHaveBeenCalled();
});
it("não grava limites inválidos nem solicitações sem versão", async () => {
  expect((await send({...payload,value:{...payload.value,classeA:1}})).status).toBe(400);
  expect((await send({...payload,revision:undefined})).status).toBe(409);
  expect(saveConfig).not.toHaveBeenCalled();
});
it("preserva a versão original na escrita e relê apenas após sucesso", async () => {
  vi.mocked(saveConfig).mockRejectedValueOnce(new RevisionConflict());
  expect((await send(payload)).status).toBe(409);
  expect(loadConfig).not.toHaveBeenCalled();
  expect((await send(payload)).status).toBe(200);
  expect(loadConfig).toHaveBeenCalledWith(true);
  expect(saveConfig).toHaveBeenCalledWith("carteira",payload.value,payload.revision);
});
