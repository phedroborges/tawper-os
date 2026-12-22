import { NextResponse } from "next/server";
import { whatsappAgentEnabled, whatsappAgentWorkerToken } from "@/server/ai/whatsapp/config";
import { processWhatsAppAgentQueue } from "@/server/ai/whatsapp/runtime";
import { secureEqual } from "@/server/secure-equal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: Request) {
  const expected = whatsappAgentWorkerToken();
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return Boolean(expected) && secureEqual(bearer, expected);
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Worker não autorizado." }, { status: 401 });
  if (!whatsappAgentEnabled()) return NextResponse.json({ ok: true, disabled: true });
  const result = await processWhatsAppAgentQueue(10);
  return NextResponse.json({ ok: true, ...result });
}
