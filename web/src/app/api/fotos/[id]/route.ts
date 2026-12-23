import { NextResponse } from "next/server";
import { isManager } from "@/lib/constants";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { checkCompanyAccess } from "@/server/company-access";
import { readPhoto } from "@/server/photos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await withSession(request);
    const photo = await readPhoto((await params).id);
    // Foto ainda sem cliente não é de nenhuma carteira: só a gestão abre.
    if (!photo || (!photo.companyId && !isManager(session))) return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
    if (photo.companyId) await checkCompanyAccess(photo.companyId, session);
    return new NextResponse(new Uint8Array(await photo.load()), {
      headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  } catch (cause) {
    return jsonAuthError(cause) ?? NextResponse.json({ error: "Não foi possível abrir a foto." }, { status: 500 });
  }
}
