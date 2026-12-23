import { NextResponse } from "next/server";
import postgres from "postgres";
import { withSession, jsonAuthError } from "@/server/auth/http";
import { isManager } from "@/lib/constants";
import { auditQuery, auditFilters } from "@/server/audit-query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await withSession(request);
    if (!isManager(user)) return NextResponse.json({ error: "Acesso restrito à gestão." }, { status: 403 });
    const filters = auditFilters(new URL(request.url).searchParams);
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Banco indisponível.");
    const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 8 });
    try {
      const result = await auditQuery(db, filters, { actorId: user.userId });
      return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    } finally {
      await db.end();
    }
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: "Confira as datas e os filtros." }, { status: 400 });
    return jsonAuthError(error) ?? NextResponse.json({ error: "Histórico completo indisponível. Tente novamente." }, { status: 503 });
  }
}
