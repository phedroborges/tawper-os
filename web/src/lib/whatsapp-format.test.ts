import { describe, expect, it } from "vitest";
import { parseInline, parseWhatsApp, plainWhatsApp } from "./whatsapp-format";

const bold = (...children: unknown[]) => ({ type: "bold", children });

describe("formatação do WhatsApp", () => {
  it("negrito, itálico, riscado e código, inclusive um dentro do outro", () => {
    expect(parseInline("*Vera*: 0 de 9")).toEqual([bold("Vera"), ": 0 de 9"]);
    expect(parseInline("(*a*) _b_ ~c~ `d*e*`")).toEqual(["(", bold("a"), ") ", { type: "italic", children: ["b"] }, " ", { type: "strike", children: ["c"] }, " ", { type: "code", text: "d*e*" }]);
    expect(parseInline("*muito _bom_*")).toEqual([bold("muito ", { type: "italic", children: ["bom"] })]);
  });

  it("símbolo solto ou no meio da palavra fica como está", () => {
    for (const text of ["3 * 4 * 5", "nome_do_arquivo", "a*b*c", "*sem fim", "* a*", "**", "R$ 5*", "2*3*4", "`"]) expect(parseInline(text)).toEqual([text]);
  });

  it("não é Markdown: # e [texto](link) não viram título nem link com texto", () => {
    expect(parseInline("# Título")).toEqual(["# Título"]);
    expect(parseInline("[ver](https://exemplo.com)")).toEqual(["[ver](", { type: "link", text: "https://exemplo.com", href: "https://exemplo.com" }, ")"]);
  });

  it("link com sublinhado não quebra, e só abre http ou https", () => {
    expect(parseInline("Ver: https://exemplo.com/a_b_c?x=1.")).toEqual(["Ver: ", { type: "link", text: "https://exemplo.com/a_b_c?x=1", href: "https://exemplo.com/a_b_c?x=1" }, "."]);
    expect(parseInline("www.exemplo.com")).toEqual([{ type: "link", text: "www.exemplo.com", href: "https://www.exemplo.com" }]);
    expect(parseInline("javascript:alert(1)")).toEqual(["javascript:alert(1)"]);
  });

  it("negrito não atravessa a linha; lista, número, citação e bloco", () => {
    expect(parseWhatsApp("*a\nb*").map((b) => b.type)).toEqual(["text", "text"]);
    expect(parseWhatsApp("- um\n* dois\n1. três\n> quatro\n\n*cinco*").map((b) => b.type)).toEqual(["bullet", "bullet", "number", "quote", "text", "text"]);
    expect(parseWhatsApp("antes\n```x *y*\nz```\ndepois")).toEqual([{ type: "text", children: ["antes"] }, { type: "pre", text: "x *y*\nz" }, { type: "text", children: ["depois"] }]);
  });

  it("a prévia da lista sai sem símbolos", () => {
    expect(plainWhatsApp("*Relatório da semana* (14/12)\nEquipe: _57_\n- item")).toBe("Relatório da semana (14/12) Equipe: 57 • item");
  });
});
