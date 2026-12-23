import { formatRecordMark, recordResult, type AgentRecord } from "../registros";
import {
  analyzeRunWithEvaluator,
  isDisconnectionMark,
  isProblemMark,
  orderQualityOf,
  wasAutoHealed,
} from "./evaluation";
import type {
  ConversationClosureState,
  IaMessageItem,
  IaRunAudit,
  IaSessionBlock,
  IaSessionsSummary,
  InterventionLevel,
  PendingOwner,
} from "./types";

export function classifySessionIntervention(input: {
  runs: IaRunAudit[];
  messages: IaMessageItem[];
  nowMs?: number;
}): {
  level: InterventionLevel;
  reasons: string[];
  reviewedBy?: string;
  errorsCount: number;
  pendingActionsCount: number;
  writesCount: number;
  consultsCount: number;
  iaScorePct?: number;
  avgLatencyMs: number;
  conversationState: ConversationClosureState;
  pendingOwner: PendingOwner;
  fluencyScorePct?: number;
  turnsPerClosure?: number;
  disconnectionsCount: number;
  autoHealedCount: number;
  sellerOrderScorePct?: number;
} {
  const nowMs = input.nowMs ?? Date.now();
  const runs = [...input.runs].sort((a, b) => b.at.localeCompare(a.at));
  const messages = [...input.messages].sort((a, b) => a.at.localeCompare(b.at));

  let errorsCount = 0;
  let fallbackCount = 0;
  let writesCount = 0;
  let consultsCount = 0;
  let latencySum = 0;
  let latencyN = 0;
  let disconnectionsCount = 0;
  let autoHealedCount = 0;
  let orderScoreSum = 0;
  let orderScoreN = 0;
  const reasons: string[] = [];
  let reviewedBy: string | undefined;

  for (const r of runs) {
    const asRecord: AgentRecord = {
      id: r.id,
      at: r.at,
      userId: "",
      companyId: r.companyId,
      pergunta: r.pergunta,
      audio: r.audio,
      resposta: r.resposta,
      gravou: r.gravou,
      marcas: r.marcas,
    };
    const res = recordResult(asRecord);
    const isAutoHealed = wasAutoHealed(r);
    if (isAutoHealed) autoHealedCount++;

    if (r.marcas.some((m) => isDisconnectionMark(m)) || (r.status === "failed" && r.errorMessage)) {
      disconnectionsCount++;
    }

    const orderEval = r.orderQuality ?? orderQualityOf(r);
    orderScoreSum += orderEval.score;
    orderScoreN++;

    const evalReport = r.evaluator ?? analyzeRunWithEvaluator(r);
    const hasUnhealedIaError =
      !isAutoHealed &&
      evalReport.rootCause !== "pedido_incompleto_equipe" &&
      (res === "erro" || r.status === "failed" || Boolean(r.errorMessage));

    const revMark = r.marcas.find((m) => m.startsWith("revisado:"));
    if (revMark && !reviewedBy) reviewedBy = revMark.slice("revisado:".length);

    if (hasUnhealedIaError) {
      errorsCount++;
      if (!revMark) {
        for (const m of r.marcas) {
          if (isProblemMark(m)) {
            const label = formatRecordMark(m);
            if (!reasons.includes(label)) reasons.push(label);
          }
        }
        if (r.status === "failed" && r.errorMessage) {
          const msg = `Falha na execução: ${r.errorMessage.slice(0, 80)}`;
          if (!reasons.includes(msg)) reasons.push(msg);
        }
      }
    } else if (r.gravou.length > 0 || isAutoHealed) {
      writesCount += Math.max(1, r.gravou.length);
    } else {
      consultsCount++;
    }

    if (r.caminho === "fluxo_antigo" || r.marcas.includes("fluxo_antigo")) {
      fallbackCount++;
    }
    if (r.latencyMs > 0) {
      latencySum += r.latencyMs;
      latencyN++;
    }
  }

  const lastMsg = messages.at(-1);
  const waitingReply =
    lastMsg?.direction === "in" && nowMs - new Date(lastMsg.at).getTime() > 2 * 60_000;
  if (waitingReply) {
    reasons.push("Última mensagem do vendedor ainda sem resposta da IA");
  }

  const lastOutQuestion = lastMsg?.direction === "out" && /\?\s*$/.test(lastMsg.body.trim());
  const pendingActionsCount = messages.filter((m) => m.actionPending).length;
  if (pendingActionsCount > 0) {
    reasons.push(
      pendingActionsCount === 1
        ? "Aguardando vendedor responder CONFIRMAR no WhatsApp"
        : `${pendingActionsCount} ações aguardando confirmação do vendedor`,
    );
  } else if (lastOutQuestion && writesCount === 0) {
    reasons.push("A IA fez uma pergunta para completar o registro e o vendedor ainda não respondeu");
  }

  if (fallbackCount > 0 && reasons.length === 0) {
    reasons.push(
      fallbackCount === 1
        ? "1 atendimento caiu no modo de contingência"
        : `${fallbackCount} atendimentos caíram no modo de contingência`,
    );
  }

  const unresolvedErrors = runs.filter((r) => {
    const rev = r.marcas.some((m) => m.startsWith("revisado:"));
    const healed = wasAutoHealed(r);
    const evalReport = r.evaluator ?? analyzeRunWithEvaluator(r);
    const bad = r.status === "failed" || Boolean(r.errorMessage) || r.marcas.some((m) => isProblemMark(m));
    return bad && !rev && !healed && evalReport.rootCause !== "pedido_incompleto_equipe";
  }).length;

  let level: InterventionLevel = "normal";
  if (unresolvedErrors > 0 || waitingReply) {
    level = "intervencao";
  } else if (pendingActionsCount > 0 || fallbackCount > 0 || lastOutQuestion) {
    level = "atencao";
  } else if ((reviewedBy && errorsCount > 0) || autoHealedCount > 0) {
    level = "revisado";
  }

  let pendingOwner: PendingOwner = "nenhuma";
  if (unresolvedErrors > 0 || waitingReply) {
    pendingOwner = "ia";
  } else if (pendingActionsCount > 0 || lastOutQuestion) {
    pendingOwner = "equipe";
  }

  let conversationState: ConversationClosureState = "consulta_concluida";
  if (pendingOwner === "ia") {
    conversationState = "em_aberto_ia";
  } else if (pendingOwner === "equipe") {
    conversationState = "em_aberto_equipe";
  } else if (autoHealedCount > 0) {
    conversationState = "auto_corrigida";
  } else if (writesCount > 0) {
    conversationState = "fechada_com_registro";
  }

  const totalRuns = runs.length;
  const iaScorePct =
    totalRuns > 0 ? Math.max(0, Math.round(((totalRuns - errorsCount) / totalRuns) * 100)) : undefined;
  const avgLatencyMs = latencyN > 0 ? Math.round(latencySum / latencyN) : 0;
  const sellerOrderScorePct = orderScoreN > 0 ? Math.round(orderScoreSum / orderScoreN) : undefined;

  const totalMsgs = messages.length || totalRuns * 2;
  const closures = Math.max(1, writesCount + consultsCount);
  const turnsPerClosure = totalRuns > 0 ? Number((totalMsgs / closures).toFixed(1)) : undefined;
  const fluencyPenalty = errorsCount * 18 + fallbackCount * 10 + (pendingActionsCount > 0 ? 8 : 0);
  const fluencyScorePct = totalRuns > 0 ? Math.max(25, Math.min(100, 100 - fluencyPenalty)) : undefined;

  return {
    level,
    reasons,
    reviewedBy,
    errorsCount,
    pendingActionsCount,
    writesCount,
    consultsCount,
    iaScorePct,
    avgLatencyMs,
    conversationState,
    pendingOwner,
    fluencyScorePct,
    turnsPerClosure,
    disconnectionsCount,
    autoHealedCount,
    sellerOrderScorePct,
  };
}

