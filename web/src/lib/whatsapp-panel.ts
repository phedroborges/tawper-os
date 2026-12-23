import { formatWhatsApp } from "./br-ids";
import { normalize } from "./utils";

/** Regras do painel Conversas que a tela e o servidor compartilham. */

/** Autor gravado nas mensagens que o agente envia, para a conversa mostrar quem falou. */
export const AGENT_AUTHOR = { id: "ia", name: "IA Tawper" };

/** Quanto tempo a IA fica quieta depois que uma pessoa assume ou escreve. Expira sozinha para ninguém esquecer a IA parada. */
export const AI_PAUSE_MS = 2 * 60 * 60 * 1000;

export const SUGGESTED_TAGS = ["Urgente", "Orçamento", "Reclamação", "Treinar vendedor"];
export const MAX_TAGS = 12;
export const MAX_TAG_LENGTH = 30;
export const MAX_NOTES = 4000;

/** Tags sem espaço sobrando e sem repetição ("urgente" e "Urgente" são a mesma). */
export function cleanTags(tags: readonly string[]): string[] {
  const unique = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH);
    if (tag && !unique.has(normalize(tag))) unique.set(normalize(tag), tag);
  }
  return [...unique.values()].slice(0, MAX_TAGS);
}

export function isAiPaused(contact: { aiPausedUntil: string | null } | null | undefined, now = Date.now()) {
  return Boolean(contact?.aiPausedUntil && new Date(contact.aiPausedUntil).getTime() > now);
}

export type PanelRow = {
  peer: string;
  /** "equipe" = pessoa do Tawper falando com a IA; o resto é cliente, com ou sem cadastro. */
  kind: "equipe" | "cliente";
  name: string;
  subtitle: string;
  tags: string[];
  unread: number;
  ownerId: string | null;
};

export type PanelView = "todas" | "equipe" | "clientes" | "naolidas";
export type PanelFilter = { view: PanelView; owner: "" | "minhas" | "fila"; tag: string; query: string };

function inView(row: PanelRow, view: PanelView) {
  if (view === "equipe") return row.kind === "equipe";
  if (view === "clientes") return row.kind === "cliente";
  return view === "todas" || row.unread > 0;
}

export function filterPanel<T extends PanelRow>(rows: T[], filter: PanelFilter, agentId: string) {
  const counts = Object.fromEntries((["todas", "equipe", "clientes", "naolidas"] as const).map((view) => [view, rows.filter((row) => inView(row, view)).length])) as Record<PanelView, number>;
  const q = normalize(filter.query);
  const visible = rows.filter(
    (row) =>
      inView(row, filter.view) &&
      (filter.owner !== "minhas" || row.ownerId === agentId) &&
      (filter.owner !== "fila" || !row.ownerId) &&
      (!filter.tag || row.tags.includes(filter.tag)) &&
      (!q || normalize(`${row.name} ${row.subtitle} ${formatWhatsApp(row.peer)} ${row.peer} ${row.tags.join(" ")}`).includes(q)),
  );
  return { counts, visible };
}
