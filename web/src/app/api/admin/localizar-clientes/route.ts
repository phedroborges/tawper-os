import { withAuditActor } from "@/server/audit-context";
import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { AuthError } from "@/server/auth/session";
import { invalidateCrmReadCache } from "@/server/crm";
import { locatePendingCompanies, locationSummary } from "@/server/geo/locate-companies";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

async function manager(request: Request) {
  const session = await withSession(request);
  if (!session.isAdmin && session.role !== "admin" && session.role !== "gestor") {
    const denied = new AuthError("Só gestor ou administrador localiza os clientes.");
    denied.status = 403;
    throw denied;
  }
  return session;
}

/** Quantos clientes têm local exato, achado pelo nome, aproximado e sem local. */
export async function GET(request: Request) {
  try {
    await manager(request);
    return NextResponse.json(await locationSummary());
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao ler as localizações." }, { status: 500 });
  }
}

/** Localiza um lote de clientes sem coordenada. A tela chama de novo até `remaining` chegar a zero. */
export async function POST(request: Request) {
  try {
    const session = await manager(request);
    return await withAuditActor(session.userId, async () => {
      const result = await locatePendingCompanies({ batch: 24 });
      invalidateCrmReadCache();
      return NextResponse.json(result);
    });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao localizar os clientes." }, { status: 500 });
  }
}
