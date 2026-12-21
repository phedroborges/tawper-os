import { withAuditActor } from "@/server/audit-context";
import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { invalidateCrmReadCache } from "@/server/crm";
import { checkCommand } from "@/server/company-access";
import { runCommand, type Command } from "@/server/commands";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Comandos de negócio (mudar etapa, ganho, perda, espera…): executados no banco, com erro claro para a tela. */
export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    return await withAuditActor(session.userId, async () => {
      const body = (await request.json()) as Command;
      const withActor = (
        body.command === "addInteraction"
          ? { ...body, autorId: session.userId }
          : { ...body, actorId: session.userId }
      ) as Command;
      await checkCommand(session,withActor);
      const result = await runCommand(withActor);
      invalidateCrmReadCache();
      return NextResponse.json({ ok: true, result: result ?? null });
    });
  } catch (e) {
    invalidateCrmReadCache();
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível concluir a operação." }, { status: 400 });
  }
}
