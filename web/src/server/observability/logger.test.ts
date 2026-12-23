import { describe, expect, it, vi } from "vitest";
import { captureServerError, formatLogEntry, getRequestId } from "./logger";

describe("server/observability/logger", () => {
  it("preserva x-request-id válido e gera UUID quando ausente ou inválido", () => {
    const reqValid = new Request("http://localhost/api/health", {
      headers: { "x-request-id": "req-abc-12345" },
    });
    expect(getRequestId(reqValid)).toBe("req-abc-12345");

    const reqInvalid = new Request("http://localhost/api/health", {
      headers: { "x-request-id": "inválido com espaço!" },
    });
    expect(getRequestId(reqInvalid)).toMatch(/^[0-9a-f-]{36}$/i);
    expect(getRequestId()).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("redige chaves sensíveis recursivamente no JSON estruturado", () => {
    const raw = formatLogEntry("info", "auth.login", {
      userId: "u-1",
      password: "super-secret-password",
      nested: {
        authorization: "Bearer xyz",
        service_role_key: "sk-123",
        ok: true,
      },
    });
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed.level).toBe("info");
    expect(parsed.event).toBe("auth.login");
    expect(parsed.userId).toBe("u-1");
    expect(parsed.password).toBe("[REDACTED]");
    expect(parsed.nested).toEqual({
      authorization: "[REDACTED]",
      service_role_key: "[REDACTED]",
      ok: true,
    });
  });

  it("captureServerError emite JSON estruturado com requestId e retorna o correlation ID", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const id = captureServerError("crm.snapshot.failed", new Error("timeout"), {
        requestId: "corr-9999",
        meta: { route: "/api/crm/snapshot", token: "secret-should-redact" },
      });
      expect(id).toBe("corr-9999");
      expect(spy).toHaveBeenCalledOnce();
      const entry = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
      expect(entry.requestId).toBe("corr-9999");
      expect(entry.token).toBe("[REDACTED]");
      expect(entry.error).toEqual({ name: "Error", message: "timeout" });
    } finally {
      spy.mockRestore();
    }
  });
});
