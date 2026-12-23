import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
// Fundo claro do Tailwind: branco (50% ou mais) e tons 50 a 200. No escuro, o texto claro some em cima dele.
const LIGHT = /(?<![\w/:.-])((?:hover:|focus:)?bg-(?:white(?:\/(?:[5-9]\d|100))?|[a-z]+-(?:50|100|200)(?:\/\d+)?))(?![\w/-])/g;

describe("modo escuro", () => {
  it("todo fundo claro usado nas telas tem versão escura no globals.css ou na própria linha", () => {
    const css = readFileSync(join(SRC, "app/globals.css"), "utf8").replaceAll("\\", "");
    const covered = new Set([...css.matchAll(/html\.dark \.([^\s,{]+)/g)].map((m) => m[1]!.replace(/:(?:hover|focus)$/, "")));
    const missing = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) =>
        readFileSync(join(SRC, file), "utf8")
          .split("\n")
          .flatMap((line, i) => (line.includes("dark:") ? [] : [...line.matchAll(LIGHT)].filter((m) => !covered.has(m[1]!)).map((m) => `${file}:${i + 1} ${m[1]}`))),
      );
    expect(missing).toEqual([]);
  });
});
