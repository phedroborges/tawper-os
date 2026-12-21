import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

const context = new AsyncLocalStorage<string>();

export function withAuditActor<T>(actor: string, operation: () => T): T {
  return context.run(actor, operation);
}

export function auditHeaders(method: string | undefined, headers: HeadersInit | undefined) {
  const outgoing = new Headers(headers);
  outgoing.delete("x-tawper-actor");
  const actor = context.getStore();
  if (actor && ["POST", "PATCH", "PUT", "DELETE"].includes(method?.toUpperCase() ?? "")) {
    outgoing.set("x-tawper-actor", actor);
  }
  return outgoing;
}
