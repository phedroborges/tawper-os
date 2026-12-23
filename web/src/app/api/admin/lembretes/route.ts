import { NextResponse } from "next/server";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { AuthError } from "@/server/auth/session";
import { previewReminders, sendReminderTest } from "@/server/reminders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function manager(request: Request) {
  const session = await withSession(request);
  if (!session.isAdmin && session.role !== "admin" && session.role !== "gestor") {
    const denied = new AuthError("Só gestor ou administrador vê os lembretes da equipe.");
    denied.status = 403;
    throw denied;
  }
  return session;
}

/** Prévia da mensagem de hoje de cada pessoa da equipe (nada é enviado). */
export async function GET(request: Request) {
  try {
    await manager(request);
    return NextResponse.json(await previewReminders());
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao montar a prévia." }, { status: 500 });
  }
}

/** Envia para o WhatsApp de quem pediu a mensagem de hoje de uma pessoa (teste). */
export async function POST(request: Request) {
  try {
    const session = await manager(request);
    const body = (await request.json().catch(() => ({}))) as { userId?: string };
    const sent = await withAuditActor(session, () => sendReminderTest({ id: session.userId }, body.userId ?? session.userId));
    return NextResponse.json({ ok: true, ...sent });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao enviar o teste." }, { status: 400 });
  }
}
