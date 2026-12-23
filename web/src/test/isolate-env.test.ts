import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isolateEnv } from "./isolate-env";

const SRC = join(__dirname, "..");
const LIVE = "/x/src/server/crm.integration.test.ts";

describe("ambiente dos testes", () => {
  it("apaga toda variável que o código do app lê", () => {
    const names = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.ts$/.test(file))
      .flatMap((file) => [...readFileSync(join(SRC, file), "utf8").matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((match) => match[1]))
      .filter((name) => !["NODE_ENV", "NEXT_RUNTIME"].includes(name));
    expect(names).toContain("DATABASE_URL");
    const env = Object.fromEntries(names.map((name) => [name, "x"]));
    isolateEnv(env);
    // Se falhar, inclua o prefixo da variável nova em isolate-env.ts.
    expect(Object.keys(env)).toEqual([]);
  });

  it("preserva as chaves dos testes opcionais e o resto do sistema", () => {
    const env = { TAWPER_QA_SOCKET: "s", TAWPER_TEST_LIVE_READS: "1", TAWPER_TEST_DATABASE_URL: "u", AGENT_BATTERY: "1", BATTERY_ENV_DIR: "d", PATH: "p" };
    const copy = { ...env };
    isolateEnv(copy);
    expect(copy).toEqual(env);
  });

  it("só a leitura ao vivo, quando ligada, recebe o Supabase", () => {
    const real = { NEXT_PUBLIC_SUPABASE_URL: "u", SUPABASE_SERVICE_ROLE_KEY: "k", DATABASE_URL: "d" };
    const names = (env: Record<string, string | undefined>, path: string) => { isolateEnv(env, path); return Object.keys(env).sort(); };
    expect(names({ ...real, TAWPER_TEST_LIVE_READS: "1" }, LIVE)).toEqual(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "TAWPER_TEST_LIVE_READS"]);
    expect(names({ ...real }, LIVE)).toEqual([]);
    expect(names({ ...real, TAWPER_TEST_LIVE_READS: "1" }, "/x/src/server/crm.test.ts")).toEqual(["TAWPER_TEST_LIVE_READS"]);
  });
});
