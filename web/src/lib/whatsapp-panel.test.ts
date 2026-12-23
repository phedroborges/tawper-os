import { describe, expect, it } from "vitest";
import { cleanTags, filterPanel, isAiPaused, MAX_TAGS, type PanelFilter, type PanelRow } from "./whatsapp-panel";

const row = (over: Partial<PanelRow>): PanelRow => ({ peer: "5517999990000", kind: "cliente", name: "", subtitle: "", tags: [], unread: 0, ownerId: null, ...over });
const rows = [
  row({ peer: "5517999990001", kind: "equipe", name: "Murilo", unread: 2 }),
  row({ peer: "5517999990002", name: "João", subtitle: "Usina São José", tags: ["Orçamento"], ownerId: "eu" }),
  row({ peer: "5517999990003", name: "Ana", ownerId: "outro" }),
];
const base: PanelFilter = { view: "todas", owner: "", tag: "", query: "" };
const names = (over: Partial<PanelFilter>) => filterPanel(rows, { ...base, ...over }, "eu").visible.map((r) => r.name);

describe("painel Conversas", () => {
  it("separa equipe, clientes e não lidas, com as contagens", () => {
    expect(filterPanel(rows, base, "eu").counts).toEqual({ todas: 3, equipe: 1, clientes: 2, naolidas: 1 });
    expect(names({ view: "equipe" })).toEqual(["Murilo"]);
    expect(names({ view: "clientes" })).toEqual(["João", "Ana"]);
    expect(names({ view: "naolidas" })).toEqual(["Murilo"]);
  });

  it("filtra por responsável, tag e busca sem acento", () => {
    expect(names({ owner: "minhas" })).toEqual(["João"]);
    expect(names({ owner: "fila" })).toEqual(["Murilo"]);
    expect(names({ tag: "Orçamento" })).toEqual(["João"]);
    expect(names({ query: "sao jose" })).toEqual(["João"]);
    expect(names({ query: "99999-0003" })).toEqual(["Ana"]);
  });

  it("limpa tags repetidas, vazias e em excesso", () => {
    expect(cleanTags([" Urgente ", "urgente", "", "Pós  venda"])).toEqual(["Urgente", "Pós venda"]);
    expect(cleanTags(Array.from({ length: 40 }, (_, i) => `t${i}`))).toHaveLength(MAX_TAGS);
  });

  it("a pausa da IA vence sozinha", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    expect(isAiPaused({ aiPausedUntil: "2026-12-23T12:01:00Z" }, now)).toBe(true);
    expect(isAiPaused({ aiPausedUntil: "2026-12-23T11:59:00Z" }, now)).toBe(false);
    expect(isAiPaused(null, now)).toBe(false);
  });
});
