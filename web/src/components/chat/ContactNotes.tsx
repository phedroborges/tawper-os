"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/dates";
import { reportError } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn, normalize } from "@/lib/utils";
import { cleanTags, MAX_NOTES, MAX_TAG_LENGTH, MAX_TAGS, SUGGESTED_TAGS } from "@/lib/whatsapp-panel";
import type { LiveContact } from "@/server/integrations/stevo-proof/contacts";

const TAG_TONES = ["bg-ai-soft text-ai", "bg-ok-soft text-ok", "bg-soft text-navy-3", "bg-warn-soft text-warn"];

/** Cor estável por tag; as de alerta ficam sempre em vermelho. */
function tagTone(tag: string) {
  const key = normalize(tag);
  if (key === "urgente" || key === "reclamacao") return "bg-brand-soft text-brand";
  return TAG_TONES[[...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TAG_TONES.length];
}

export function TagChip({ tag, onRemove }: { tag: string; onRemove?: () => void }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-[4px] px-1.5 text-[11px] leading-[18px] font-medium", tagTone(tag))}>
      <span className="truncate">{tag}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Tirar a tag ${tag}`} className="opacity-60 hover:opacity-100">
          <X size={11} />
        </button>
      )}
    </span>
  );
}

/** Tags e observações internas do número aberto. Quem está do outro lado não vê nada disto. */
export function ContactNotes({ contact, knownTags, onSave }: { contact?: LiveContact; knownTags: string[]; onSave: (patch: { tags?: string[]; notes?: string }) => Promise<void> }) {
  const toast = useUI((s) => s.toast);
  const tags = contact?.tags ?? [];
  const saved = contact?.notes ?? "";
  const [draftTag, setDraftTag] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const notes = draft ?? saved;
  const options = cleanTags([...SUGGESTED_TAGS, ...knownTags].filter((tag) => !tags.some((own) => normalize(own) === normalize(tag))));

  const save = async (patch: { tags?: string[]; notes?: string }, failed: string) => {
    setBusy(true);
    try {
      await onSave(patch);
      return true;
    } catch (error) {
      reportError(error, failed);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const saveTags = async (next: string[]) => {
    if (await save({ tags: cleanTags(next) }, "Não foi possível salvar a tag")) setDraftTag("");
  };
  const saveNotes = async () => {
    if (!(await save({ notes }, "Não foi possível salvar a observação"))) return;
    setDraft(null);
    toast("Observação salva");
  };

  return (
    <section className="rounded-[8px] border border-line bg-white">
      <h3 className="label border-b border-line/70 px-3 py-2">Tags e observações</h3>
      <div className="space-y-2.5 p-3">
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <TagChip key={tag} tag={tag} onRemove={busy ? undefined : () => void saveTags(tags.filter((own) => own !== tag))} />
            ))}
          </div>
        )}
        {tags.length < MAX_TAGS && (
          <>
            <div className="flex flex-wrap gap-1">
              {options.slice(0, 8).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  disabled={busy}
                  onClick={() => void saveTags([...tags, tag])}
                  className="inline-flex items-center gap-0.5 rounded-[4px] border border-dashed border-line px-1.5 text-[11px] leading-[18px] text-muted hover:border-navy-3 hover:text-ink disabled:opacity-50"
                >
                  <Plus size={10} /> {tag}
                </button>
              ))}
            </div>
            <form
              className="flex gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (draftTag.trim()) void saveTags([...tags, draftTag]);
              }}
            >
              <input
                value={draftTag}
                onChange={(event) => setDraftTag(event.target.value)}
                maxLength={MAX_TAG_LENGTH}
                placeholder="Criar outra tag"
                aria-label="Criar outra tag"
                className="h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-white px-2.5 text-[12.5px] text-ink outline-none focus:border-navy-3"
              />
              <Button type="submit" size="xs" variant="outline" disabled={busy || !draftTag.trim()}>
                Adicionar
              </Button>
            </form>
          </>
        )}
        <textarea
          value={notes}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={MAX_NOTES}
          placeholder="Observação interna: só a gestão vê."
          aria-label="Observação interna"
          className="min-h-16 w-full rounded-[6px] border border-line bg-white px-2.5 py-2 text-[12.5px] text-ink outline-none focus:border-navy-3"
        />
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted">{contact?.notesAt ? `${contact.notesBy || "Gestão"} · ${fmtDateTime(contact.notesAt)}` : ""}</span>
          {notes !== saved && (
            <Button size="xs" variant="primary" disabled={busy} onClick={() => void saveNotes()}>
              {busy ? "Salvando…" : "Salvar observação"}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
