import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { searchPlaces } from "@/server/geo/place-search";
import { checkRateLimit, rateLimitResponse } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Procura no mapa um lugar pelo nome. Nada é gravado: quem escolhe o ponto é a pessoa, no cadastro. */
export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    const limit = checkRateLimit(`geo:locais:${session.userId}`, { limit: 40, windowMs: 5 * 60_000 });
    if (!limit.allowed) return rateLimitResponse(limit.retryAfterSec, "Muitas buscas de localização em sequência. Aguarde um instante.");
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const nome = text(body.nome, 120);
    if (nome.length < 3) return NextResponse.json({ error: "Digite pelo menos 3 letras do nome." }, { status: 400 });
    return NextResponse.json({ locais: await searchPlaces(nome, { cidade: text(body.cidade, 80), uf: text(body.uf, 2).toUpperCase() }) });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao procurar o local." }, { status: 502 });
  }
}
