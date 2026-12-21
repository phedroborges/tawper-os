import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { readCrmBootstrap } from "@/server/crm";
import { scopeBootstrapForUser } from "@/server/crm-scope";
import { readNotifications } from "@/server/nudges";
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
    // O vendedor recebe só a carteira dele (e as empresas das rotas dele); gestor e admin recebem tudo.
    const scoped = scopeBootstrapForUser(body, session);
    // O sino é de cada pessoa: as notificações vêm do banco junto com a carteira.
    const notifications = await readNotifications(session.userId).catch(() => null);
    const withBell = scoped.snapshot ? { ...scoped, snapshot: { ...scoped.snapshot, notifications: notifications ?? [], notificationsError: notifications === null } } : scoped;
    const json = JSON.stringify({ ...withBell, sessionUserId: session.userId });
    const etag = `"${createHash("sha1").update(json).digest("base64url")}"`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-cache",
      ETag: etag,
      Vary: "Cookie",
    };
    // Nada mudou desde a última leitura: responde sem corpo (a tela mantém o que já tem).
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    // A compressão (gzip) fica com o próprio Next: comprimir aqui também mandava o corpo comprimido duas vezes.
    return new Response(json, { headers });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao ler o CRM." }, { status: 500 });
  }
}
