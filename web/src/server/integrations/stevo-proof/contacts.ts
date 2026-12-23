import "server-only";

import { canonicalWhatsApp } from "@/lib/br-ids";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { AI_PAUSE_MS, isAiPaused } from "@/lib/whatsapp-panel";
import { findWhatsAppAgentIdentity } from "@/server/ai/whatsapp/config";
import { supabaseOn } from "@/server/auth/team";

/** O que a gestão anotou sobre um número de WhatsApp (migration 0037). Sobrevive a apagar a conversa. */
export type LiveContact = {
  peer: string;
  tags: string[];
  notes: string;
  notesBy: string;
  notesAt: string | null;
  aiPausedUntil: string | null;
  aiPausedBy: string;
};

type Row = { peer: string; tags: string[]; notes: string; notes_by: string; notes_at: string | null; ai_paused_until: string | null; ai_paused_by: string };

const COLUMNS = "peer, tags, notes, notes_by, notes_at, ai_paused_until, ai_paused_by";
const table = () => getSupabaseAdmin().from("whatsapp_live_contacts");

function fromRow(row: Row): LiveContact {
  return { peer: row.peer, tags: row.tags, notes: row.notes, notesBy: row.notes_by, notesAt: row.notes_at, aiPausedUntil: row.ai_paused_until, aiPausedBy: row.ai_paused_by };
}

export async function listLiveContacts(): Promise<LiveContact[]> {
  if (!supabaseOn()) return [];
  const { data, error } = await table().select(COLUMNS).order("updated_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return (data as Row[]).map(fromRow);
}

/** Grava só os campos informados e devolve como ficou. */
export async function saveLiveContact(peer: string, patch: Partial<Omit<Row, "peer">>): Promise<LiveContact> {
  const { data, error } = await table()
    .upsert({ peer: canonicalWhatsApp(peer), ...patch, updated_at: new Date().toISOString() }, { onConflict: "peer" })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return fromRow(data as Row);
}

/** Uma pessoa assumiu ou escreveu: a IA para de responder este número por um tempo. Só vale para quem fala com a IA (a equipe). */
export async function pauseAgent(peer: string, by: string) {
  if (!supabaseOn() || !(await findWhatsAppAgentIdentity(peer))) return;
  await saveLiveContact(peer, { ai_paused_until: new Date(Date.now() + AI_PAUSE_MS).toISOString(), ai_paused_by: by });
}

export async function resumeAgent(peer: string) {
  return saveLiveContact(peer, { ai_paused_until: null, ai_paused_by: "" });
}

export async function agentPaused(peer: string) {
  if (!supabaseOn()) return false;
  const { data, error } = await table().select("ai_paused_until").eq("peer", canonicalWhatsApp(peer)).maybeSingle();
  if (error) throw new Error(error.message);
  return isAiPaused(data && { aiPausedUntil: data.ai_paused_until as string | null });
}
