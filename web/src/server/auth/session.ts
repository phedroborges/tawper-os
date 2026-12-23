import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { USERS } from "@/lib/constants";
import type { User } from "@/lib/types";
import { secureEqual } from "@/server/secure-equal";
import { isUuid } from "@/server/uuid";

export const SESSION_COOKIE = "tawper_session";
const MAX_AGE_SEC = 60 * 60 * 12;

export type Session = { userId: string; role: User["role"]; isAdmin?: boolean; exp: number };

export class AuthError extends Error {
  status = 401;
  constructor(message = "Faça login para continuar.") {
    super(message);
    this.name = "AuthError";
  }
}

/** Com Supabase ligado ou senha definida, a borda exige sessão. Demo local sem os dois continua aberta. */
export function authEnforced() {
  return process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true" || Boolean(process.env.TAWPER_APP_PASSWORD);
}

function secret() {
  const value = process.env.TAWPER_APP_SECRET || process.env.TAWPER_APP_PASSWORD;
  if (!value) throw new AuthError("Defina TAWPER_APP_SECRET no servidor (assinatura do cookie de sessão).");
  return value;
}

function sign(body: string) {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function encodeSession(session: Session) {
  const body = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${body}.${sign(body)}`;
}

export function decodeSession(token: string | undefined | null): Session | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  let expected: string;
  try {
    expected = sign(body);
  } catch {
    return null;
  }
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
    if (!parsed?.userId || !parsed.role || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    // Com Supabase o id é o do perfil no banco; cookie antigo com id da demo (u-murilo) pede login de novo.
    if (process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true") {
      return isUuid(parsed.userId)
        ? { userId: parsed.userId, role: parsed.role, isAdmin: Boolean(parsed.isAdmin || parsed.role === "admin"), exp: parsed.exp }
        : null;
    }
    const user = USERS.find((item) => item.id === parsed.userId);
    if (!user) return null;
    return { userId: user.id, role: user.role, isAdmin: Boolean(user.isAdmin || user.role === "admin"), exp: parsed.exp };
  } catch {
    return null;
  }
}

/** Autorização de curta duração para um único arquivo, para a Stevo baixar a mídia sem login. */
export function mediaToken(id: string, exp = Date.now() + 15 * 60_000) {
  return `${exp}.${sign(`media:${id}:${exp}`)}`;
}

export function validMediaToken(id: string, token: string | null) {
  const exp = Number(token?.split(".")[0]);
  return Boolean(token) && exp > Date.now() && secureEqual(token!, mediaToken(id, exp));
}

function cookieValue(header: string | null) {
  if (!header) return null;
  const match = header.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function sessionFromRequest(request: Request): Session | null {
  return decodeSession(cookieValue(request.headers.get("cookie")));
}

export async function sessionFromCookies(): Promise<Session | null> {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Sessão obrigatória quando o app está fechado; em demo local sem senha assume Murilo. */
export function requireSession(request: Request): Session {
  const current = sessionFromRequest(request);
  if (current) return current;
  if (!authEnforced()) return { userId: "u-murilo", role: "vendedor", isAdmin: true, exp: Date.now() + MAX_AGE_SEC * 1000 };
  throw new AuthError();
}

export async function requireSessionCookies(): Promise<Session> {
  const current = await sessionFromCookies();
  if (current) return current;
  if (!authEnforced()) return { userId: "u-murilo", role: "vendedor", isAdmin: true, exp: Date.now() + MAX_AGE_SEC * 1000 };
  throw new AuthError();
}

export function verifyAppPassword(password: string) {
  const expected = process.env.TAWPER_APP_PASSWORD ?? "";
  if (!expected) {
    if (authEnforced()) throw new AuthError("Defina TAWPER_APP_PASSWORD no servidor.");
    return true;
  }
  const left = Buffer.from(password);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Sem `user`, procura na lista da demo (USERS); com Supabase o login passa a pessoa vinda do banco. */
export function createSessionForUser(userId: string, user?: Pick<User, "id" | "role" | "isAdmin">): Session {
  const found = user ?? USERS.find((item) => item.id === userId);
  if (!found) throw new AuthError("Perfil inválido.");
  return { userId: found.id, role: found.role, isAdmin: Boolean(found.isAdmin || found.role === "admin"), exp: Date.now() + MAX_AGE_SEC * 1000 };
}

export function sessionCookie(token: string) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  };
}

export function clearSessionCookie() {
  return {
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
}

export function authErrorResponse(error: unknown) {
  if (error instanceof AuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return null;
}
