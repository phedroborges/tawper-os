import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/server/auth/session";

const mocks = vi.hoisted(() => ({
  withSession: vi.fn(),
  readCrmPulse: vi.fn(),
}));

vi.mock("@/server/auth/http", () => ({
  withSession: mocks.withSession,
  jsonAuthError: (e: unknown) => (e instanceof AuthError ? Response.json({ error: e.message }, { status: e.status }) : null),
}));
vi.mock("@/server/crm", () => ({
  readCrmPulse: mocks.readCrmPulse,
}));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("GET /api/crm/pulse", () => {
  it("retorna 401 quando não há sessão", async () => {
    mocks.withSession.mockRejectedValue(new AuthError());
    const res = await GET(new Request("http://localhost/api/crm/pulse"));
    expect(res.status).toBe(401);
  });

  it("retorna revisão e contagem de não lidas com Cache-Control private, no-store", async () => {
    mocks.withSession.mockResolvedValue({ userId: "11111111-1111-4111-8111-111111111111", role: "vendedor", isAdmin: false, exp: Date.now() + 60_000 });
    mocks.readCrmPulse.mockResolvedValue({ ok: true, rev: "3:901:2:n-9", unreadNotifications: 2 });

    const res = await GET(new Request("http://localhost/api/crm/pulse"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, rev: "3:901:2:n-9", unreadNotifications: 2 });
    expect(mocks.readCrmPulse).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
  });
});
