import { NextResponse } from "next/server";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError } from "@/server/auth/http";
import { requireManager } from "@/server/auth/manager";
import { invalidateCrmReadCache } from "@/server/crm";
import { conferirVendas, gravarVendas, type VendaParaGravar } from "@/server/sales-import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Importação da aba "Vendas".
 * { acao: "conferir", arquivoBase64 | texto } → linhas conferidas, nada gravado.
 * { acao: "gravar", vendas } → grava só as linhas aprovadas na conferência.
 */
export async function POST(request: Request) {
  try {
    const session = await requireManager(request, "Só gestor ou administrador importa vendas.");
    const body = (await request.json().catch(() => ({}))) as { acao?: string; arquivoBase64?: string; texto?: string; vendas?: VendaParaGravar[] };
    if (body.acao === "conferir") return NextResponse.json(await conferirVendas({ arquivoBase64: body.arquivoBase64, texto: body.texto }));
    if (body.acao === "gravar") {
      const result = await withAuditActor(session, () => gravarVendas(Array.isArray(body.vendas) ? body.vendas : [], session.userId));
      invalidateCrmReadCache();
      return NextResponse.json(result);
    }
    return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha na importação de vendas." }, { status: 500 });
  }
}
