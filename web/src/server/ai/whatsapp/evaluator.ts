import "server-only";

import {
  analyzeRunWithEvaluator,
  evaluateSellerOrderQuality,
  isProblemMark,
  type EvaluatorAuditReport,
  type IaRunAudit,
} from "@/lib/ia-sessions";
import { ACTION_LABEL } from "@/lib/registros";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import type { User } from "@/lib/types";
import { supabaseOn } from "@/server/auth/team";
import { loadCrmSnapshot } from "@/server/crm";
import { agentToolsEnabled, runToolAgent } from "../agent";
import { appendLearnedRule } from "./learned-rules";
import { sendWhatsAppAgentText } from "./stevo";

const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const strList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export interface AutoHealResult {
  evaluated: boolean;
  report: EvaluatorAuditReport;
  /** Ferramentas que gravaram no CRM nesta revisão. Vazio = nada foi corrigido agora. */
  corrigiu: string[];
  /** Por que nada foi corrigido. */
  motivo?: string;
  /** false = o CRM foi corrigido, mas o atendimento não ficou marcado como corrigido no histórico. */
  marcado?: boolean;
  learnedRuleCreated?: string;
}

/**
 * Monta uma regra aprendida concisa a partir de um erro corrigido pela IA Avaliadora.
 */
function synthesizeLearnedRule(input: {
  question: string;
  previousErrorMarks: string[];
  healedActions: string[];
}): string {
  const actionsLabel = input.healedActions.map((a) => ACTION_LABEL[a] ?? a).join(" + ");
  const hasProximoPassoMark = input.previousErrorMarks.some((m) => m.includes("proximo_passo"));
  if (hasProximoPassoMark) {
    return `Quando o vendedor relatar contato com cliente e indicar retorno no texto, extraia a data e grave ${actionsLabel || "registrar_atividade com próximo passo"} na mesma rodada sem bloquear.`;
  }
  if (input.previousErrorMarks.includes("errou") || input.previousErrorMarks.includes("usuario_marcou_erro")) {
    return `Quando o vendedor corrigir um lançamento anterior ("${input.question.slice(0, 70)}"), revise os últimos turnos da sessão e aplique imediatamente ${actionsLabel || "a correção no cliente citado"}.`;
  }
  return `Para relatos do tipo "${input.question.slice(0, 70)}", execute diretamente ${actionsLabel || "a ferramenta correspondente"} usando o contexto recente da conversa.`;
}

/**
 * IA Avaliadora & Auto-Corretora:
 * 1. Avalia o turno/sessão separando Erro da IA vs Pedido Incompleto da Equipe.
 * 2. Se foi Erro da IA e os dados existem na conversa, executa a correção no CRM.
 *    Sem gravação confirmada por uma ferramenta, para aqui: não marca, não cria regra e não avisa ninguém.
 * 3. Gera Regra Aprendida automática para treinar o prompt da IA de Atendimento.
 * 4. Notifica no WhatsApp apenas quando o erro foi sentido pela equipe (ex.: vendedor reclamou 'errou' ou houve falha explícita).
 */
