import "server-only";

import { isManager } from "@/lib/constants";
import type { Session } from "@/server/auth/session";
import type { ProofEventView } from "./events";
import type { LiveConversation } from "./live-store";

function canonicalDigits(peer: string): string {
  return String(peer ?? "").replace(/\D/g, "");
}

/**
 * Aplica no servidor a regra de visibilidade da Central de Conversas (ADR-003 item 7):
 * - Administrador e gestor veem todas as conversas e mensagens;
 * - Vendedor e representante veem apenas suas próprias conversas e a fila sem responsável.
 */
export function filterLiveForSession(
  events: ProofEventView[],
  conversations: LiveConversation[],
  session: Pick<Session, "userId" | "role" | "isAdmin">,
): { events: ProofEventView[]; conversations: LiveConversation[] } {
  if (isManager(session)) {
    return { events, conversations };
  }

  const blockedPeers = new Set<string>();
  const visibleConversations: LiveConversation[] = [];
  for (const conv of conversations) {
    const ownedByOther = Boolean(conv.ownerId && conv.ownerId !== session.userId);
    if (ownedByOther) {
      blockedPeers.add(canonicalDigits(conv.peer));
    } else {
      visibleConversations.push(conv);
    }
  }

  const visibleEvents = events.filter((event) => {
    const peer = canonicalDigits(event.peer || event.from);
    if (!peer) return true;
    return !blockedPeers.has(peer);
  });

  return { events: visibleEvents, conversations: visibleConversations };
}
