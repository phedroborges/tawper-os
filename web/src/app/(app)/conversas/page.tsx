import { IaSessionsConsole } from "@/components/chat/IaSessionsConsole";
import { LiveConversas } from "./live";

export const dynamic = "force-dynamic";

export default async function ConversasPage({ searchParams }: PageProps<"/conversas">) {
  const { tab } = await searchParams;
  return <IaSessionsConsole initialTab={tab === "registros" || tab === "equipe" ? tab : "conversas"} conversas={<LiveConversas />} />;
}
