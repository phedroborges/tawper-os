import type { ActivityType, Activity } from "@/lib/types";

export const activityTypes: Record<ActivityType,string> = {
  Ligação:"call", WhatsApp:"whatsapp", "E-mail":"email", Visita:"visit", Reunião:"meeting",
  Cotação:"quote", Homologação:"homologation", Cadastro:"registration", Suporte:"support", Outro:"other",
};
export const activityPriority = { Alta:"high", Média:"medium", Baixa:"low" };

export const LEVEL_TO_DB: Record<string, string> = { Alta: "high", Média: "medium", Baixa: "low", Alto: "high", Médio: "medium", Baixo: "low" };
export const ROLE_TO_DB: Record<string, string> = {
  Decisor: "decision_maker", Comprador: "buyer", Técnico: "technical", Mecânico: "mechanic",
  Financeiro: "financial", Almoxarifado: "warehouse", Influenciador: "influencer", Outro: "other",
};
/** Canal preferido do contato (o canal de uma interação tem mapa próprio em commands.ts). */
export const CONTACT_CHANNEL_TO_DB: Record<string, string> = { WhatsApp: "whatsapp", Ligação: "phone", "E-mail": "email", Presencial: "in_person" };

export const activityOrigins: Record<Activity["origem"], string> = {
  manual:"manual", regra:"rule", ia:"ai", integracao:"integration",
};

const typeByCode = new Map(Object.entries(activityTypes).map(([name, code]) => [code, name as ActivityType]));
const originByCode = new Map(Object.entries(activityOrigins).map(([name, code]) => [code, name as Activity["origem"]]));

export const activityTypeFromDb = (code: unknown) => typeByCode.get(String(code)) ?? "Outro";
export const activityOriginFromDb = (code: unknown) => originByCode.get(String(code)) ?? "manual";
