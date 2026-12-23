// Formatação do WhatsApp (não é Markdown): *negrito*, _itálico_, ~riscado~, `código`, ```bloco```, "- item", "* item", "1. item", "> citação" e link.
// Como no aplicativo, o símbolo só vale colado no texto e fora do meio de palavra: "3 * 4 * 5" e "nome_do_arquivo" ficam como estão.

export type WaMark = "bold" | "italic" | "strike";
export type WaInline = string | { type: WaMark; children: WaInline[] } | { type: "code"; text: string } | { type: "link"; text: string; href: string };
export type WaBlock = { type: "text"; children: WaInline[] } | { type: "bullet" | "quote"; children: WaInline[] } | { type: "number"; label: string; children: WaInline[] } | { type: "pre"; text: string };

const MARKS: Record<string, WaMark> = { "*": "bold", "_": "italic", "~": "strike" };
const WORD = /[\p{L}\p{N}]/u;
const LINK = /(?:https?:\/\/|www\.)[^\s<>]+/iy;

/** Onde fecha o símbolo aberto em `start`, ou -1. Fecha colado no texto e antes de algo que não seja letra ou número. */
function closing(text: string, start: number) {
  const mark = text[start]!;
  if (WORD.test(text[start - 1] ?? "") || /\s/.test(text[start + 1] ?? " ") || text[start + 1] === mark) return -1;
  for (let end = text.indexOf(mark, start + 2); end > 0; end = text.indexOf(mark, end + 1)) {
    if (!/\s/.test(text[end - 1]!) && !WORD.test(text[end + 1] ?? "")) return end;
  }
  return -1;
}

export function parseInline(text: string): WaInline[] {
  const out: WaInline[] = [];
  let plain = "";
  const push = (node: WaInline) => {
    if (plain) out.push(plain);
    plain = "";
    out.push(node);
  };
  for (let i = 0; i < text.length; ) {
    const char = text[i]!;
    if ((char === "h" || char === "H" || char === "w" || char === "W") && !WORD.test(text[i - 1] ?? "")) {
      LINK.lastIndex = i;
      // Pontuação e símbolo de formatação no fim não fazem parte do endereço.
      const url = LINK.exec(text)?.[0].replace(/[.,;:!?)\]"'*_~]+$/, "");
      if (url && url.length > 8) {
        push({ type: "link", text: url, href: /^http/i.test(url) ? url : `https://${url}` });
        i += url.length;
        continue;
      }
    }
    if (char === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        push({ type: "code", text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    const end = MARKS[char] ? closing(text, i) : -1;
    if (end > 0) {
      push({ type: MARKS[char]!, children: parseInline(text.slice(i + 1, end)) });
      i = end + 1;
      continue;
    }
    plain += char;
    i += 1;
  }
  if (plain) out.push(plain);
  return out;
}

/** Uma entrada por linha; o bloco entre ``` pode ter várias. */
export function parseWhatsApp(text: string): WaBlock[] {
  return text.split(/```([\s\S]+?)```/).flatMap((part, i, all): WaBlock[] => {
    if (i % 2) return [{ type: "pre", text: part.replace(/^\n|\n$/g, "") }];
    // A quebra encostada no bloco não vira linha em branco a mais.
    const body = part.replace(i > 0 ? /^\n/ : /(?!)/, "").replace(i < all.length - 1 ? /\n$/ : /(?!)/, "");
    if (!body && all.length > 1) return [];
    return body.split("\n").map((line): WaBlock => {
      const item = /^\s*[-*]\s+(\S.*)$/.exec(line);
      if (item) return { type: "bullet", children: parseInline(item[1]!) };
      const number = /^\s*(\d{1,3}\.)\s+(\S.*)$/.exec(line);
      if (number) return { type: "number", label: number[1]!, children: parseInline(number[2]!) };
      const quote = /^>\s+(\S.*)$/.exec(line);
      if (quote) return { type: "quote", children: parseInline(quote[1]!) };
      return { type: "text", children: parseInline(line) };
    });
  });
}

const inlineText = (nodes: WaInline[]): string => nodes.map((n) => (typeof n === "string" ? n : "children" in n ? inlineText(n.children) : n.text)).join("");

/** O texto sem os símbolos, em uma linha só: para a prévia na lista de conversas. */
export function plainWhatsApp(text: string) {
  return parseWhatsApp(text)
    .map((b) => (b.type === "pre" ? b.text : b.type === "number" ? `${b.label} ${inlineText(b.children)}` : b.type === "bullet" ? `• ${inlineText(b.children)}` : inlineText(b.children)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
