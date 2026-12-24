import { beforeEach, describe, expect, it } from "vitest";
import { buildSecurityHeaders, isCsrfOriginAllowed } from "@/lib/http-security";
import { safeNextPath, sanitizeDownloadFilename } from "@/lib/safe-redirect";
import { checkRateLimit, clientIp, rateLimitResponse, resetRateLimits } from "./rate-limit";

describe("safeNextPath — bloqueio de Open Redirect", () => {
  it("aceita caminhos internos relativos válidos", () => {
    expect(safeNextPath("/meu-dia")).toBe("/meu-dia");
    expect(safeNextPath("/empresas/123?aba=historico#topo")).toBe("/empresas/123?aba=historico#topo");
  });

  it("rejeita URLs externas, protocol-relative e barras invertidas", () => {
    expect(safeNextPath("https://evil.com/phish")).toBe("/meu-dia");
    expect(safeNextPath("//evil.com/phish")).toBe("/meu-dia");
    expect(safeNextPath("/\\evil.com")).toBe("/meu-dia");
    expect(safeNextPath("/ok\r\nSet-Cookie: x=1")).toBe("/meu-dia");
    expect(safeNextPath("")).toBe("/meu-dia");
    expect(safeNextPath(null)).toBe("/meu-dia");
  });
});

describe("sanitizeDownloadFilename — proteção de Content-Disposition", () => {
  it("remove aspas, quebras de linha e separadores de caminho", () => {
    expect(sanitizeDownloadFilename('orcamento "2026"\r\nX-Injected: 1.pdf')).toBe(
      "orcamento _2026___X-Injected: 1.pdf",
    );
    expect(sanitizeDownloadFilename("../segredo/file.pdf")).toBe(".._segredo_file.pdf");
    expect(sanitizeDownloadFilename("   ")).toBe("documento.pdf");
  });
});

describe("buildSecurityHeaders e guarda CSRF por Origin", () => {
  it("inclui HSTS apenas em produção e mantém cabeçalhos essenciais sempre ativos", () => {
    const devKeys = buildSecurityHeaders(false).map((h) => h.key);
    const prodKeys = buildSecurityHeaders(true).map((h) => h.key);

    expect(devKeys).toContain("X-Frame-Options");
    expect(devKeys).toContain("X-Content-Type-Options");
    expect(devKeys).toContain("Content-Security-Policy-Report-Only");
    expect(devKeys).not.toContain("Strict-Transport-Security");
    expect(prodKeys).toContain("Strict-Transport-Security");
  });

  it("bloqueia POST cross-site em /api/* e libera mesma origem, webhooks e GET", () => {
    expect(
      isCsrfOriginAllowed({
        method: "POST",
        pathname: "/api/crm/mutate",
        origin: "https://attacker.example",
        host: "app.tawper.com.br",
      }),
    ).toBe(false);

    expect(
      isCsrfOriginAllowed({
        method: "POST",
        pathname: "/api/crm/mutate",
        origin: "https://app.tawper.com.br",
        host: "0.0.0.0:4100",
        forwardedHost: "app.tawper.com.br",
      }),
    ).toBe(true);

    expect(
      isCsrfOriginAllowed({
        method: "POST",
        pathname: "/api/crm/mutate",
        origin: "https://app.tawper.com.br",
        host: "0.0.0.0:4100",
        publicUrl: "https://app.tawper.com.br",
      }),
    ).toBe(true);

    expect(
      isCsrfOriginAllowed({
        method: "POST",
        pathname: "/api/whatsapp/webhook",
        origin: "https://stevo.external.example",
        host: "app.tawper.com.br",
      }),
    ).toBe(true);

    expect(
      isCsrfOriginAllowed({
        method: "GET",
        pathname: "/api/crm/snapshot",
        origin: "https://attacker.example",
        host: "app.tawper.com.br",
      }),
    ).toBe(true);
  });
});

describe("rate-limit — controle de força bruta e abuso", () => {
  beforeEach(() => resetRateLimits());

  it("permite até o limite na janela, bloqueia o excesso e libera após expirar", () => {
    const t0 = 1_700_000_000_000;
    expect(checkRateLimit("login:test", { limit: 2, windowMs: 60_000, now: t0 }).allowed).toBe(true);
    expect(checkRateLimit("login:test", { limit: 2, windowMs: 60_000, now: t0 + 1_000 }).allowed).toBe(true);

    const blocked = checkRateLimit("login:test", { limit: 2, windowMs: 60_000, now: t0 + 2_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(58);

    const res = rateLimitResponse(blocked.retryAfterSec);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("58");

    expect(checkRateLimit("login:test", { limit: 2, windowMs: 60_000, now: t0 + 61_000 }).allowed).toBe(true);
  });

  it("prioriza cf-connecting-ip e primeiro IP de x-forwarded-for", () => {
    const reqCf = new Request("https://app.tawper.com.br/api/auth/login", {
      headers: { "cf-connecting-ip": "203.0.113.10", "x-forwarded-for": "198.51.100.2, 10.0.0.1" },
    });
    expect(clientIp(reqCf)).toBe("203.0.113.10");

    const reqFwd = new Request("https://app.tawper.com.br/api/auth/login", {
      headers: { "x-forwarded-for": "198.51.100.2, 10.0.0.1" },
    });
    expect(clientIp(reqFwd)).toBe("198.51.100.2");
  });
});
