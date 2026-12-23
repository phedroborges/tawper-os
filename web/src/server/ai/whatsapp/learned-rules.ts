import "server-only";

import { DEFAULT_LEARNED_RULES, type LearnedRule } from "@/lib/ia-sessions";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { supabaseOn } from "@/server/auth/team";
import { isUuid } from "@/server/uuid";

const SETTING_KEY = "whatsapp_ia_learned_rules";

const memoryStore: { rules: LearnedRule[]; loadedAt: number } = {
  rules: [...DEFAULT_LEARNED_RULES],
  loadedAt: 0,
};

/**
 * Lê a versão mais recente do banco. Falha de leitura vira erro: cada gravação troca a lista inteira,
 * e partir da cópia em memória (vazia logo após reiniciar) apagaria as regras já salvas.
 */
export async function readLearnedRules(): Promise<LearnedRule[]> {
  if (supabaseOn()) {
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

    if (res.error) throw new Error(`Não foi possível ler as regras aprendidas: ${res.error.message}`);
    const saved = (res.data?.[0]?.metadata as { rules?: LearnedRule[] } | null | undefined)?.rules;
    if (Array.isArray(saved)) memoryStore.rules = saved;
  }

  memoryStore.loadedAt = Date.now();
  return memoryStore.rules;
}

/**
 * Regras para mostrar na tela e injetar no prompt, com cache curto (20s) para não custar latência ao agente.
 * Se o banco não responder, vale a cópia em memória. Para gravar, parta de readLearnedRules.
 */
export async function loadLearnedRules(): Promise<LearnedRule[]> {
  if (memoryStore.loadedAt > 0 && Date.now() - memoryStore.loadedAt < 20_000) return memoryStore.rules;
  try {
    return await readLearnedRules();
  } catch (error) {
    console.warn("[ia]", error instanceof Error ? error.message : error);
    memoryStore.loadedAt = Date.now();
    return memoryStore.rules;
  }
}

export async function saveLearnedRules(rules: LearnedRule[], actorProfileId?: string): Promise<LearnedRule[]> {
  if (supabaseOn()) {
    const db = getSupabaseAdmin();
    const ativas = rules.filter((r) => r.active).length;
    const { error } = await db.from("audit_events").insert({
      organization_id: TAWPER_ORG_ID,
      actor_id: isUuid(actorProfileId) ? actorProfileId : null,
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
  const current = await readLearnedRules();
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
  const rules = await loadLearnedRules();
  return rules.filter((r) => r.active && r.rule.trim().length > 0).map((r) => r.rule.trim());
}
