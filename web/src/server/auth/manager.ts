import "server-only";
import { withSession } from "@/server/auth/http";
import { AuthError, type Session } from "@/server/auth/session";

/** Sessão de gestor ou administrador; os outros recebem 403 com a mensagem dada. */
export async function requireManager(request: Request, message: string): Promise<Session> {
  const session = await withSession(request);
  if (!session.isAdmin && session.role !== "admin" && session.role !== "gestor") {
    const denied = new AuthError(message);
    denied.status = 403;
    throw denied;
  }
  return session;
}
