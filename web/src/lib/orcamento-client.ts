"use client";

import type { OrcamentoRca } from "./indicadores";

/** Orçamento dos RCAs (só gestor e admin). Erro vira exceção com a mensagem do servidor. */
export async function fetchOrcamento(): Promise<OrcamentoRca> {
  const res = await fetch("/api/admin/orcamento-rca", { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as OrcamentoRca & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Falha ao ler o orçamento dos RCAs.");
  return body;
}

export async function saveOrcamento(itens: { profileId?: string; mes?: string; orcamento?: number | null; gasto?: number | null }[]): Promise<OrcamentoRca> {
  const res = await fetch("/api/admin/orcamento-rca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens }) });
  const body = (await res.json().catch(() => ({}))) as OrcamentoRca & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Falha ao gravar o orçamento dos RCAs.");
  return body;
}
