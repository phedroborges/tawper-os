import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { readNotifications } from "@/server/nudges";

export async function GET(request: Request) {
  try {
    const session = await withSession(request);
    const before = new URL(request.url).searchParams.get("before") || undefined;
    const rows = await readNotifications(session.userId, before);
    return NextResponse.json(rows, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: "Falha ao consultar notificações." }, { status: 503 });
  }
}
