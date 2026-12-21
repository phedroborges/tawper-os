import { auditHeaders } from "@/server/audit-context";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let admin: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase admin: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  }
  if (!admin) {
    admin = createClient(url, key, {
      global: {
        fetch: (input, init) => {
          const target = new URL(input instanceof Request ? input.url : String(input));
          if (target.origin !== new URL(url).origin || !target.pathname.includes("/rest/v1/")) return fetch(input, init);
          const req = input instanceof Request ? input : undefined;
          return fetch(input, { ...init, headers: auditHeaders(init?.method ?? req?.method, init?.headers ?? req?.headers) });
        },
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

export const TAWPER_ORG_ID = "00000000-0000-4000-8000-000000000001";
