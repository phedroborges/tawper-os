import { describe, expect, it, vi } from "vitest";
import { buildSeed } from "@/lib/seed";
import type { CrmBootstrap } from "@/server/crm";
import { scopeBootstrapForUser } from "@/server/crm-scope";
import { checkWritePolicy } from "@/server/company-access";
import { dbRlsEnabled, withActorTx } from "@/server/db/actor-tx";
import type { ProofEventView } from "@/server/integrations/stevo-proof/events";
import { filterLiveForSession } from "@/server/integrations/stevo-proof/live-scope";
import type { LiveConversation } from "@/server/integrations/stevo-proof/live-store";
import { AuthError, type Session } from "@/server/auth/session";

const ALICE_ID = "11111111-1111-4111-8111-111111111111";
const BOB_ID = "22222222-2222-4222-8222-222222222222";
const GESTOR_ID = "33333333-3333-4333-8333-333333333333";
const MURILO_ID = "44444444-4444-4444-8444-444444444444";

const aliceSession: Session = { userId: ALICE_ID, role: "vendedor", isAdmin: false, exp: Date.now() + 60_000 };
const gestorSession: Session = { userId: GESTOR_ID, role: "gestor", isAdmin: false, exp: Date.now() + 60_000 };
const muriloSession: Session = { userId: MURILO_ID, role: "vendedor", isAdmin: true, exp: Date.now() + 60_000 };

describe("IDOR / BOLA — escopo de WhatsApp ao vivo (live-scope)", () => {
  const conversations: LiveConversation[] = [
    { peer: "5517999990001", ownerId: ALICE_ID, ownerName: "Alice", unread: 1, lastMessageAt: "2026-12-22T10:00:00Z" },
    { peer: "5517999990002", ownerId: BOB_ID, ownerName: "Bob", unread: 2, lastMessageAt: "2026-12-22T10:05:00Z" },
    { peer: "5517999990003", ownerId: null, ownerName: "", unread: 1, lastMessageAt: "2026-12-22T10:10:00Z" },
  ];
  const makeEvent = (id: string, peer: string): ProofEventView => ({
    id,
    receivedAt: "2026-12-22T10:00:00Z",
    event: "MESSAGE",
    from: peer,
    preview: `msg ${peer}`,
    accepted: true,
    direction: "in",
    peer,
    name: "Cliente",
  });
  const events: ProofEventView[] = [
    makeEvent("e1", "5517999990001"),
    makeEvent("e2", "5517999990002"),
    makeEvent("e3", "5517999990003"),
  ];

  it("vendedor vê apenas suas conversas e a fila sem responsável, nunca conversas de outro vendedor", () => {
    const scoped = filterLiveForSession(events, conversations, aliceSession);
    expect(scoped.conversations.map((c) => c.peer)).toEqual(["5517999990001", "5517999990003"]);
    expect(scoped.events.map((e) => e.id)).toEqual(["e1", "e3"]);
  });

  it("gestor e vendedor com isAdmin=true (caso Murilo) veem todas as conversas", () => {
    expect(filterLiveForSession(events, conversations, gestorSession).conversations).toHaveLength(3);
    expect(filterLiveForSession(events, conversations, muriloSession).conversations).toHaveLength(3);
  });
});

describe("IDOR / BOLA — isolamento de carteira e sigilo de orçamento RCA (crm-scope)", () => {
  it("vendedor não recebe empresas de outra carteira nem linhas de auditoria de seller_budgets", () => {
    const seed = buildSeed();
    const sellers = seed.users.filter((u) => u.role === "vendedor");
    const sellerA = sellers[0]!;
    const companyA = seed.companies.find((c) => c.ownerId === sellerA.id)!;
    const companyOther = seed.companies.find((c) => c.ownerId !== sellerA.id)!;

    const bootstrap: CrmBootstrap = {
      health: { ok: true, organization: "Tawper", funnels: 2, stages: 16, companies: seed.companies.length },
      snapshot: {
        ...seed,
        audit: [
          { id: "a1", at: "2026-12-22T10:00:00Z", autorId: sellerA.id, entidadeId: companyA.id, companyId: companyA.id, entidade: "Empresas", campo: "Nome", de: "X", para: "Y", origem: "usuario" },
          { id: "a2", at: "2026-12-22T10:01:00Z", autorId: GESTOR_ID, entidadeId: "b1", companyId: companyA.id, entidade: "Orçamentos dos representantes", campo: "amount", de: "2500", para: "3000", origem: "usuario" },
          { id: "a3", at: "2026-12-22T10:02:00Z", autorId: GESTOR_ID, entidadeId: companyOther.id, companyId: companyOther.id, entidade: "Empresas", campo: "Nome", de: "A", para: "B", origem: "usuario" },
        ],
      },
      actorMap: {},
    };

    const scoped = scopeBootstrapForUser(bootstrap, { userId: sellerA.id, role: "vendedor", isAdmin: false });
    expect(scoped.snapshot?.companies.some((c) => c.id === companyA.id)).toBe(true);
    expect(scoped.snapshot?.companies.some((c) => c.id === companyOther.id)).toBe(false);
    expect(scoped.snapshot?.audit.map((a) => a.id)).toEqual(["a1"]);
  });
});

describe("IDOR / BOLA — política de escrita e ações administrativas (company-access)", () => {
  it("recusa arquivar, restaurar ou excluir empresa para não-administrador com status 403", () => {
    for (const action of ["archiveCompany", "restoreCompany", "deleteCompany"]) {
      expect(() => checkWritePolicy("active", aliceSession, action)).toThrow(AuthError);
      try {
        checkWritePolicy("active", aliceSession, action);
      } catch (e) {
        expect((e as AuthError).status).toBe(403);
      }
    }
    expect(() => checkWritePolicy("active", muriloSession, "archiveCompany")).not.toThrow();
  });
});

describe("Segurança — /api/whatsapp/ia-sessions bloqueia não-gestores mesmo com cache", () => {
  it("retorna 403 no GET e POST quando requireManager recusa vendedor", async () => {
    vi.resetModules();
    const { AuthError: FreshAuthError } = await import("@/server/auth/session");
    vi.doMock("@/server/auth/manager", () => ({
      requireManager: vi.fn(async (_req: Request, msg: string) => {
        const err = new FreshAuthError(msg);
        err.status = 403;
        throw err;
      }),
    }));
    const route = await import("@/app/api/whatsapp/ia-sessions/route");

    const getRes = await route.GET(new Request("http://localhost/api/whatsapp/ia-sessions"));
    expect(getRes.status).toBe(403);

    const postRes = await route.POST(
      new Request("http://localhost/api/whatsapp/ia-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "authorize_caller", callerPhone: "5517999999999" }),
      }),
    );
    expect(postRes.status).toBe(403);
    vi.doUnmock("@/server/auth/manager");
  });
});

describe("withActorTx — validação de autor e flag de RLS", () => {
  it("rejeita actorId não-UUID antes de abrir conexão e respeita flag TAWPER_ENFORCE_DB_RLS", async () => {
    await expect(withActorTx("u-murilo", async () => "ok")).rejects.toThrow(/Identificador de autor inválido/);
    expect(dbRlsEnabled(true)).toBe(true);
    expect(dbRlsEnabled(false)).toBe(false);
  });
});
