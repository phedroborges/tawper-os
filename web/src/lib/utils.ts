export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

let counter = 0;
export function uid(prefix: string) {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlCents = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function money(v?: number, cents = false) {
  if (v === undefined || v === null || Number.isNaN(v)) return "—";
  return cents ? brlCents.format(v) : brl.format(v);
}

export function moneyShort(v?: number) {
  if (v === undefined || v === null) return "—";
  if (v >= 1_000_000) return `R$ ${oneDecimal.format(v / 1_000_000)} mi`;
  if (v >= 1_000) return `R$ ${oneDecimal.format(v / 1_000)} mil`;
  return brl.format(v);
}

/**
 * Separa o único número de um valor já formatado ("R$ 1,2 mi" → "R$ ", 1.2, " mi") para a contagem animada.
 * Texto com mais de um número (data, "2 de 5") ou sem número volta null e é mostrado como veio.
 */
export function splitNumber(v: unknown): { pre: string; n: number; dec: number; post: string } | null {
  if (typeof v === "number") return Number.isFinite(v) ? { pre: "", n: v, dec: (String(v).split(".")[1] ?? "").length, post: "" } : null;
  if (typeof v !== "string" || v.match(/\d[\d.,]*/g)?.length !== 1) return null;
  const m = v.match(/^(\D*?)(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\D*)$/);
  if (!m) return null;
  const [, pre, sign, int, frac = "", post] = m;
  return { pre, n: Number(`${sign}${int.replaceAll(".", "")}.${frac || "0"}`), dec: frac.length, post };
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Minúsculas e sem acento. */
export function fold(s?: string | null) {
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** `fold` com espaços únicos, para comparar nomes sem mexer na pontuação ("Goiás" = " goias "). */
export function foldKey(s?: string | null) {
  return fold(s).replace(/\s+/g, " ").trim();
}

/** `fold` só com letras, números e espaços únicos. */
export function normalize(s: string) {
  return fold(s)
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set([
  "usina", "grupo", "agro", "agricola", "agropecuaria", "agroindustrial", "bioenergia", "acucar", "etanol",
  "alcool", "ltda", "sa", "s", "a", "e", "de", "do", "da", "dos", "das", "ctt", "cia", "fazenda", "destilaria",
]);

export function nameTokens(s: string) {
  return normalize(s)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Similaridade simples entre nomes de empresas (0..1), ignorando termos genéricos do setor. */
export function nameSimilarity(a: string, b: string) {
  const ta = new Set(nameTokens(a));
  const tb = new Set(nameTokens(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  ta.forEach((t) => {
    if (tb.has(t)) inter += 1;
  });
  return inter / Math.min(ta.size, tb.size);
}

type TotalsItem = { qtd: number; preco: number; modo?: string; meses?: number; precoReferencia?: number };

/**
 * Totais separados por modalidade. O desconto vale só para a venda.
 * `total` é o total de venda; `mensal` é a locação por mês; `cortesiaRef` é o que seria cobrado nas cortesias.
 */
export function quoteTotals(itens: TotalsItem[], descontoPct: number) {
  const sum = (modo: string) => itens.filter((i) => (i.modo ?? "venda") === modo).reduce((acc, i) => acc + i.qtd * i.preco, 0);
  const bruto = sum("venda");
  const mensal = Math.round(sum("locacao") * 100) / 100;
  const contratoLocacao = itens.filter((i) => i.modo === "locacao").reduce((acc, i) => acc + i.qtd * i.preco * (i.meses ?? 1), 0);
  const cortesiaRef = itens.filter((i) => i.modo === "cortesia").reduce((acc, i) => acc + i.qtd * (i.precoReferencia ?? 0) * (i.meses ?? 1), 0);
  const desconto = Math.round(bruto * (descontoPct / 100) * 100) / 100;
  return {
    bruto,
    desconto,
    total: Math.round((bruto - desconto) * 100) / 100,
    mensal,
    contratoLocacao: Math.round(contratoLocacao * 100) / 100,
    cortesiaRef: Math.round(cortesiaRef * 100) / 100,
  };
}
