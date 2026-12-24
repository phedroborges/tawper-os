/**
 * Cabeçalhos de segurança HTTP e guarda CSRF por Origin/Host (compatível com Edge Middleware e Node).
 */

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const CSRF_EXEMPT_PREFIXES = [
  "/api/whatsapp/webhook",
  "/api/whatsapp/agent/webhook",
  "/api/internal/",
];

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://maps.googleapis.com https://*.googleapis.com",
  "media-src 'self' blob: data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export function buildSecurityHeaders(isProd: boolean): ReadonlyArray<{ key: string; value: string }> {
  const headers: Array<{ key: string; value: string }> = [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
  ];
  if (isProd) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    });
  }
  return headers;
}

export function applySecurityHeaders(target: Headers, isProd: boolean): void {
  for (const { key, value } of buildSecurityHeaders(isProd)) {
    if (!target.has(key)) {
      target.set(key, value);
    }
  }
}

function normalizeHost(raw: string | null | undefined): string {
  if (!raw) return "";
  // Em proxies encadeados, x-forwarded-host pode vir separado por vírgula.
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  return first;
}

function hostFromUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    return new URL(raw).host.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Defesa em profundidade contra CSRF para rotas `/api/*` com mutação de estado.
 *
 * Navegadores modernos sempre enviam o cabeçalho `Origin` em `POST`/`PUT`/`PATCH`/`DELETE`
 * cross-site. Se `Origin` vier preenchido e não bater com o host atual (ou `APP_PUBLIC_URL`),
 * a requisição é rejeitada com 403 antes de alcançar o handler.
 */
export function isCsrfOriginAllowed(input: {
  method: string;
  pathname: string;
  origin: string | null;
  host: string | null;
  forwardedHost?: string | null;
  publicUrl?: string | null;
}): boolean {
  if (!STATE_CHANGING_METHODS.has(input.method.toUpperCase())) return true;
  if (!input.pathname.startsWith("/api/")) return true;
  if (CSRF_EXEMPT_PREFIXES.some((prefix) => input.pathname.startsWith(prefix))) return true;
  if (!input.origin) return true;

  const originHost = hostFromUrl(input.origin);
  if (!originHost) return false;

  const allowed = new Set<string>();
  const h1 = normalizeHost(input.host);
  const h2 = normalizeHost(input.forwardedHost);
  const h3 = hostFromUrl(input.publicUrl);
  if (h1) allowed.add(h1);
  if (h2) allowed.add(h2);
  if (h3) allowed.add(h3);

  return allowed.size > 0 && allowed.has(originHost);
}
