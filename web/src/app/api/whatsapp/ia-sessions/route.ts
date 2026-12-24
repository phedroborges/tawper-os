import { NextResponse } from "next/server";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError } from "@/server/auth/http";
import { requireManager } from "@/server/auth/manager";
import type { Session } from "@/server/auth/session";
import { checkRateLimit, rateLimitResponse } from "@/server/security/rate-limit";
import { handleIaSessionAction, type IaSessionPostBody } from "./actions";
import { loadDemoIaSessionsPayload, loadLiveIaSessionsPayload } from "./loader";

export const dynamic = "force-dynamic";

let cachedResponseData: Record<string, unknown> | null = null;
let cachedResponseAt = 0;
const CACHE_TTL_MS = 8_000;
/** Mesma regra da tela /conversas no menu: só gestor e administrador. */
const DENIED = "Só gestor ou administrador acessa o Atendimento IA.";
const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  // Antes de tudo, inclusive da resposta guardada: o middleware só confere se o cookie existe.
  try {
    await requireManager(request, DENIED);
  } catch (error) {
    const denied = jsonAuthError(error);
    if (denied) return denied;
    console.error("[ia-sessions] falha ao validar a sessão", error);
    return NextResponse.json({ error: "Não foi possível carregar os atendimentos." }, { status: 500 });
  }

  if (cachedResponseData && Date.now() - cachedResponseAt < CACHE_TTL_MS) {
    return NextResponse.json(cachedResponseData, { headers: PRIVATE_NO_STORE });
  }

  if (!process.env.DATABASE_URL) {
    const payload = await loadDemoIaSessionsPayload();
    cachedResponseData = payload;
    cachedResponseAt = Date.now();
    return NextResponse.json(payload, { headers: PRIVATE_NO_STORE });
  }

  try {
    const payload = await loadLiveIaSessionsPayload();
    cachedResponseData = payload;
    cachedResponseAt = Date.now();
    return NextResponse.json(payload, { headers: PRIVATE_NO_STORE });
  } catch (error) {
    const denied = jsonAuthError(error);
    if (denied) return denied;
    console.error("[ia-sessions] falha ao carregar", error);
    return NextResponse.json({ error: "Não foi possível carregar os atendimentos." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  let session: Session | undefined;
  try {
    const activeSession = await requireManager(req, DENIED);
    session = activeSession;
    cachedResponseData = null;
    cachedResponseAt = 0;
    return await withAuditActor(activeSession, async () => {
      const body = (await req.json().catch(() => ({}))) as IaSessionPostBody;
      if (body.action === "auto_evaluate") {
        const limit = checkRateLimit(`ai:auto-evaluate:${activeSession.userId}`, { limit: 15, windowMs: 10 * 60_000 });
        if (!limit.allowed) {
          return rateLimitResponse(limit.retryAfterSec, "Muitas avaliações automáticas em sequência. Aguarde alguns minutos.");
        }
      }
      return handleIaSessionAction(body, activeSession);
    });
  } catch (error) {
    const denied = jsonAuthError(error);
    if (denied) return denied;
    console.error("[ia-sessions] falha ao gravar", error);
    return NextResponse.json({ ok: false, error: "Não foi possível gravar a ação no atendimento." }, { status: 500 });
  } finally {
    // Uma leitura feita durante a gravação pode ter guardado o estado antigo. Pedido recusado não mexe no cache.
    if (session) {
      cachedResponseData = null;
      cachedResponseAt = 0;
    }
  }
}
