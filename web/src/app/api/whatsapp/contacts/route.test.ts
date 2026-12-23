import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), save: vi.fn(), resume: vi.fn(), owner: vi.fn(), list: vi.fn() }));
vi.mock("@/server/auth/http", async () => {
  const { authErrorResponse } = await import("@/server/auth/session");
  return { withSession: mocks.session, jsonAuthError: authErrorResponse };
});
vi.mock("@/server/auth/team", () => ({ activeMember: vi.fn(async () => ({ short: "Nilton" })) }));
vi.mock("@/server/integrations/stevo-proof/contacts", () => ({ listLiveContacts: mocks.list, saveLiveContact: mocks.save, resumeAgent: mocks.resume }));
vi.mock("@/server/integrations/stevo-proof/live-store", () => ({ setLiveOwner: mocks.owner }));

import { GET, POST } from "./route";

const post = (body: unknown) => POST(new Request("http://localhost/api/whatsapp/contacts", { method: "POST", body: JSON.stringify(body) }));

describe("anotações das conversas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ userId: "g1", role: "gestor" });
    mocks.save.mockImplementation(async (peer: string, patch: object) => ({ peer, ...patch }));
    mocks.resume.mockResolvedValue({});
    mocks.list.mockResolvedValue([]);
  });

  it("vendedor não lê nem grava; administrador com função de vendedor, sim", async () => {
    mocks.session.mockResolvedValue({ userId: "v1", role: "vendedor" });
    expect((await GET(new Request("http://localhost/x"))).status).toBe(403);
    expect((await post({ peer: "5517999990001", notes: "x" })).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.session.mockResolvedValue({ userId: "a1", role: "vendedor", isAdmin: true });
    expect((await GET(new Request("http://localhost/x"))).status).toBe(200);
  });

  it("grava só o campo enviado, com autor na observação", async () => {
    await post({ peer: "(17) 99999-0001".replace(/^/, "+55 "), tags: ["Urgente", "urgente"] });
    expect(mocks.save).toHaveBeenLastCalledWith("5517999990001", { tags: ["Urgente"] });
    await post({ peer: "5517999990001", notes: " ligar amanhã " });
    expect(mocks.save).toHaveBeenLastCalledWith("5517999990001", expect.objectContaining({ notes: "ligar amanhã", notes_by: "Nilton" }));
  });

  it("devolver para a IA também solta o responsável", async () => {
    await post({ peer: "5517999990001", resumeAgent: true });
    expect(mocks.owner).toHaveBeenCalledWith("5517999990001", null);
    expect(mocks.resume).toHaveBeenCalledWith("5517999990001");
  });

  it("recusa número inválido e pedido vazio e mostra a falha do banco", async () => {
    expect((await post({ peer: "abc", notes: "x" })).status).toBe(400);
    expect((await post({ peer: "5517999990001" })).status).toBe(400);
    mocks.save.mockRejectedValue(new Error("banco fora"));
    const res = await post({ peer: "5517999990001", tags: [] });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "banco fora" });
  });
});