export function summarizeIaSessions(sessions: IaSessionBlock[]): IaSessionsSummary {
  const sum = (value: (s: IaSessionBlock) => number) => sessions.reduce((acc, s) => acc + value(s), 0);
  const totalSessions = sessions.length;
  const activeNow = sessions.filter((s) => s.status === "active").length;
  const needsIntervention = sessions.filter((s) => s.intervention === "intervencao").length;
  const attentionCount = sessions.filter((s) => s.intervention === "atencao").length;
  const messagesFromSeller = sum((s) => s.messagesFromSeller);
  const messagesFromIa = sum((s) => s.messagesFromIa);
  const totalMessages = sum((s) => s.messagesTotal);
  const totalWrites = sum((s) => s.writesCount);

  const allRuns = sessions.flatMap((s) => s.runs);
  const totalRuns = allRuns.length;
  const errorRuns = sum((s) => s.errorsCount);
  const iaScorePct =
    totalRuns > 0 ? Math.max(0, Math.round(((totalRuns - errorRuns) / totalRuns) * 100)) : null;

  const latSessions = sessions.filter((s) => s.avgLatencyMs > 0);
  const avgLatencyMs =
    latSessions.length > 0
      ? Math.round(latSessions.reduce((acc, s) => acc + s.avgLatencyMs, 0) / latSessions.length)
      : 0;

  const closedWithRecordCount = sessions.filter(
    (s) =>
      s.conversationState === "fechada_com_registro" ||
      s.conversationState === "auto_corrigida" ||
      (!s.conversationState && s.writesCount > 0 && s.intervention !== "intervencao"),
  ).length;
  const openConversationsCount = sessions.filter(
    (s) =>
      s.conversationState === "em_aberto_equipe" ||
      s.conversationState === "em_aberto_ia" ||
      s.intervention === "intervencao" ||
      s.intervention === "atencao",
  ).length;

  const iaPendingCount = sessions.filter(
    (s) => s.pendingOwner === "ia" || s.intervention === "intervencao",
  ).length;
  const teamPendingCount = sessions.filter(
    (s) => s.pendingOwner === "equipe" || (s.intervention === "atencao" && s.pendingActionsCount > 0),
  ).length;

  const autoHealedCount = sum((s) => s.autoHealedCount ?? 0);
  const disconnectionsCount = sum((s) => s.disconnectionsCount ?? 0);
  const teamOrderIssuesCount = sum((s) => s.badOrderExamples?.length ?? 0);

  // Só entram na média as conversas que têm o dado.
  const average = (values: (number | undefined)[]) => {
    const known = values.filter((v): v is number => v !== undefined);
    return known.length > 0 ? Math.round(known.reduce((acc, v) => acc + v, 0) / known.length) : null;
  };
  const fluencyScorePct = average(sessions.map((s) => s.fluencyScorePct));
  const teamOrderQualityPct = average(sessions.map((s) => s.sellerOrderScorePct));

  return {
    totalSessions,
    activeNow,
    needsIntervention,
    attentionCount,
    totalMessages,
    messagesFromSeller,
    messagesFromIa,
    totalWrites,
    iaScorePct,
    avgLatencyMs,
    closedWithRecordCount,
    openConversationsCount,
    iaPendingCount,
    teamPendingCount,
    iaErrorsCount: errorRuns,
    teamOrderIssuesCount,
    autoHealedCount,
    fluencyScorePct,
    disconnectionsCount,
    teamOrderQualityPct,
  };
}
