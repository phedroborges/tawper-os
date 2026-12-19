import type { ActivityType, Activity } from "@/lib/types";

export const activityTypes: Record<ActivityType,string> = {
  Ligação:"call", WhatsApp:"whatsapp", "E-mail":"email", Visita:"visit", Reunião:"meeting",
  Cotação:"quote", Homologação:"homologation", Cadastro:"registration", Suporte:"support", Outro:"other",
};
export const activityPriority = { Alta:"high", Média:"medium", Baixa:"low" };

export const activityOrigins: Record<Activity["origem"], string> = {
  manual:"manual", regra:"rule", ia:"ai", integracao:"integration",
};

const typeByCode = new Map(Object.entries(activityTypes).map(([name, code]) => [code, name as ActivityType]));
const originByCode = new Map(Object.entries(activityOrigins).map(([name, code]) => [code, name as Activity["origem"]]));

export const activityTypeFromDb = (code: unknown) => typeByCode.get(String(code)) ?? "Outro";
export const activityOriginFromDb = (code: unknown) => originByCode.get(String(code)) ?? "manual";
