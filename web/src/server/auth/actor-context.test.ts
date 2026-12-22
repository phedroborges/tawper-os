import { describe, expect, it } from "vitest";
import { applyAuditActorHeaders, currentAuditActor, withAuditActor } from "./actor-context";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

describe("actor-context", () => {
  it("injeta x-tawper-actor e x-tawper-actor-type apenas em chamadas PostgREST (/rest/v1/)", () => {
    withAuditActor({ actorId: ALICE, actorType: "user" }, () => {
      const restInit = applyAuditActorHeaders("https://proj.supabase.co/rest/v1/companies?select=id", {
        headers: { apikey: "test" },
      });
      const restHeaders = new Headers(restInit?.headers);
      expect(restHeaders.get("x-tawper-actor")).toBe(ALICE);
      expect(restHeaders.get("x-tawper-actor-type")).toBe("user");
      expect(restHeaders.get("apikey")).toBe("test");

      const authInit = applyAuditActorHeaders("https://proj.supabase.co/auth/v1/admin/users", {
        headers: { apikey: "test" },
      });
      const authHeaders = new Headers(authInit?.headers);
      expect(authHeaders.get("x-tawper-actor")).toBeNull();

      const storageInit = applyAuditActorHeaders("https://proj.supabase.co/storage/v1/object/quotes/a.pdf", {});
      const storageHeaders = new Headers(storageInit?.headers);
      expect(storageHeaders.get("x-tawper-actor")).toBeNull();
    });
  });

  it("ignora IDs da demonstração que não são UUID", () => {
    withAuditActor({ userId: "u-murilo" }, () => {
      expect(currentAuditActor()).toBeUndefined();
      const init = applyAuditActorHeaders("https://proj.supabase.co/rest/v1/companies", {});
      expect(new Headers(init?.headers).get("x-tawper-actor")).toBeNull();
    });
  });

  it("isola dois usuários em requisições concorrentes sem vazamento", async () => {
    const [resA, resB] = await Promise.all([
      withAuditActor({ userId: ALICE }, async () => {
        await new Promise((r) => setTimeout(r, 15));
        const init = applyAuditActorHeaders("https://proj.supabase.co/rest/v1/sales_routes", {});
        return new Headers(init?.headers).get("x-tawper-actor");
      }),
      withAuditActor({ userId: BOB }, async () => {
        await new Promise((r) => setTimeout(r, 5));
        const init = applyAuditActorHeaders("https://proj.supabase.co/rest/v1/sales_routes", {});
        return new Headers(init?.headers).get("x-tawper-actor");
      }),
    ]);

    expect(resA).toBe(ALICE);
    expect(resB).toBe(BOB);
    expect(currentAuditActor()).toBeUndefined();
  });

  it("permite especificar actorType de IA ou automação sem actorId", () => {
    withAuditActor({ actorType: "ai" }, () => {
      const init = applyAuditActorHeaders("https://proj.supabase.co/rest/v1/activities", {});
      const headers = new Headers(init?.headers);
      expect(headers.get("x-tawper-actor")).toBeNull();
      expect(headers.get("x-tawper-actor-type")).toBe("ai");
    });
  });
});
