/**
 * Dinheiro digitado em pt-BR: ponto é milhar e vírgula é decimal.
 * "49.999,99" → 49999.99 · "R$ 30.000" → 30000 · "1500" → 1500 · "" → null.
 * Antes os campos descartavam a vírgula e "49999,99" virava 4.999.999.
 */
export function parseMoneyInput(raw: string): number | null {
  const t = raw.trim().replace(/^R\$\s*/, "");
  // Não remover sinal ou pontuação inválida. A colagem deve ser validada por inteiro.
  if (!/^(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{0,2})?|,\d{1,2})$/.test(t)) return null;
  const [whole, fraction = ""] = t.split(",");
  const cents = Number(whole.replace(/\./g, "")) * 100 + Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents) && cents <= 99_999_999_999_999 ? cents / 100 : null;
}

export function validAmount(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 999_999_999_999.99
    && Math.round(value * 100) / 100 === value;
}

/** Valor para mostrar no campo quando ninguém está digitando: 49999.9 → "49.999,90". */
export function formatMoneyInput(n?: number | null): string {
  if (n == null || !Number.isFinite(n)) return "";
  return n.toLocaleString("pt-BR", Number.isInteger(n) ? undefined : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
