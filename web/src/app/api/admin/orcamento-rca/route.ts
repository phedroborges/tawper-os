import { NextResponse } from "next/server";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError } from "@/server/auth/http";
import { requireManager } from "@/server/auth/manager";
import { loadSellerBudgets, saveSellerBudget, type BudgetPatch } from "@/server/seller-budgets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DENIED = "Só gestor ou administrador vê o orçamento dos RCAs.";

/** Orçamento geral, por vendedor e por mês. Fica fora do snapshot do CRM: o RCA não recebe esses números. */
export async function GET(request: Request) {
  try {
    await requireManager(request, DENIED);
    return NextResponse.json(await loadSellerBudgets(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao ler o orçamento." }, { status: 500 });
  }
}

/** Grava uma ou mais linhas: { itens: [{ profileId?, mes?, orcamento?, gasto? }] }. */
export async function POST(request: Request) {
  try {
    const session = await requireManager(request, DENIED);
    const body = (await request.json().catch(() => ({}))) as { itens?: BudgetPatch[] };
    const itens = Array.isArray(body.itens) ? body.itens.slice(0, 200) : [];
    if (!itens.length) return NextResponse.json({ error: "Nada para gravar." }, { status: 400 });
    return await withAuditActor(session, async () => {
      for (const item of itens) await saveSellerBudget(item);
      return NextResponse.json(await loadSellerBudgets());
    });
  } catch (error) {
    return jsonAuthError(error) ?? NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao gravar o orçamento." }, { status: 500 });
  }
}
