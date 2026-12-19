import "server-only";
import { inflateRawSync } from "node:zlib";

// Leitor mínimo de .xlsx (só texto e número) para a importação de vendas. Sem dependência nova:
// o .xlsx é um zip com XML dentro; aqui se lê o diretório do zip, se descompacta a aba pedida e as strings compartilhadas.

function zipEntries(buf: Buffer) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("O arquivo não é uma planilha .xlsx válida.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, { method: number; size: number; offset: number }>();
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    entries.set(buf.toString("utf8", p + 46, p + 46 + nameLen), { method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return (name: string): string | null => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    const data = buf.subarray(start, start + e.size);
    return (e.method === 8 ? inflateRawSync(data) : data).toString("utf8");
  };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? _,
  );
}
function texts(xml: string) {
  return [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join("");
}
function colIndex(ref: string) {
  const letters = ref.replace(/[^A-Z]/gi, "").toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Nomes das abas, na ordem da planilha. */
export function xlsxSheetNames(buf: Buffer): string[] {
  const read = zipEntries(buf);
  const wb = read("xl/workbook.xml") ?? "";
  return [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => decode(m[1]));
}

/** Linhas de uma aba como texto (célula vazia = ""). `sheet` pelo nome; sem ele, a primeira aba. */
export function readXlsxSheet(buf: Buffer, sheet?: string): string[][] {
  const read = zipEntries(buf);
  const wb = read("xl/workbook.xml");
  const rels = read("xl/_rels/workbook.xml.rels");
  if (!wb || !rels) throw new Error("O arquivo não é uma planilha .xlsx válida.");
  const sheets = [...wb.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m) => ({
    name: decode(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? ""),
    rid: /\br:id="([^"]*)"/.exec(m[1])?.[1] ?? "",
  }));
  const wanted = sheet ? sheets.find((s) => s.name.trim().toLowerCase() === sheet.trim().toLowerCase()) : sheets[0];
  if (!wanted) throw new Error(`A planilha não tem a aba "${sheet}".`);
  const relTag = [...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => m[1]).find((a) => a.includes(`Id="${wanted.rid}"`));
  const target = relTag ? /\bTarget="([^"]*)"/.exec(relTag)?.[1] : undefined;
  if (!target) throw new Error(`Não foi possível abrir a aba "${wanted.name}".`);
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  const xml = read(path);
  if (!xml) throw new Error(`Não foi possível abrir a aba "${wanted.name}".`);

  const sharedXml = read("xl/sharedStrings.xml");
  const shared = sharedXml ? [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : [];

  const out: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const body = c[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const type = /\bt="([^"]*)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = "";
      if (type === "s" && v !== undefined) value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = texts(body);
      else if (v !== undefined && (!type || type === "n") && /^\d+\.\d+$/.test(v)) {
        // A célula numérica usa ponto decimal, mesmo no Excel em português.
        value = v.replace(/0+$/, "").replace(/\.$/, "");
        if (/\.\d{3,}$/.test(value)) value = value.replace(".", ",");
      } else if (v !== undefined) value = decode(v);
      const idx = ref ? colIndex(ref) : cells.length;
      while (cells.length < idx) cells.push("");
      cells[idx] = value;
    }
    out.push(cells);
  }
  return out;
}
