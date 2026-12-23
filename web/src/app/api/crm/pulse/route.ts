import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { readCrmPulse } from "@/server/crm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Pulso leve de sincronização (~150 bytes): o navegador só pede o snapshot completo quando `rev` muda. */
export async function GET(request: Request) {
  try {
    const session = await withSession(request);
    const pulse = await readCrmPulse(session.userId);
    return NextResponse.json(pulse, {
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar pulso do CRM." }, { status: 500 });
  }
}
