import "server-only";

import { canonicalWhatsApp } from "@/lib/br-ids";
import { AGENT_AUTHOR } from "@/lib/whatsapp-panel";
import { messageIdOf } from "@/server/integrations/stevo-proof/client";
import { stevoApiKey } from "@/server/integrations/stevo-proof/config";
import { recordSent } from "@/server/integrations/stevo-proof/events";
import { whatsappAgentStevoConfig } from "./config";
import { recordOf } from "./inbound";

export async function sendWhatsAppAgentText(to: string, text: string) {
  const { baseUrl, apiKey } = whatsappAgentStevoConfig();
  if (!baseUrl || !apiKey) throw new Error("Stevo do agente interno não configurada.");
  const number = canonicalWhatsApp(to);
  if (!/^55\d{10,11}$/.test(number)) throw new Error("Número de destino inválido.");

  const response = await fetch(`${baseUrl}/send/text`, {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ number, text }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = { raw: raw.slice(0, 200) };
  }
  if (!response.ok) {
    const error = recordOf(body);
    const message = typeof error?.message === "string" ? error.message : `Stevo respondeu ${response.status}`;
    throw new Error(message);
  }
  const messageId = messageIdOf(body);
  // Painel Conversas: a resposta entra na conversa bruta com a IA como autora (só quando o número é o mesmo da central).
  if (apiKey === stevoApiKey()) {
    await recordSent(number, text, AGENT_AUTHOR, messageId).catch((error) => console.warn("[agente] a resposta não entrou no painel Conversas", error instanceof Error ? error.message : error));
  }
  return { number, messageId };
}
