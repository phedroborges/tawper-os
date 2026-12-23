import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { checkCompanyAccess } from "@/server/company-access";
import { companyPhotos } from "@/server/photos";
import { isUuid } from "@/server/uuid";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await withSession(request);
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ photos: [] });
    await checkCompanyAccess(id, session);
    return NextResponse.json({ photos: await companyPhotos([id]) });
  } catch (cause) {
    return jsonAuthError(cause) ?? NextResponse.json({ error: "Não foi possível carregar as fotos." }, { status: 500 });
  }
}
