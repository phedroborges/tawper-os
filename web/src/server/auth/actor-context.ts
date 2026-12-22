import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

export type AuditActorType = "user" | "ai" | "integration" | "automation" | "system";

export type AuditActor = {
  actorId?: string | null;
  actorType?: AuditActorType;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ACTOR_TYPES = new Set<AuditActorType>(["user", "ai", "integration", "automation", "system"]);

const storage = new AsyncLocalStorage<AuditActor>();

function normalizeActor(input?: AuditActor | { userId?: string | null; actorType?: AuditActorType }): AuditActor | null {
  if (!input) return null;
  const rawId = "actorId" in input ? input.actorId : "userId" in input ? input.userId : null;
  const actorId = typeof rawId === "string" && UUID_RE.test(rawId.trim()) ? rawId.trim().toLowerCase() : null;
  const actorType = input.actorType && VALID_ACTOR_TYPES.has(input.actorType) ? input.actorType : actorId ? "user" : undefined;
  if (!actorId && !actorType) return null;
  return { ...(actorId ? { actorId } : {}), ...(actorType ? { actorType } : {}) };
}

/**
 * Propaga o autor da requisição atual para todas as chamadas PostgREST feitas
 * via `getSupabaseAdmin()` dentro de `fn`, sem vazar estado entre requisições concorrentes.
 */
export function withAuditActor<T>(
  actor: AuditActor | { userId?: string | null; actorType?: AuditActorType },
  fn: () => T,
): T {
  const normalized = normalizeActor(actor);
  if (!normalized) return fn();
  return storage.run(normalized, fn);
}

export function currentAuditActor(): AuditActor | undefined {
  return storage.getStore();
}

function urlStringOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * Injeta `x-tawper-actor` e `x-tawper-actor-type` apenas em chamadas PostgREST (`/rest/v1/`),
 * mantendo GoTrue (`/auth/v1/`) e Storage (`/storage/v1/`) intocados.
 */
export function applyAuditActorHeaders(
  input: RequestInfo | URL,
  init?: RequestInit,
  explicit?: AuditActor,
): RequestInit | undefined {
  const url = urlStringOf(input);
  if (!url.includes("/rest/v1/")) return init;

  const actor = normalizeActor(explicit ?? currentAuditActor());
  if (!actor) return init;

  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (actor.actorId && !headers.has("x-tawper-actor")) {
    headers.set("x-tawper-actor", actor.actorId);
  }
  if (actor.actorType && !headers.has("x-tawper-actor-type")) {
    headers.set("x-tawper-actor-type", actor.actorType);
  }
  return { ...init, headers };
}
