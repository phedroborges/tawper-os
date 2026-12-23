"use client";

import { useSearchParams } from "next/navigation";
import { LiveInbox } from "@/components/chat/LiveInbox";
import { Empty } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { useCurrentUser } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/browser";
import { DemoConversas } from "./demo";

/**
 * Aba Conversas: o atendimento em tela cheia, com a conversa aberta guardada na URL.
 * Trocar de conversa só atualiza o endereço no navegador (history.replaceState): `router.replace`
 * refaria a página no servidor antes de mostrar a conversa clicada.
 */
export function LiveConversas() {
  const params = useSearchParams();
  const user = useCurrentUser();
  if (!isManager(user)) return <Empty title="Acesso restrito" text="Só gestor ou administrador acessa as conversas do WhatsApp." />;
  if (!isSupabaseEnabled) return <DemoConversas />;
  const select = (peer: string) => window.history.replaceState(null, "", peer ? `/conversas?c=${peer}` : "/conversas");
  return <LiveInbox selected={params.get("c") ?? ""} onSelect={select} />;
}
