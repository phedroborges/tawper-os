import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "tawper_session";
const REQUEST_ID_RE = /^[a-zA-Z0-9._-]{4,128}$/;

function authEnforced() {
  return process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true" || Boolean(process.env.TAWPER_APP_PASSWORD);
}

function resolveRequestId(request: NextRequest): string {
  const incoming = request.headers.get("x-request-id")?.trim();
  if (incoming && REQUEST_ID_RE.test(incoming)) return incoming;
  return crypto.randomUUID();
}

function nextWithRequestId(request: NextRequest, requestId: string) {
  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("x-request-id", requestId);
  return res;
}

function isPublic({ pathname, searchParams }: { pathname: string; searchParams: URLSearchParams }) {
  if (pathname === "/entrar") return true;
  if (pathname === "/api/health") return true;
  if (pathname.startsWith("/api/auth/login")) return true;
  if (pathname.startsWith("/api/auth/google")) return true;
  if (pathname.startsWith("/api/auth/me")) return true;
  if (pathname.startsWith("/apresentacao-tawper")) return true;
  if (pathname.startsWith("/api/whatsapp/webhook")) return true;
  if (pathname.startsWith("/api/whatsapp/agent/webhook")) return true;
  // Mídia com autorização no endereço: a própria rota confere (a Stevo busca o arquivo sem login).
  if (pathname.startsWith("/api/whatsapp/media/") && searchParams.has("t")) return true;
  // Rotas internas: cada uma confere o próprio token.
  if (pathname.startsWith("/api/internal/")) return true;
  if (pathname.startsWith("/_next")) return true;
  if (pathname === "/favicon.ico") return true;
  return false;
}

export function middleware(request: NextRequest) {
  const requestId = resolveRequestId(request);
  if (!authEnforced() || isPublic(request.nextUrl)) {
    return nextWithRequestId(request, requestId);
  }
  if (!request.cookies.get(SESSION_COOKIE)?.value) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Faça login para continuar.", requestId },
        { status: 401, headers: { "x-request-id": requestId } },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.searchParams.set("next", request.nextUrl.pathname);
    const res = NextResponse.redirect(url);
    res.headers.set("x-request-id", requestId);
    return res;
  }
  return nextWithRequestId(request, requestId);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)"],
};
