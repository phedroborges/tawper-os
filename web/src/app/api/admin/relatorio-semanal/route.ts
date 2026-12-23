import { NextResponse } from "next/server";
import { jsonAuthError } from "@/server/auth/http";
import { requireManager } from "@/server/auth/manager";
import { sendWeeklyReportToMe } from "@/server/weekly-report";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Envia o relatório da semana para o WhatsApp de quem pediu. `volta` = quantas semanas antes da atual. */
export async function POST(request: Request) {
  try {
    const session = await requireManager(request, "Só gestor ou administrador recebe o relatório da equipe.");
    const body = (await request.json().catch(() => ({}))) as { volta?: unknown };
    const back = Number(body.volta ?? 0);
    if (!Number.isInteger(back) || back < 0 || back > 52) return NextResponse.json({ error: "Semana inválida." }, { status: 400 });
    await sendWeeklyReportToMe(session.userId, back);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao enviar o relatório." }, { status: 400 });
  }
}
