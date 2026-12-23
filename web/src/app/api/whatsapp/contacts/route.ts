import { NextResponse } from "next/server";
import { canonicalWhatsApp } from "@/lib/br-ids";
import { cleanTags, MAX_NOTES } from "@/lib/whatsapp-panel";
import { jsonAuthError } from "@/server/auth/http";
import { requireManager } from "@/server/auth/manager";
import { activeMember } from "@/server/auth/team";
import { listLiveContacts, resumeAgent, saveLiveContact } from "@/server/integrations/stevo-proof/contacts";
import { setLiveOwner } from "@/server/integrations/stevo-proof/live-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };
const DENIED = "Só gestor ou administrador acessa as anotações das conversas.";

function failure(error: unknown, fallback: string) {
  return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : fallback }, { status: 500 });
}

const invalid = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: Request) {
  try {
    await requireManager(request, DENIED);
    return NextResponse.json({ contacts: await listLiveContacts() }, { headers: PRIVATE_NO_STORE });
  } catch (error) {
    return failure(error, "Não foi possível ler as anotações.");
  }
}

/** Uma mudança por vez: `tags`, `notes` ou `resumeAgent` (devolve a conversa para a IA). */
export async function POST(request: Request) {
  try {
    const session = await requireManager(request, DENIED);
    const body = (await request.json().catch(() => null)) as { peer?: unknown; tags?: unknown; notes?: unknown; resumeAgent?: unknown } | null;
    const peer = typeof body?.peer === "string" ? canonicalWhatsApp(body.peer) : "";
    if (!/^\d{10,15}$/.test(peer)) return invalid("Número de WhatsApp inválido.");

    if (Array.isArray(body?.tags)) {
      const tags = cleanTags(body.tags.filter((tag): tag is string => typeof tag === "string"));
      return NextResponse.json({ contact: await saveLiveContact(peer, { tags }) });
    }
    if (typeof body?.notes === "string") {
      const notes = body.notes.trim();
      if (notes.length > MAX_NOTES) return invalid(`A observação passa de ${MAX_NOTES} caracteres.`);
      const author = await activeMember(session.userId);
      return NextResponse.json({ contact: await saveLiveContact(peer, { notes, notes_by: author?.short || author?.name || "", notes_at: new Date().toISOString() }) });
    }
    if (body?.resumeAgent === true) {
      await setLiveOwner(peer, null);
      return NextResponse.json({ contact: await resumeAgent(peer) });
    }
    return invalid("Nada para gravar.");
  } catch (error) {
    return failure(error, "Não foi possível gravar.");
  }
}
