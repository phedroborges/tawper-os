import {
  analyzeRunWithEvaluator,
  classifySessionIntervention,
  evaluateSellerOrderQuality,
  type AllowlistMember,
  type IaMessageItem,
  type IaRunAudit,
  type IaSessionBlock,
  type OrderQualityExample,
} from "@/lib/ia-sessions";
import { buildSeed } from "@/lib/seed";
import { whatsappAgentUsers } from "@/server/ai/whatsapp/config";

export type SessionRow = {
  id: string;
  sender_key: string;
  sender_phone: string | null;
  profile_id: string | null;
  status?: string | null;
  last_message_at: string;
  updated_at: string;
};

export type MessageRow = {
  id: string;
  session_id: string;
  direction: "inbound" | "outbound";
  media_kind: string;
  body_text: string | null;
  raw_payload?: Record<string, unknown> | null;
  created_at: string;
};

export type RunRow = {
  id: string;
  channel: string;
  session_id: string | null;
  actor_profile_id: string | null;
  company_id: string | null;
  question: string;
  response_text: string | null;
  model: string;
  status: "running" | "completed" | "failed" | "blocked";
  used_fallback: boolean;
  latency_ms: number | null;
  total_tokens?: number | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
};

export type StepRow = {
  id: string;
  run_id: string;
  step_index: number;
  tool_name: string;
  tool_kind: "read" | "write";
  status: "ok" | "blocked" | "error";
  request_summary?: Record<string, unknown> | null;
  response_summary?: Record<string, unknown> | null;
  latency_ms: number | null;
  error_message: string | null;
};

export type ProfileRow = {
  id: string;
  full_name: string;
  short_name: string;
  phone_e164: string | null;
};

export type CompanyRow = {
  id: string;
  trade_name: string | null;
  legal_name: string;
};

export type LiveConvRow = {
  id: string;
  contact_name: string | null;
  phone: string;
  company_id: string | null;
  last_message_at: string | null;
  unread_count?: number | null;
};

export type LiveMsgRow = {
  id: string;
  conversation_id: string;
  direction: "in" | "out";
  body: string;
  created_at: string;
};

// Linhas como estão no banco (migrations ai_multiagent_foundation, whatsapp_internal_agent_readonly e live).
type Json = Record<string, unknown>;
export type DbSessionRow = { id: string; external_channel_user_id: string | null; profile_id: string | null; status: string | null; updated_at: string };
export type DbMessageRow = { id: string; session_id: string; direction: "in" | "out"; body: string; metadata: Json | null; created_at: string };
export type DbRunRow = {
  id: string;
  agent_key: string;
  session_id: string | null;
  actor_profile_id: string | null;
  company_id: string | null;
  input_summary: Json | null;
  output_summary: Json | null;
  model: string | null;
  status: string;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
};
export type DbStepRow = {
  id: string;
  run_id: string;
  step_number: number;
  kind: string;
  tool_name: string | null;
  status: string;
  request_summary: Json | null;
  response_summary: Json | null;
  duration_ms: number | null;
  error_message: string | null;
};
export type DbLiveConvRow = { peer: string; last_message_at: string | null; unread: number | null };
export type DbLiveMsgRow = { id: string; peer: string; direction: "in" | "out"; body: string; contact_name: string | null; sent_at: string };

