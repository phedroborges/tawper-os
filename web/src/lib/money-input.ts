/**
 * Dinheiro digitado em pt-BR: ponto é milhar e vírgula é decimal.
 * "49.999,99" → 49999.99 · "R$ 30.000" → 30000 · "1500" → 1500 · "" → null.
 * Antes os campos descartavam a vírgula e "49999,99" virava 4.999.999.
 */
export function parseMoneyInput(raw: string): number | null {
  const t = raw.replace(/[R$\s]/g, "");
  if (!t) return null;
  if (!/^[\d.,]+$/.test(t) || (t.match(/,/g)?.length ?? 0) > 1) return null;
  const [inteiro, centavos = ""] = t.split(",");
  const n = Number(`${inteiro.replace(/\./g, "") || "0"}.${centavos.slice(0, 2) || "0"}`);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** Valor para mostrar no campo quando ninguém está digitando: 49999.9 → "49.999,90". */
export function formatMoneyInput(n?: number | null): string {
  if (n == null || !Number.isFinite(n) || n === 0) return "";
  return n.toLocaleString("pt-BR", Number.isInteger(n) ? undefined : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
