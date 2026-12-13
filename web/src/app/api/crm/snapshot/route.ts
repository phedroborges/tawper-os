import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { readCrmBootstrap } from "@/server/crm";
import { ensureLiveWebhook, getStevoStatusCached } from "@/server/integrations/stevo-proof/client";
import { proofEnabled, stevoConfigured } from "@/server/integrations/stevo-proof/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await withSession(request);
    const body = await readCrmBootstrap();
    if (proofEnabled() && stevoConfigured()) {
      void getStevoStatusCached()
        .then((status) => {
          if (status.loggedIn) return ensureLiveWebhook();
        })
        .catch(() => undefined);
    }
    // Quem está logado vem do cookie: a tela adota este usuário ao recarregar (o estado da tela fica só na memória).
    return NextResponse.json({ ...body, sessionUserId: session.userId });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao ler o CRM." }, { status: 500 });
  }
}
