import "server-only";

import { EMPTY_CONFIG, parseConfig, type AppConfig } from "@/lib/config";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";

// shortcut: a configuração mora em reference_options (list_key = 'config', value = chave, label = JSON),
// a tabela de configuração da organização que já existe. Passar para tabela própria se ganhar histórico ou crescer.
const LIST_KEY = "config";
const KEYS: (keyof AppConfig)[] = ["stageRules", "activityRules", "goals", "remindersOff", "remindersEnabled", "weeklyReportEnabled", "carteira", "proposalStandard"];

const TTL_MS = 5_000;
let cache: { at: number; config: AppConfig } | null = null;

export async function loadConfig(fresh = false): Promise<AppConfig> {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.config;
  const rows = await getSupabaseAdmin().from("reference_options").select("value, label, updated_at").eq("organization_id", TAWPER_ORG_ID).eq("list_key", LIST_KEY);
  if (rows.error) throw new Error(rows.error.message);
  const raw: Partial<Record<keyof AppConfig, unknown>> = {};
  for (const row of rows.data ?? []) {
    try {
      raw[row.value as keyof AppConfig] = JSON.parse(String(row.label));
    } catch {
      /* linha ilegível: vale o padrão */
    }
  }
  const config = parseConfig(raw);
  config.revisions = Object.fromEntries((rows.data ?? []).map(r => [r.value, r.updated_at]));
  cache = { at: Date.now(), config };
  return config;
}

/** Nunca derruba a leitura do CRM por causa da configuração. */
export async function loadConfigSafe(): Promise<AppConfig> {
  return loadConfig().catch(() => EMPTY_CONFIG);
}

export class RevisionConflict extends Error {
  constructor() { super("Outra sessão alterou esta configuração. Suas edições foram preservadas. Confira a versão atual antes de salvar novamente."); }
}

/** Inserção exclusiva na primeira edição. Nas seguintes a própria escrita verifica a versão. */
export async function saveConfig<K extends keyof AppConfig>(key: K, value: AppConfig[K], revision: string | null) {
  if (!KEYS.includes(key)) throw new Error("Configuração desconhecida.");
  const table = getSupabaseAdmin().from("reference_options");
  const changes = { label: JSON.stringify(value), is_active: false };
  const op = revision === null
    ? table.insert({ organization_id: TAWPER_ORG_ID, list_key: LIST_KEY, value: key, ...changes })
    : table.update(changes).eq("organization_id", TAWPER_ORG_ID).eq("list_key", LIST_KEY).eq("value", key).eq("updated_at", revision);
  const saved = await op.select("updated_at").maybeSingle();
  cache = null;
  if (saved.error?.code === "23505" || (!saved.error && !saved.data)) throw new RevisionConflict();
  if (saved.error) throw new Error("Não foi possível salvar a configuração.");
}
