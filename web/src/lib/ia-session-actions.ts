// Envios da tela Atendimento IA: só conta como feito o que o servidor confirmou.

import type { LearnedRule } from "./ia-sessions";
import { ACTION_LABEL } from "./registros";

export interface IaActionReply {
  /** "demo" = sem banco conectado: o servidor respondeu, mas não gravou nada. */
  mode?: string;
  learnedRules?: LearnedRule[];
  result?: { corrigiu?: string[]; motivo?: string; marcado?: boolean; learnedRuleCreated?: string };
}

export type IaActionOutcome = { ok: true; data: IaActionReply } | { ok: false; error: string };

export async function sendIaSessionAction(body: Record<string, unknown>): Promise<IaActionOutcome> {
  let res: Response;
  try {
    res = await fetch("/api/whatsapp/ia-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "Sem resposta do servidor. Atualize a tela para conferir antes de tentar de novo." };
  }
  const json = (await res.json().catch(() => null)) as (IaActionReply & { ok?: boolean; error?: string }) | null;
  if (!res.ok || json?.ok !== true) {
    return { ok: false, error: json?.error || "O servidor não confirmou a gravação. Tente de novo." };
  }
  return { ok: true, data: json };
}

/** Aviso da auto-correção, montado só com o que o servidor disse que gravou. */
export function autoEvaluateNotice(seller: string, result: IaActionReply["result"]): { text: string; tone: "ai" | "warn"; sub?: string } {
  const corrigiu = result?.corrigiu ?? [];
  if (corrigiu.length === 0) {
    return { text: `Nada foi corrigido no atendimento de ${seller}.`, tone: "warn", sub: result?.motivo || "A IA não gravou nada no CRM." };
  }
  const extras = [
    `Gravado no CRM: ${corrigiu.map((a) => ACTION_LABEL[a] ?? a).join(", ")}.`,
    result?.learnedRuleCreated ? "Regra preventiva adicionada ao prompt." : "",
    result?.marcado === false ? "O atendimento não ficou marcado como corrigido: não repita a correção." : "",
  ];
  return { text: `Atendimento de ${seller} corrigido pela IA Avaliadora.`, tone: result?.marcado === false ? "warn" : "ai", sub: extras.filter(Boolean).join(" ") };
}
