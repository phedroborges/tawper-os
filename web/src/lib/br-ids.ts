/** Máscara de exibição ≠ valor persistido. CNPJ: 14 dígitos. WhatsApp: 55 + DDD + celular. */

const DDDS = new Set([
  "11", "12", "13", "14", "15", "16", "17", "18", "19",
  "21", "22", "24", "27", "28",
  "31", "32", "33", "34", "35", "37", "38",
  "41", "42", "43", "44", "45", "46", "47", "48", "49",
  "51", "53", "54", "55",
  "61", "62", "63", "64", "65", "66", "67", "68", "69",
  "71", "73", "74", "75", "77", "79",
  "81", "82", "83", "84", "85", "86", "87", "88", "89",
  "91", "92", "93", "94", "95", "96", "97", "98", "99",
]);

export function onlyDigits(value?: string | null): string {
  return (value ?? "").replace(/\D/g, "");
}

export function normalizeCNPJ(value?: string | null): string {
  return onlyDigits(value).slice(0, 14);
}

export function formatCNPJ(value?: string | null): string {
  const d = normalizeCNPJ(value);
  if (!d) return "";
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function cnpjDigit(base: string, weights: number[]): number {
  const sum = base.split("").reduce((acc, digit, i) => acc + Number(digit) * weights[i], 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function withValidCNPJCheckDigits(value?: string | null): string {
  const base = normalizeCNPJ(value).padEnd(12, "0").slice(0, 12);
  const d1 = cnpjDigit(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = cnpjDigit(`${base}${d1}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base}${d1}${d2}`;
}

export function isValidCNPJ(value?: string | null): boolean {
  const d = normalizeCNPJ(value);
  if (d.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(d)) return false;
  return d === withValidCNPJCheckDigits(d);
}

/** Valor para banco/API: 14 dígitos ou vazio. Rejeita máscara e CNPJ incompleto. */
export function storedCNPJ(value?: string | null): string | undefined {
  if (!value?.trim()) return undefined;
  return isValidCNPJ(value) ? normalizeCNPJ(value) : undefined;
}

function nationalPhone(value?: string | null): string {
  let d = onlyDigits(value);
  while (d.startsWith("55") && d.length > 11) d = d.slice(2);
  return d.slice(0, 11);
}

export function normalizeWhatsApp(value?: string | null): string {
  const national = nationalPhone(value);
  return national ? `55${national}` : "";
}

/**
 * O WhatsApp entrega celular brasileiro antigo sem o 9º dígito (55 64 9943-0898) mesmo quando
 * a mensagem foi enviada com ele. A chave da conversa é sempre a forma com o 9.
 */
export function canonicalWhatsApp(value?: string | null): string {
  const digits = onlyDigits(value);
  if (digits.length === 12 && digits.startsWith("55") && /[6-9]/.test(digits[4])) return `${digits.slice(0, 4)}9${digits.slice(4)}`;
  return digits || (value ?? "");
}

export function formatWhatsApp(value?: string | null): string {
  const d = nationalPhone(value);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  if (d.length <= 10) return `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`;
  return `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`;
}

/** E-mail no formato nome@dominio.ext (sem espaço). Vazio não é validado aqui. */
export function isValidEmail(value?: string | null): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((value ?? "").trim());
}

export function isValidWhatsApp(value?: string | null): boolean {
  const stored = normalizeWhatsApp(value);
  if (stored.length !== 13 || !stored.startsWith("55")) return false;
  const ddd = stored.slice(2, 4);
  const number = stored.slice(4);
  return DDDS.has(ddd) && number.length === 9 && number.startsWith("9");
}

/** Valor para banco/API: 55 + DDD + 9 dígitos, sem +. */
export function storedWhatsApp(value?: string | null): string | undefined {
  if (!value?.trim()) return undefined;
  return isValidWhatsApp(value) ? normalizeWhatsApp(value) : undefined;
}

/**
 * Como `storedWhatsApp`, mas aceita o celular antigo sem o 9º dígito (DDD + 8 dígitos começando em 6 a 9,
 * ex.: 82 9111-2222) e põe o 9 na frente. Quem dita o número pelo WhatsApp costuma omitir o 9.
 * Número fixo (8 dígitos começando em 2 a 5) continua inválido.
 */
export function storedWhatsAppAssumindoNove(value?: string | null): string | undefined {
  const exact = storedWhatsApp(value);
  if (exact) return exact;
  const national = nationalPhone(value);
  if (national.length === 10 && /[6-9]/.test(national[2]) && DDDS.has(national.slice(0, 2))) {
    return storedWhatsApp(`${national.slice(0, 2)}9${national.slice(2)}`);
  }
  return undefined;
}

export function digitsQueryMatch(query: string, ...values: (string | undefined | null)[]): boolean {
  if (!/^[+()\d.\s/-]+$/.test(query)) return false;
  const q = onlyDigits(query);
  if (q.length < 3) return false;
  return values.some((value) => onlyDigits(value).includes(q));
}

/** CPF para exibir: 000.000.000-00 (aceita parcial enquanto digita). */
export function formatCPF(value?: string | null): string {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
