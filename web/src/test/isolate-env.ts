/** Variáveis que ligam testes opcionais; nenhuma aponta para serviço real por si só. */
const OPT_IN = new Set(["TAWPER_QA_SOCKET", "TAWPER_TEST_LIVE_READS", "TAWPER_TEST_DATABASE_URL", "AGENT_BATTERY"]);

/** Tudo o que o app lê para achar banco, WhatsApp, IA e mapas, mais o que as bibliotecas leem sozinhas (PG*, VERCEL_*). */
const APP = /^(TAWPER_|STEVO_|OPENAI_|AI_|AGENT_|NEXT_PUBLIC_|SUPABASE_|GOOGLE_|DATABASE_|POSTGRES|PG|VERCEL_|APP_PUBLIC_URL$)/;

/**
 * Apaga do ambiente a configuração do app herdada do shell. Cada teste define o que precisa.
 * Só o teste de leitura ao vivo, quando ligado, fica com o acesso ao Supabase.
 */
export function isolateEnv(env: Record<string, string | undefined>, testPath = "") {
  const liveReads = env.TAWPER_TEST_LIVE_READS && testPath.endsWith("/src/server/crm.integration.test.ts");
  const keep = new Set([...OPT_IN, ...(liveReads ? ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] : [])]);
  for (const name of Object.keys(env)) if (APP.test(name) && !keep.has(name)) delete env[name];
}
