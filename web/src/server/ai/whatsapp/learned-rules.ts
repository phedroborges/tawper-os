import "server-only";

import { DEFAULT_LEARNED_RULES, type LearnedRule } from "@/lib/ia-sessions";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { supabaseOn } from "@/server/auth/team";

const SETTING_KEY = "whatsapp_ia_learned_rules";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const memoryStore: { rules: LearnedRule[]; loadedAt: number } = {
  rules: [...DEFAULT_LEARNED_RULES],
  loadedAt: 0,
};

/**
 * Carrega as Regras Aprendidas (do banco, em audit_events, ou do padrão em memória).
 * Usa cache curto (20s) para que o agente do WhatsApp injete as regras ativas sem custo de latência.
 */
export async function loadLearnedRules(forceRefresh = false): Promise<LearnedRule[]> {
  const now = Date.now();
  if (!forceRefresh && memoryStore.loadedAt > 0 && now - memoryStore.loadedAt < 20_000) {
    return memoryStore.rules;
  }

  if (!supabaseOn()) {
    memoryStore.loadedAt = now;
    return memoryStore.rules;
  }

  try {
    const db = getSupabaseAdmin();
    // Cada gravação é um evento novo (audit_events só aceita inclusão); vale o mais recente.
    const res = await db
      .from("audit_events")
      .select("id, occurred_at, metadata")
      .eq("organization_id", TAWPER_ORG_ID)
      .eq("entity_type", "ai_agent")
      .eq("field", SETTING_KEY)
      .order("occurred_at", { ascending: false })
      .limit(1);

    if (res.error) console.warn("[ia] não leu as regras aprendidas", res.error.message);
    if (!res.error && res.data && res.data.length > 0) {
      const meta = res.data[0].metadata as { rules?: LearnedRule[] } | null;
      if (meta && Array.isArray(meta.rules)) {
        memoryStore.rules = meta.rules;
        memoryStore.loadedAt = now;
        return memoryStore.rules;
      }
    }
  } catch {
    // Mantém regras em memória se a tabela não responder
  }

  memoryStore.loadedAt = now;
  return memoryStore.rules;
}

export async function saveLearnedRules(rules: LearnedRule[], actorProfileId?: string): Promise<LearnedRule[]> {
  if (supabaseOn()) {
    const db = getSupabaseAdmin();
    const ativas = rules.filter((r) => r.active).length;
    const { error } = await db.from("audit_events").insert({
      organization_id: TAWPER_ORG_ID,
      actor_id: actorProfileId && UUID.test(actorProfileId) ? actorProfileId : null,
      actor_type: actorProfileId ? "user" : "ai",
      entity_type: "ai_agent",
      entity_id: TAWPER_ORG_ID,
      field: SETTING_KEY,
      new_value: `Regras aprendidas da IA atualizadas (${ativas} ativas)`,
      metadata: { rules },
    });
    // Recusado pelo banco: a memória fica como estava, para a tela e o prompt não mostrarem regra que não foi gravada.
    if (error) throw new Error(`Não foi possível gravar as regras aprendidas: ${error.message}`);
  }

  memoryStore.rules = rules;
  memoryStore.loadedAt = Date.now();

  return memoryStore.rules;
}

export async function appendLearnedRule(
  entry: Omit<LearnedRule, "id" | "createdAt">,
  actorProfileId?: string,
): Promise<LearnedRule> {
  const current = await loadLearnedRules(true);
  const normalizedNew = entry.rule.trim().toLowerCase();
  const existing = current.find((r) => r.rule.trim().toLowerCase() === normalizedNew);
  if (existing) return existing;

  const created: LearnedRule = {
    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  const next = [created, ...current].slice(0, 40);
  await saveLearnedRules(next, actorProfileId);
  return created;
}

/** Retorna apenas os textos das regras ativas prontas para injetar no prompt do Agente de WhatsApp. */
export async function activeLearnedRulesForPrompt(): Promise<string[]> {
  const rules = await loadLearnedRules(false);
  return rules.filter((r) => r.active && r.rule.trim().length > 0).map((r) => r.rule.trim());
}
