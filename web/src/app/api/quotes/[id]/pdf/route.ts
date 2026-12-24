import { NextResponse } from "next/server";
import { sanitizeDownloadFilename } from "@/lib/safe-redirect";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { checkQuoteAccess } from "@/server/proposal-check";
import { getQuote, readQuotePdf } from "@/server/quotes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Entrega o PDF anexado. O arquivo fica em armazenamento privado; só sai por aqui, com sessão. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await withSession(request);
    const { id } = await params;
    await checkQuoteAccess((await getQuote(id)).companyId, session);
    const pdf = await readQuotePdf(id);
    const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    const safeName = sanitizeDownloadFilename(pdf.name, "proposta.pdf");
    return new NextResponse(pdf.bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível abrir o PDF." }, { status: 400 });
  }
}
