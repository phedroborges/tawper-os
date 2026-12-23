import "server-only";

import postgres, { type Sql } from "postgres";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ActorTxOptions = {
  /** Origem gravada em `app.crm_begin`. Padrão: `"user"`. */
  origin?: "user" | "ai" | "system";
  /** Marca a transação como somente leitura no PostgreSQL. */
  readOnly?: boolean;
  /**
   * Força execução sob `ROLE authenticated` + claims JWT (exercita RLS do banco).
   * Por padrão segue `process.env.TAWPER_ENFORCE_DB_RLS === "true"` para rollout seguro após a migration 0036.
   */
  enforceRls?: boolean;
  /** Cliente PostgreSQL já aberto (usado em testes com PostgreSQL local efêmero). */
  sql?: Sql;
};

export function dbRlsEnabled(explicit?: boolean): boolean {
  if (typeof explicit === "boolean") return explicit;
  return process.env.TAWPER_ENFORCE_DB_RLS === "true";
}

function openConnection(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente: banco transacional indisponível.");
  return postgres(url, { max: 1, ssl: "require", connect_timeout: 8 });
}

/**
 * Executa uma transação PostgreSQL com contexto explícito de autoria (`app.crm_begin`)
 * e, quando `enforceRls` estiver ativo, alterna a transação para `ROLE authenticated`
 * com `request.jwt.claim.sub = actorId` para que todas as policies RLS atuem como
 * segunda linha de defesa no banco.
 */
export async function withActorTx<T>(
  actorId: string,
  fn: (tx: Sql) => Promise<T>,
  opts: ActorTxOptions = {},
): Promise<T> {
  if (!UUID_RE.test(actorId)) {
    throw new Error("Identificador de autor inválido para transação.");
  }
  const external = opts.sql;
  const client = external ?? openConnection();
  const origin = opts.origin ?? "user";
  const useRls = dbRlsEnabled(opts.enforceRls);

  try {
    return (await client.begin(async (tx) => {
      if (opts.readOnly) {
        await tx.unsafe("set transaction read only");
      }
      await tx`select app.crm_begin(${actorId}::uuid, ${origin})`;
      if (useRls) {
        await tx`select set_config('request.jwt.claim.sub', ${actorId}, true)`;
        await tx`select set_config('request.jwt.claim.role', 'authenticated', true)`;
        await tx.unsafe("set local role authenticated");
      }
      return fn(tx as unknown as Sql);
    })) as T;
  } finally {
    if (!external) {
      await client.end({ timeout: 5 });
    }
  }
}
