import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { applyAuditActorHeaders } from "@/server/auth/actor-context";

let admin: SupabaseClient | null = null;

function actorAwareFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, applyAuditActorHeaders(input, init));
}

export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase admin: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  }
  if (!admin) {
    admin = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: actorAwareFetch },
    });
  }
  return admin;
}

export const TAWPER_ORG_ID = "00000000-0000-4000-8000-000000000001";
