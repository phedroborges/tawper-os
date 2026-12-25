import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const API_ROOT = join(process.cwd(), "src", "app", "api");

function collectRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectRouteFiles(full));
    } else if (entry.isFile() && entry.name === "route.ts") {
      out.push(full);
    }
  }
  return out.sort();
}

/**
 * Lista fechada e auditada de rotas que intencionalmente NÃO exigem `withSession`/`requireManager`.
 * Qualquer nova rota criada fora desta lista precisa declarar sessão ativa ou ser revisada aqui.
 */
const EXPLICIT_NON_SESSION_ROUTES: Record<string, { reason: string; requiredPattern?: RegExp }> = {
  "health/route.ts": {
    reason: "Health check público para Docker/EasyPanel.",
  },
  "auth/login/route.ts": {
    reason: "Ponto de entrada de autenticação com e-mail e senha (protegido por rate limit).",
    requiredPattern: /checkRateLimit/,
  },
  "auth/google/route.ts": {
    reason: "Ponto de entrada e callback OAuth Google (protegido por rate limit).",
    requiredPattern: /checkRateLimit/,
  },
  "auth/logout/route.ts": {
    reason: "Limpa o cookie de sessão; idempotente mesmo sem sessão ativa.",
  },
  "auth/me/route.ts": {
    reason: "Retorna estado da sessão atual ou não autenticado.",
  },
  "auth/switch/route.ts": {
    reason: "Impersonação desativada — rejeita sempre com AuthError.",
    requiredPattern: /Troca de perfil desligada/,
  },
  "whatsapp/webhook/route.ts": {
    reason: "Webhook da Stevo — exige token compartilhado validado em tempo constante.",
    requiredPattern: /webhookToken|secureEqual/,
  },
  "whatsapp/agent/webhook/route.ts": {
    reason: "Webhook do agente interno WhatsApp — exige token compartilhado validado em tempo constante.",
    requiredPattern: /whatsappAgentWebhookToken/,
  },
  "internal/ai/whatsapp-worker/route.ts": {
    reason: "Worker interno acionado por cron — exige header Authorization com token.",
    requiredPattern: /authorization/i,
  },
  "internal/lembretes/route.ts": {
    reason: "Cron interno de lembretes — exige header Authorization com token.",
    requiredPattern: /authorization/i,
  },
};

describe("Sentinela de autenticação das rotas /api/*", () => {
  const routes = collectRouteFiles(API_ROOT);

  it("encontra todas as rotas de API e garante proteção explícita em 100% delas", () => {
    expect(routes.length).toBeGreaterThanOrEqual(35);

    const violations: string[] = [];

    for (const file of routes) {
      const rel = relative(API_ROOT, file).replace(/\\/g, "/");
      const content = readFileSync(file, "utf8");
      const allowlisted = EXPLICIT_NON_SESSION_ROUTES[rel];

      if (allowlisted) {
        if (allowlisted.requiredPattern && !allowlisted.requiredPattern.test(content)) {
          violations.push(`${rel}: rota na lista de exceção perdeu a guarda esperada (${allowlisted.requiredPattern})`);
        }
        continue;
      }

      const usesLiveSession = /\b(withSession|requireManager|requireAdmin)\s*\(/.test(content);
      if (!usesLiveSession) {
        violations.push(
          `${rel}: sem guarda de sessão ativa (withSession/requireManager/requireAdmin) e ausente da lista auditada`,
        );
      }

      if (/\brequireSession\s*\(/.test(content)) {
        violations.push(
          `${rel}: usa requireSession() sem revalidar usuário ativo no banco; prefira withSession() ou requireManager()`,
        );
      }

      if (rel.startsWith("admin/")) {
        const enforcesPrivilegedRole = /\brequireManager\s*\(|\bisAdmin\b|\bsession\.role\s*!==\s*"admin"/.test(content);
        if (!enforcesPrivilegedRole) {
          violations.push(`${rel}: rota sob /api/admin/ sem verificação explícita de papel gestor/admin`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("não mantém entradas órfãs na lista de exceções", () => {
    const existing = new Set(routes.map((f) => relative(API_ROOT, f).replace(/\\/g, "/")));
    const orphans = Object.keys(EXPLICIT_NON_SESSION_ROUTES).filter((rel) => !existing.has(rel));
    expect(orphans).toEqual([]);
  });
});
