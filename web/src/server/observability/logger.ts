import "server-only";

import { randomUUID } from "node:crypto";

export type LogLevel = "info" | "warn" | "error";

const SENSITIVE_KEY_RE = /(password|senha|token|secret|authorization|cookie|apikey|api_key|service_role|database_url|private_key|credential)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY_RE.test(key) ? "[REDACTED]" : sanitizeValue(val, depth + 1);
    }
    return out;
  }
  return String(value);
}

/** Lê `x-request-id` de uma requisição/cabeçalhos ou gera um UUID novo para correlação de logs. */
export function getRequestId(source?: Request | Headers | null): string {
  const headers = source instanceof Request ? source.headers : source;
  const existing = headers?.get("x-request-id")?.trim();
  if (existing && /^[a-zA-Z0-9._-]{4,128}$/.test(existing)) {
    return existing;
  }
  return randomUUID();
}

export function formatLogEntry(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {},
): string {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeValue(meta) as Record<string, unknown>),
  };
  return JSON.stringify(payload);
}

export function logInfo(event: string, meta: Record<string, unknown> = {}): void {
  console.info(formatLogEntry("info", event, meta));
}

export function logWarn(event: string, meta: Record<string, unknown> = {}): void {
  console.warn(formatLogEntry("warn", event, meta));
}

export function logError(event: string, meta: Record<string, unknown> = {}): void {
  console.error(formatLogEntry("error", event, meta));
}

/** Registra uma falha estruturada no servidor e devolve o `requestId` para exibir ao suporte/usuário. */
export function captureServerError(
  event: string,
  error: unknown,
  opts: { request?: Request | Headers | null; requestId?: string; meta?: Record<string, unknown> } = {},
): string {
  const requestId = opts.requestId || getRequestId(opts.request);
  const errObj =
    error instanceof Error
      ? { name: error.name, message: error.message }
      : { message: String(error) };
  logError(event, {
    requestId,
    ...opts.meta,
    error: errObj,
  });
  return requestId;
}