export async function evaluateAndAutoHealRun(input: {
  runId?: string;
  sessionId?: string;
  actor?: User;
  senderPhone?: string;
  question: string;
  reply: string;
  gravou: string[];
  marcas: string[];
  companyId?: string;
  companyName?: string;
  feltByTeam?: boolean;
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<AutoHealResult> {
  const orderQuality = evaluateSellerOrderQuality({
    question: input.question,
    hasCompanyId: Boolean(input.companyId),
    gravou: input.gravou,
    marcas: input.marcas,
    resposta: input.reply,
  });

  const baseRun: IaRunAudit = {
    id: input.runId ?? "eval-temp",
    at: new Date().toISOString(),
    status: "completed",
    caminho: "ferramentas",
    latencyMs: 0,
    tokens: 0,
    pergunta: input.question,
    resposta: input.reply,
    audio: false,
    companyId: input.companyId,
    companyName: input.companyName,
    gravou: input.gravou,
    marcas: input.marcas,
    steps: [],
    orderQuality,
  };

  const initialReport = analyzeRunWithEvaluator(baseRun, input.companyName);

  // Se já foi auto-corrigido ou se o problema foi apenas pedido vago do vendedor sem contexto anterior, apenas documenta
  if (initialReport.autoHealed || initialReport.rootCause === "pedido_incompleto_equipe" || initialReport.rootCause === "ok") {
    const motivo = initialReport.autoHealed
      ? "Este atendimento já tinha sido corrigido antes."
      : initialReport.rootCause === "ok"
        ? "Nenhuma falha da IA encontrada neste atendimento."
        : "Faltou informação no pedido do vendedor. Sem o complemento, não há o que corrigir.";
    return { evaluated: true, report: initialReport, corrigiu: [], motivo };
  }

  let healedActions: string[] = [];
  let healedText = "";
  let healedCompanyId = input.companyId;
  let motivo = "";

  // Tenta executar o agente corretor com contexto completo quando as tools estiverem ativas
  if (!agentToolsEnabled()) {
    motivo = "A gravação pela IA está desligada neste ambiente.";
  } else if (!input.actor) {
    motivo = "Não foi possível identificar o vendedor deste atendimento.";
  } else {
    try {
      const correctionPrompt = `REVISÃO AUTOMÁTICA DE AUDITORIA: O atendimento anterior falhou ou deixou pendência (${input.marcas.join(", ")}). Analise o histórico e o pedido do vendedor ("${input.question}") e execute agora as ferramentas necessárias no CRM para deixar o registro correto e completo.`;
      const res = await runToolAgent({
        actor: input.actor,
        question: correctionPrompt,
        history: input.history ?? [],
        consultar: async () => ({ texto: "" }),
      });
      if (!res) {
        motivo = "A IA não respondeu. Tente de novo em instantes.";
      } else if (res.gravou.length === 0) {
        motivo = res.texto ? `A IA revisou e não gravou nada. Resposta dela: "${res.texto.slice(0, 160)}"` : "A IA revisou e não gravou nada.";
      } else {
        healedActions = Array.from(new Set(res.gravou));
        healedText = res.texto;
        healedCompanyId = res.empresaId ?? healedCompanyId;
      }
    } catch (error) {
      console.warn("[ia-avaliadora] correção falhou", error instanceof Error ? error.message : error);
      motivo = "A correção falhou no meio do caminho. Confira o cliente no CRM antes de tentar de novo.";
    }
  }

  // Nada gravado = nada corrigido: o atendimento segue pendente para alguém olhar.
  if (healedActions.length === 0) {
    return { evaluated: true, report: initialReport, corrigiu: [], motivo };
  }

  const learnedRuleText = synthesizeLearnedRule({
    question: input.question,
    previousErrorMarks: input.marcas,
    healedActions,
  });

  const ruleSaved = await appendLearnedRule(
    {
      active: true,
      rule: learnedRuleText,
      originSellerName: input.actor?.short,
      beforeQuestion: input.question,
      beforeError: initialReport.iaErrorDetail || "Falha de gravação na 1ª tentativa da IA de Atendimento",
      afterResolution: healedText || `Corrigido com ${healedActions.map((a) => ACTION_LABEL[a] ?? a).join(", ")}`,
      autoGenerated: true,
    },
    input.actor?.id,
  ).catch((error) => {
    console.warn("[ia-avaliadora] regra aprendida não foi gravada", error instanceof Error ? error.message : error);
    return null;
  });

  // Regra A1: avisa no WhatsApp SOMENTE quando o erro foi sentido pela equipe (ex.: vendedor reclamou 'errou' ou resposta anterior foi falha visível)
  const shouldNotifyWhatsapp = Boolean(
    input.feltByTeam ||
      input.marcas.includes("errou") ||
      input.marcas.includes("usuario_marcou_erro") ||
      input.marcas.includes("modelo_caiu"),
  );

  let notifiedWhatsapp = false;
  if (shouldNotifyWhatsapp && input.senderPhone) {
    try {
      const actionsHuman = healedActions.map((a) => ACTION_LABEL[a] ?? a).join(", ");
      const msg = `✅ Revisão automática: identifiquei o ponto anterior e já ajustei no CRM (${actionsHuman}). O fluxo segue normal por aqui.`;
      await sendWhatsAppAgentText(input.senderPhone, msg);
      notifiedWhatsapp = true;
    } catch {
      // Se o envio WhatsApp não estiver configurado no ambiente atual, apenas documenta no painel
    }
  }

  const summaryLabel =
    healedText ||
    `Ação corrigida automaticamente pela IA Avaliadora (${healedActions.map((a) => ACTION_LABEL[a] ?? a).join(", ")})`;

  const newMarks = [
    ...input.marcas.filter((m) => !m.startsWith("auto_corrigido:") && !m.startsWith("regra_aprendida:")),
    `auto_corrigido:${summaryLabel.slice(0, 140)}`,
    ...healedActions.map((a) => `acao_corretora:${a}`),
    ...(notifiedWhatsapp ? ["auto_corrigido_avisado_whatsapp"] : []),
    ...(ruleSaved ? [`regra_aprendida:${learnedRuleText.slice(0, 180)}`] : []),
  ];

  // Persiste no ai_agent_runs se houver banco e runId válido
  let marcado = false;
  if (supabaseOn() && input.runId && /^[0-9a-f-]{36}$/i.test(input.runId)) {
    try {
      const db = getSupabaseAdmin();
      const rowRes = await db
        .from("ai_agent_runs")
        .select("id, output_summary")
        .eq("id", input.runId)
        .eq("organization_id", TAWPER_ORG_ID)
        .maybeSingle();
      if (!rowRes.error && rowRes.data) {
        const out = obj(rowRes.data.output_summary);
        const prevGravou = strList(out.gravou);
        const mergedGravou = Array.from(new Set([...prevGravou, ...healedActions]));
        const saved = await db
          .from("ai_agent_runs")
          .update({
            company_id: healedCompanyId && /^[0-9a-f-]{36}$/i.test(healedCompanyId) ? healedCompanyId : undefined,
            output_summary: {
              ...out,
              gravou: mergedGravou,
              marcas: Array.from(new Set(newMarks)),
            },
          })
          .eq("id", input.runId);
        marcado = !saved.error;
      }
    } catch {
      // Tratado abaixo: o CRM já foi corrigido, só faltou a marca no histórico
    }
    if (!marcado) console.warn("[ia-avaliadora] CRM corrigido, mas o atendimento não foi marcado", { runId: input.runId });
  }

  const finalRun: IaRunAudit = {
    ...baseRun,
    companyId: healedCompanyId,
    gravou: Array.from(new Set([...input.gravou, ...healedActions])),
    marcas: newMarks,
  };

  return {
    evaluated: true,
    report: analyzeRunWithEvaluator(finalRun, input.companyName),
    corrigiu: healedActions,
    marcado,
    learnedRuleCreated: ruleSaved ? learnedRuleText : undefined,
  };
}

/** Filtro dos atendimentos de um bloco da tela: sessão do WhatsApp ou, sem sessão, o perfil do vendedor. */
export function sessionRunsFilter(sessionId: string): { column: "session_id" | "actor_profile_id"; value: string } | null {
  const [, profile, id] = /^(profile[:-])?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(sessionId) ?? [];
  return id ? { column: profile ? "actor_profile_id" : "session_id", value: id } : null;
}

/**
 * Executa a IA Avaliadora sobre o último run com problema de uma sessão (chamado pelo painel ou automaticamente em background).
 */
export async function evaluateSessionById(sessionId: string): Promise<AutoHealResult | null> {
  if (!supabaseOn()) return null;
  // Sem filtro válido a busca pegaria o último atendimento de qualquer vendedor.
  const filter = sessionRunsFilter(sessionId);
  if (!filter) return null;

  const res = await getSupabaseAdmin()
    .from("ai_agent_runs")
    .select("id, session_id, actor_profile_id, company_id, input_summary, output_summary, created_at")
    .eq("organization_id", TAWPER_ORG_ID)
    .eq("agent_key", "whatsapp_agent")
    .eq(filter.column, filter.value)
    .order("created_at", { ascending: false })
    .limit(10);
  if (res.error) throw new Error(`consulta do atendimento falhou: ${res.error.message}`);
  if (!res.data || res.data.length === 0) return null;

  // Escolhe o run com marca de problema não auto-corrigido ou o mais recente
  const target =
    res.data.find((r) => {
      const out = obj(r.output_summary);
      const marcas = strList(out.marcas);
      return marcas.some((m) => isProblemMark(m)) && !marcas.some((m) => m.startsWith("auto_corrigido:"));
    }) ?? res.data[0];

  const input = obj(target.input_summary);
  const output = obj(target.output_summary);
  const question = String(input.pergunta ?? "");
  const reply = String(output.resposta ?? "");
  const gravou = strList(output.gravou);
  const marcas = strList(output.marcas);

  const snapshot = await loadCrmSnapshot().catch(() => null);
  const actor = snapshot?.users.find((u) => u.id === target.actor_profile_id);
  const company = snapshot?.companies.find((c) => c.id === target.company_id);

  return evaluateAndAutoHealRun({
    runId: target.id as string,
    sessionId: (target.session_id as string | null) ?? undefined,
    actor,
    senderPhone: actor?.phone,
    question,
    reply,
    gravou,
    marcas: marcas.length > 0 ? marcas : ["errou"],
    companyId: (target.company_id as string | null) ?? undefined,
    companyName: company?.nome,
    feltByTeam: marcas.includes("errou") || marcas.includes("usuario_marcou_erro"),
  });
}
