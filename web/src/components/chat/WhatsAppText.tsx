import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { parseWhatsApp, type WaInline } from "@/lib/whatsapp-format";

const TAG = { bold: "strong", italic: "em", strike: "s" } as const;

function inline(nodes: WaInline[]): ReactNode {
  return nodes.map((node, i) => {
    if (typeof node === "string") return <Fragment key={i}>{node}</Fragment>;
    if (node.type === "code") return <code key={i} className="rounded-[3px] bg-black/[0.07] px-1 font-mono text-[0.92em] dark:bg-white/[0.12]">{node.text}</code>;
    if (node.type === "link") return <a key={i} href={node.href} target="_blank" rel="noopener noreferrer" className="break-all text-[#027eb5] hover:underline dark:text-[#53bdeb]">{node.text}</a>;
    const Tag = TAG[node.type];
    return <Tag key={i} className={node.type === "bold" ? "font-semibold" : undefined}>{inline(node.children)}</Tag>;
  });
}

/** Mensagem com os efeitos do WhatsApp (negrito, itálico, riscado, código, listas, citação e links). */
export function WhatsAppText({ text, className }: { text: string; className?: string }) {
  const blocks = parseWhatsApp(text);
  const isLine = (i: number) => blocks[i]?.type === "text";
  return (
    <span className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", className)}>
      {blocks.map((block, i) => {
        if (block.type === "pre") return <code key={i} className="my-0.5 block font-mono text-[0.92em]">{block.text}</code>;
        // Linhas comuns ficam em texto corrido: a hora do balão continua ao lado da última linha.
        if (block.type === "text") return <Fragment key={i}>{inline(block.children)}{isLine(i + 1) || (!block.children.length && i < blocks.length - 1) ? "\n" : ""}</Fragment>;
        if (block.type === "quote") return <span key={i} className="my-0.5 block border-l-[3px] border-black/20 pl-2 text-muted dark:border-white/25">{inline(block.children)}</span>;
        return (
          <span key={i} className="flex gap-1.5">
            <span className="shrink-0">{block.type === "number" ? block.label : "•"}</span>
            <span className="min-w-0">{inline(block.children)}</span>
          </span>
        );
      })}
    </span>
  );
}
