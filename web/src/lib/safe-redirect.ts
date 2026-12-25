/**
 * Utilitários puros (cliente e servidor) para evitar Open Redirect e Header Injection.
 */

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/**
 * Aceita apenas caminhos relativos internos (ex.: `/meu-dia`, `/empresas/123?aba=notas`).
 * Rejeita URLs absolutas, protocol-relative (`//evil.com`), barras invertidas (`/\evil.com`)
 * e caracteres de controle que poderiam induzir redirecionamento externo.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/meu-dia"): string {
  const value = String(raw ?? "").trim();
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  if (CONTROL_CHARS_RE.test(value) || value.includes("\\")) {
    return fallback;
  }
  try {
    const parsed = new URL(value, "https://tawper.invalid");
    if (parsed.origin !== "https://tawper.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Remove caracteres perigosos de nomes de arquivo enviados em `Content-Disposition`.
 */
export function sanitizeDownloadFilename(raw: string | null | undefined, fallback = "documento.pdf"): string {
  const cleaned = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f"\\/;]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}
