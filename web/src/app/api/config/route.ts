import { NextResponse } from "next/server";
import { parseConfig, type AppConfig } from "@/lib/config";
import { withAuditActor } from "@/server/auth/actor-context";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { AuthError } from "@/server/auth/session";
import { validateConfig } from "@/lib/validate-config";
import { loadConfig, RevisionConflict, saveConfig } from "@/server/config";
import { validateGoals } from "@/lib/validate-goals";
import { loadTeam } from "@/server/auth/team";
import { invalidateCrmReadCache } from "@/server/crm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ADMIN_KEYS: (keyof AppConfig)[] = ["stageRules", "activityRules", "goals", "proposalStandard", "remindersEnabled", "weeklyReportEnabled", "carteira"];

/** Grava uma parte da configuração. Regras e metas: só administrador. Lembrete: cada pessoa liga ou desliga o seu. */
export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    const body = (await request.json()) as { key?: string; value?: unknown; enabled?: unknown; revision?: unknown };
    return await withAuditActor(session, async () => {
      if (body.key === "reminder") {
        if (typeof body.enabled !== "boolean") throw new Error("Opção inválida.");
        const current = await loadConfig(true);
        const off = new Set(current.remindersOff);
        if (body.enabled === false) off.add(session.userId);
        else off.delete(session.userId);
        await saveConfig("remindersOff", [...off], current.revisions?.remindersOff ?? null);
      } else {
        const key = body.key as keyof AppConfig;
        if (!ADMIN_KEYS.includes(key)) throw new Error("Configuração desconhecida.");
        if (!session.isAdmin && session.role !== "admin") {
          const denied = new AuthError("Só o administrador altera esta configuração.");
          denied.status = 403;
          throw denied;
        }
        if (key === "goals") {
          const error = validateGoals(body.value, (await loadTeam(true)).filter(member => member.ativo));
          if (error) return NextResponse.json({ error }, { status: 400 });
        }
        const validation = validateConfig(key, body.value);
        if (validation) throw new Error(validation);
        if (body.revision !== null && (typeof body.revision !== "string" || !Number.isFinite(Date.parse(body.revision)))) throw new RevisionConflict();
        const parsed = parseConfig({ [key]: body.value });
        await saveConfig(key, parsed[key], body.revision);
      }
      invalidateCrmReadCache();
      return NextResponse.json({ ok: true, config: await loadConfig(true) });
    });
  } catch (e) {
    if (e instanceof RevisionConflict) return NextResponse.json({ error: e.message }, { status: 409 });
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível salvar a configuração." }, { status: 400 });
  }
}