function textOf(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

export function sessionFromDb(row: DbSessionRow): SessionRow {
  const sender = row.external_channel_user_id ?? row.id;
  return {
    id: row.id,
    sender_key: sender,
    sender_phone: row.external_channel_user_id,
    profile_id: row.profile_id,
    status: row.status,
    last_message_at: row.updated_at,
    updated_at: row.updated_at,
  };
}

export function messageFromDb(row: DbMessageRow): MessageRow {
  const metadata = row.metadata ?? {};
  return {
    id: row.id,
    session_id: row.session_id,
    direction: row.direction === "in" ? "inbound" : "outbound",
    media_kind: metadata.audio === true || metadata.media_kind === "audio" ? "audio" : "text",
    body_text: row.body,
    raw_payload: metadata,
    created_at: row.created_at,
  };
}

const RUN_STATUS: Record<string, RunRow["status"]> = {
  completed: "completed",
  failed: "failed",
  cancelled: "blocked",
  waiting_approval: "blocked",
};

export function runFromDb(row: DbRunRow): RunRow & { marcasDb: string[]; gravouDb: string[]; audioDb: boolean } {
  const input = row.input_summary ?? {};
  const output = row.output_summary ?? {};
  const tokens = (row.input_tokens ?? 0) + (row.output_tokens ?? 0);
  return {
    id: row.id,
    channel: row.agent_key === "whatsapp_agent" ? "whatsapp" : row.agent_key,
    session_id: row.session_id,
    actor_profile_id: row.actor_profile_id,
    company_id: row.company_id,
    question: textOf(input.pergunta) || textOf(input.question),
    response_text: textOf(output.resposta) || textOf(output.response) || null,
    model: row.model ?? "",
    status: RUN_STATUS[row.status] ?? "running",
    used_fallback: input.caminho === "fluxo_antigo",
    latency_ms: row.latency_ms,
    total_tokens: tokens || null,
    error_message: row.error_message,
    created_at: row.created_at,
    finished_at: row.finished_at,
    marcasDb: stringList(output.marcas),
    gravouDb: stringList(output.gravou),
    audioDb: input.audio === true,
  };
}

export function stepFromDb(row: DbStepRow): StepRow {
  const name = row.tool_name ?? row.kind;
  // A gravação no CRM é feita por ferramentas cujo nome indica escrita (registrar_, criar_, mover_ ...).
  const writes =
    row.kind === "tool" &&
    /^(registrar|criar|mover|atualizar|concluir|reagendar|adicionar|cancelar|colocar|confirmar|excluir|ganhar|perder|retomar|gravar)/.test(
      name,
    );
  return {
    id: row.id,
    run_id: row.run_id,
    step_index: row.step_number,
    tool_name: name,
    tool_kind: writes ? "write" : "read",
    status: row.status === "completed" ? "ok" : row.status === "skipped" ? "blocked" : "error",
    request_summary: row.request_summary,
    response_summary: row.response_summary,
    latency_ms: row.duration_ms,
    error_message: row.error_message,
  };
}

export function liveMsgFromDb(row: DbLiveMsgRow): LiveMsgRow & { contact_name: string | null } {
  return {
    id: row.id,
    conversation_id: row.peer,
    direction: row.direction,
    body: row.body,
    created_at: row.sent_at,
    contact_name: row.contact_name,
  };
}

export function liveConvFromDb(
  row: DbLiveConvRow,
  messages: (LiveMsgRow & { contact_name: string | null })[],
): LiveConvRow {
  const named = messages.find((m) => m.conversation_id === row.peer && m.direction === "in" && m.contact_name);
  return {
    id: row.peer,
    contact_name: named?.contact_name ?? null,
    phone: row.peer.replace(/@.*$/, ""),
    company_id: null,
    last_message_at: row.last_message_at,
    unread_count: row.unread,
  };
}

function cleanDigits(value: string | null | undefined) {
  return String(value ?? "").replace(/\D/g, "");
}

export function phoneKey(value: string | null | undefined) {
  const digits = cleanDigits(value);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizeModelLabel(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  if (v === "gpt-4o-mini" || v === "gpt-4o") return "gpt-5.6-luna";
  return v.replace(/^openai\//i, "");
}

export function formatPayloadSummary(payload?: Record<string, unknown> | null): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const entries = Object.entries(payload).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== "",
  );
  if (entries.length === 0) return undefined;
  return entries
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export function synthesizeMessagesFromRuns(runs: IaRunAudit[]): IaMessageItem[] {
  const out: IaMessageItem[] = [];
  const ordered = [...runs].sort((a, b) => a.at.localeCompare(b.at));
  for (const run of ordered) {
    out.push({
      id: `syn-in-${run.id}`,
      at: run.at,
      direction: "in",
      body: run.pergunta,
      audio: run.audio,
    });
    if (run.resposta) {
      const replyTime = new Date(new Date(run.at).getTime() + (run.latencyMs || 1200)).toISOString();
      out.push({
        id: `syn-out-${run.id}`,
        at: replyTime,
        direction: "out",
        body: run.resposta,
        gravou: run.gravou,
      });
    }
  }
  return out;
}

export async function buildAllowlistSummary(
  profilesById: Map<string, ProfileRow>,
  sessions: IaSessionBlock[],
): Promise<AllowlistMember[]> {
  const configured = await whatsappAgentUsers().catch(() => []);
  const seed = buildSeed();
  const sessionBySeller = new Map<string, IaSessionBlock>();
  for (const s of sessions) {
    if (!sessionBySeller.has(s.sellerId)) sessionBySeller.set(s.sellerId, s);
  }

  if (configured.length > 0) {
    const allProfiles = Array.from(profilesById.values());
    return configured.map((u) => {
      const matchedProfile =
        (u.profileId ? profilesById.get(u.profileId) : undefined) ??
        allProfiles.find(
          (p) =>
            (p.phone_e164 && phoneKey(p.phone_e164) === phoneKey(u.phone)) ||
            p.full_name.toLowerCase() === u.name.toLowerCase() ||
            p.short_name.toLowerCase() === u.name.split(" ")[0]?.toLowerCase(),
        ) ??
        seed.users.find(
          (su) =>
            su.name.toLowerCase() === u.name.toLowerCase() ||
            su.short.toLowerCase() === u.name.split(" ")[0]?.toLowerCase(),
        );
      const resolvedId = u.profileId ?? matchedProfile?.id ?? `linked-${phoneKey(u.phone)}`;
      const s =
        sessionBySeller.get(resolvedId) ??
        sessions.find((sess) => phoneKey(sess.phone) === phoneKey(u.phone));
      const role: "admin" | "gestor" | "vendedor" =
        u.role === "admin" ? "admin" : u.role === "gestor" ? "gestor" : "vendedor";
      return {
        phone: u.phone ?? "",
        name: u.name,
        role,
        profileId: resolvedId,
        hasActiveSession: Boolean(s),
        lastActivityAt: s?.lastActivityAt,
      };
    });
  }

  // Com banco ligado, só aparece quem está cadastrado de verdade.
  if (process.env.DATABASE_URL) return [];

  return seed.users.map((u, idx) => {
    const dbProfile = profilesById.get(u.id);
    const s = sessionBySeller.get(u.id);
    const role: "admin" | "gestor" | "vendedor" =
      u.role === "admin" ? "admin" : u.role === "gestor" ? "gestor" : "vendedor";
    return {
      phone: dbProfile?.phone_e164 ?? s?.phone ?? `+55 34 9991${idx + 1}-00${idx + 1}0`,
      name: dbProfile?.full_name ?? u.name,
      role,
      profileId: u.id,
      hasActiveSession: Boolean(s),
      lastActivityAt: s?.lastActivityAt,
    };
  });
}

function buildTopicsAndExamples(
  runs: IaRunAudit[],
  companyMap: Map<string, string>,
): {
  topicsSummary: string;
  companiesMentioned: { id?: string; nome: string }[];
  goodOrderExamples: OrderQualityExample[];
  badOrderExamples: OrderQualityExample[];
} {
  const companyByName = new Map<string, { id?: string; nome: string }>();
  const goodOrderExamples: OrderQualityExample[] = [];
  const badOrderExamples: OrderQualityExample[] = [];

  for (const run of runs) {
    if (run.companyName) {
      companyByName.set(run.companyName.toLowerCase(), {
        id: run.companyId,
        nome: run.companyName,
      });
    } else if (run.companyId && companyMap.has(run.companyId)) {
      const name = companyMap.get(run.companyId)!;
      companyByName.set(name.toLowerCase(), { id: run.companyId, nome: name });
    }

    const q =
      run.orderQuality ??
      evaluateSellerOrderQuality({
        question: run.pergunta,
        hasCompanyId: Boolean(run.companyId),
        gravou: run.gravou,
        marcas: run.marcas,
        resposta: run.resposta,
      });

    const ex: OrderQualityExample = {
      id: run.id,
      at: run.at,
      question: run.pergunta,
      audio: run.audio,
      companyName: run.companyName,
      grade: q.grade,
      score: q.score,
      missing: q.missing,
      outcome: run.gravou.length > 0 ? `Gravou: ${run.gravou.join(", ")}` : q.feedback,
    };

    if (q.grade === "completo" && goodOrderExamples.length < 4) {
      goodOrderExamples.push(ex);
    } else if (q.grade !== "completo" && badOrderExamples.length < 4) {
      badOrderExamples.push(ex);
    }
  }

  const companiesMentioned = Array.from(companyByName.values()).slice(0, 6);
  const writesTotal = runs.reduce((acc, r) => acc + r.gravou.length, 0);
  const latestRun = runs[0];

  let topicsSummary = "";
  if (companiesMentioned.length > 0) {
    const names = companiesMentioned.slice(0, 3).map((c) => c.nome).join(", ");
    topicsSummary = `Tratando de ${names}${
      companiesMentioned.length > 3 ? ` (+${companiesMentioned.length - 3})` : ""
    }`;
    if (writesTotal > 0) {
      topicsSummary += ` · ${writesTotal} ação(ões) gravada(s) no CRM`;
    } else {
      topicsSummary += ` · alinhamento e consulta de carteira`;
    }
  } else if (latestRun) {
    topicsSummary =
      writesTotal > 0
        ? `Atualização operacional no CRM (${writesTotal} gravação(ões))`
        : `Alinhamento comercial: "${latestRun.pergunta.slice(0, 72)}${
            latestRun.pergunta.length > 72 ? "…" : ""
          }"`;
  } else {
    topicsSummary = "Sem atendimentos recentes registrados para este vendedor.";
  }

  return {
    topicsSummary,
    companiesMentioned,
    goodOrderExamples,
    badOrderExamples,
  };
}

/** Indicadores, exemplos e trechos finais do bloco de um vendedor. `runs` vem da mais nova para a mais antiga. */
export function summarizeAttendance(
  runs: IaRunAudit[],
  messages: IaMessageItem[],
  companyNameById: Map<string, string>,
) {
  const latestRun = runs.at(0);
  const received = messages.filter((m) => m.direction === "in");
  const sent = messages.filter((m) => m.direction === "out");
  const classification = classifySessionIntervention({ runs, messages });
  return {
    modelLabel: normalizeModelLabel(latestRun?.model),
    intervention: classification.level,
    interventionReasons: classification.reasons,
    ...classification,
    messagesTotal: messages.length,
    messagesFromSeller: received.length,
    messagesFromIa: sent.length,
    audioCount: messages.filter((m) => m.audio).length,
    lastQuestion: latestRun?.pergunta ?? received.at(-1)?.body ?? "",
    lastReply: latestRun?.resposta ?? sent.at(-1)?.body ?? "",
    lastGravou: latestRun?.gravou ?? [],
    ...buildTopicsAndExamples(runs, companyNameById),
    evaluatorSummary: latestRun && (latestRun.evaluator ?? analyzeRunWithEvaluator(latestRun)),
    runs: runs.slice(0, 15),
    messages: messages.slice(-40),
  };
}
