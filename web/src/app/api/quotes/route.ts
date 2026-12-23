import { NextResponse } from "next/server";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { invalidateCrmReadCache } from "@/server/crm";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { checkCompanyWrite } from "@/server/company-access";
import { checkProposal, quoteScope, PDF_LIMIT } from "@/server/proposal-check";
import { getQuote, attachQuoteRecord, listQuotes, setQuoteStatusRecord } from "@/server/quotes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function blocked(cad: Awaited<ReturnType<typeof checkProposal>>) {
  return NextResponse.json({ error: "Cadastro incompleto. Faltam " + cad.missing.map(m => m.label).join(", "), missing: cad.missing.map(m => m.key) }, { status: 422 });
}

export async function GET(request: Request) {
  try {
    const session = await withSession(request);
    const quotes = await listQuotes();
    const visible = await quoteScope(quotes.map(q => q.companyId), session);
    return NextResponse.json({ quotes: quotes.filter(q => visible.has(q.companyId)) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao ler os orçamentos." }, { status: 500 });
  }
}

/** Formulário com arquivo = anexar o orçamento feito no sistema da empresa. JSON = mudar o status. */
export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    return await withAuditActor(session, async () => {
      if (request.headers.get("content-type")?.includes("multipart/form-data")) {
        const form = await request.formData();
        const file = form.get("arquivo");
        if (!(file instanceof File)) throw new Error("Anexe o PDF do orçamento.");
        const text = (key: string) => String(form.get(key) ?? "");
        if (!file.size || file.size > PDF_LIMIT) throw new Error("O PDF deve ter entre 1 byte e 10 MiB.");
        if (!text("dealId")) throw new Error("Selecione uma oportunidade aberta.");
        const cad = await checkProposal(session, { companyId: text("companyId"), dealId: text("dealId"), contactId: text("contactId") });
        if (!cad.complete) return blocked(cad);
        const quote = await attachQuoteRecord(
          {
            companyId: text("companyId"),
            dealId: text("dealId"),
            numeroExterno: text("numero"),
            valor: Number(text("valor")),
            condicao: text("condicao"),
            validadeDias: Number(text("validade")),
            observacoes: text("observacoes"),
            contactId: text("contactId") || undefined,
            file: { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name },
          },
          session.userId,
        );
        invalidateCrmReadCache();
        return NextResponse.json({ quote });
      }
      const body = await request.json();
      if (body.action === "preflight" || body.action === "manual") {
        if (body.action === "manual" && !body.dealId) throw new Error("Selecione uma oportunidade aberta.");
        const cad = await checkProposal(session, body);
        if (!cad.complete) return blocked(cad);
        if (body.action === "manual") {
          const title = "Proposta comercial enviada manualmente";
          const previous = await getSupabaseAdmin().from("interactions").select("id").eq("organization_id", TAWPER_ORG_ID)
            .eq("company_id", body.companyId).eq("opportunity_id", body.dealId).eq("kind", "quote").eq("title", title).limit(1);
          if (previous.error) throw new Error("Não foi possível consultar envios anteriores.");
          if (previous.data.length) return NextResponse.json({ ok: true, repeated: true });
          const { runCommand } = await import("@/server/commands");
          await runCommand({ command: "addInteraction", companyId: body.companyId, dealId: body.dealId, canal: "Nota", kind: "quote", autorId: session.userId, titulo: title });
          invalidateCrmReadCache();
        }
        return NextResponse.json({ ok: true });
      }
      if (body.action !== "setStatus") return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
      const current = await getQuote(body.id);
      await checkCompanyWrite(session, "setStatus", { companyId: current.companyId });
      if (!["aceito", "recusado", "rascunho", "enviado"].includes(body.status)) throw new Error("Status inválido.");
      if (body.status === "enviado") {
        const cad = await checkProposal(session, current);
        if (!cad.complete) return blocked(cad);
      }
      const quote = await setQuoteStatusRecord(body.id, body.status);
      invalidateCrmReadCache();
      return NextResponse.json({ quote });
    });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gravar o orçamento." }, { status: 400 });
  }
}
