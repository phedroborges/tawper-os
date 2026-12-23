import { formatRecordMark } from "../registros";
import { fold } from "../utils";
import type { EvaluatorAuditReport, IaRunAudit, OrderQualityEvaluation } from "./types";

const PROBLEM_MARKS = new Set([
  "errou",
  "usuario_marcou_erro",
  "modelo_caiu",
  "comprovante_inventado",
  "limite_passos",
]);

export function isProblemMark(mark: string): boolean {
  return PROBLEM_MARKS.has(mark) || mark.startsWith("excecao:") || mark.startsWith("recusado:");
}

export function isDisconnectionMark(mark: string): boolean {
  return (
    mark === "modelo_caiu" ||
    mark.startsWith("excecao:") ||
    mark.includes("timeout") ||
    mark.includes("429")
  );
}

/**
 * Avalia a qualidade do pedido enviado pelo vendedor no WhatsApp.
 * Não adianta culpar a IA quando o vendedor manda um relato vago sem cliente, sem resultado ou sem próximo passo.
 */
export function evaluateSellerOrderQuality(input: {
  question: string;
  hasCompanyId?: boolean;
  gravou?: string[];
  marcas?: string[];
  resposta?: string;
}): OrderQualityEvaluation {
  const q = (input.question ?? "").trim();
  const lower = fold(q);
  const gravou = input.gravou ?? [];
  const marcas = input.marcas ?? [];
  const respLower = fold(input.resposta);

  // Comandos curtos de controle ("confirmar", "ok", "errou", "desfazer") ou simples consulta de agenda
  const isControlCmd = /^(confirmar|confirmo|cancelar|desfazer|errou|ta errado|esta errado|ok|obrigado|valeu|bom dia|boa tarde)$/i.test(
    lower.replace(/[^a-z0-9 ]/g, "").trim(),
  );
  if (isControlCmd) {
    return {
      score: 100,
      grade: "completo",
      hasClient: true,
      hasOutcome: true,
      hasNextStep: true,
      missing: [],
      feedback: "Comando de confirmação/controle direto.",
    };
  }

  const isConsultOnly =
    gravou.includes("consultar_crm") ||
    (gravou.length === 0 && /\b(quais|quantos|agenda|minhas tarefas|meus clientes|quem|onde|como esta)\b/.test(lower));
  if (isConsultOnly && !marcas.some((m) => m.startsWith("recusado:"))) {
    return {
      score: 95,
      grade: "completo",
      hasClient: true,
      hasOutcome: true,
      hasNextStep: true,
      missing: [],
      feedback: "Consulta objetiva ao CRM.",
    };
  }

  const hasClientRefusal = marcas.some(
    (m) => m.includes("cliente_nao_identificado") || m.includes("cliente_ambiguo") || m.includes("sem_cliente"),
  );
  const iaAskedClient =
    /\b(qual cliente|qual empresa|qual e a usina|qual usina|de qual empresa|de qual cliente)\b/.test(respLower);

  const hasClient =
    !hasClientRefusal &&
    !iaAskedClient &&
    (Boolean(input.hasCompanyId) ||
      gravou.length > 0 ||
      /\b(usina|agro|destilaria|fazenda|grupo|cooperativa|ltda|s\/a)\b/.test(lower) ||
      q
        .split(/\s+/)
        .slice(1)
        .some((w) => w.length > 3 && /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(w)));

  const hasOutcome =
    gravou.length > 0 ||
    q.length >= 28 ||
    /\b(visitei|liguei|falei|reuniao|enviei|mandei|apresentei|homolog|orcam|cotac|fechou|perdeu|atendeu|conversamos)\b/.test(
      lower,
    );

  const hasNextStepRefusal = marcas.some(
    (m) => m.includes("proximo_passo") || m.includes("data") || m.includes("prazo"),
  );
  const iaAskedMissingInfo =
    /\b(qual cliente|qual empresa|qual o proximo passo|quando devemos|qual a data|qual o valor|qual o motivo)\b/.test(
      respLower,
    );

  const hasNextStep =
    !hasNextStepRefusal &&
    (gravou.includes("criar_tarefa") ||
      gravou.includes("reagendar_tarefa") ||
      gravou.includes("ganhar_negocio") ||
      gravou.includes("perder_negocio") ||
      /\b(amanha|segunda|terca|quarta|quinta|sexta|semana que vem|dia \d{1,2}|proximo passo|retornar|ligar dia|agendei|retorno)\b/.test(
        lower,
      ) ||
      (gravou.includes("registrar_atividade") && !iaAskedMissingInfo));

  const refusalMarks = marcas.filter((m) => m.startsWith("recusado:"));
  const missing: string[] = [];
  if (!hasClient) missing.push("Não informou o nome do cliente/usina");
  if (!hasOutcome) missing.push("Relato muito curto sem detalhar o que foi tratado");
  if (!hasNextStep) missing.push("Não informou o próximo passo ou data de retorno");
  if (refusalMarks.length > 0 && missing.length === 0) {
    missing.push(refusalMarks.map(formatRecordMark).join(", "));
  }

  let score = 100;
  if (!hasClient) score -= 45;
  if (!hasOutcome) score -= 30;
  if (!hasNextStep) score -= 25;
  if (refusalMarks.length > 0 && score > 65) score = 60;
  if (iaAskedMissingInfo && score > 75) score = 70;
  score = Math.max(15, Math.min(100, score));

  const grade: "completo" | "parcial" | "vago" =
    score >= 85 ? "completo" : score >= 55 ? "parcial" : "vago";

  const feedback =
    missing.length === 0
      ? "Pedido completo: informou cliente, desfecho e próximo passo."
      : `Pedido ${grade}: ${missing.join("; ")}.`;

  return {
    score,
    grade,
    hasClient,
    hasOutcome,
    hasNextStep,
    missing,
    feedback,
  };
}

export const orderQualityOf = (run: IaRunAudit) =>
  evaluateSellerOrderQuality({
    question: run.pergunta,
    hasCompanyId: Boolean(run.companyId),
    gravou: run.gravou,
    marcas: run.marcas,
    resposta: run.resposta,
  });

export const wasAutoHealed = (run: IaRunAudit) =>
  run.marcas.some((m) => m.startsWith("auto_corrigido:")) || Boolean(run.evaluator?.autoHealed);

const NOT_HEALED = { autoHealed: false, autoHealActions: [] as string[], autoHealNotifiedWhatsapp: false };

/**
 * Analisa uma execução (run) sob a ótica da IA Avaliadora:
 * separa se a falha foi da IA de Atendimento ou se foi pedido incompleto da equipe,
 * e lê as marcas de auto-correção (`auto_corrigido:...`) e regra aprendida (`regra_aprendida:...`).
 */
export function analyzeRunWithEvaluator(
  run: IaRunAudit,
  companyName?: string,
): EvaluatorAuditReport {
  const order = run.orderQuality ?? orderQualityOf(run);

  const autoHealMark = run.marcas.find((m) => m.startsWith("auto_corrigido:"));
  const autoHealNotified = run.marcas.includes("auto_corrigido_avisado_whatsapp");
  const learnedMark = run.marcas.find((m) => m.startsWith("regra_aprendida:"));
  const autoHealActions = run.marcas
    .filter((m) => m.startsWith("acao_corretora:"))
    .map((m) => m.slice("acao_corretora:".length));

  const autoHealed = Boolean(autoHealMark) || autoHealActions.length > 0;
  const autoHealSummary = autoHealMark ? autoHealMark.slice("auto_corrigido:".length) : undefined;
  const learnedRuleText = learnedMark ? learnedMark.slice("regra_aprendida:".length) : undefined;

  const hasDisconnect =
    run.marcas.some((m) => isDisconnectionMark(m)) ||
    (run.status === "failed" && Boolean(run.errorMessage));

  const userFlaggedError =
    run.marcas.includes("errou") ||
    run.marcas.includes("usuario_marcou_erro") ||
    /^(voce )?(errou|errado|ta errado|esta errado)/i.test(run.pergunta.trim());

  const toolRefused = run.marcas.filter((m) => m.startsWith("recusado:"));
  const hadProblem =
    userFlaggedError ||
    hasDisconnect ||
    run.marcas.includes("comprovante_inventado") ||
    run.marcas.includes("limite_passos") ||
    toolRefused.length > 0;

  if (autoHealed) {
    return {
      rootCause: "erro_ia",
      rootCauseLabel: "Erro da IA corrigido automaticamente pela IA Avaliadora",
      iaErrorDetail: userFlaggedError
        ? "O vendedor sinalizou erro na resposta anterior; a IA Avaliadora reprocessou o contexto e gravou a ação correta."
        : "A IA de Atendimento deixou o registro incompleto na 1ª tentativa; a IA Avaliadora completou a gravação no CRM.",
      autoHealed: true,
      autoHealActions: autoHealActions.length > 0 ? autoHealActions : run.gravou,
      autoHealSummary:
        autoHealSummary || `Registro corrigido automaticamente${companyName ? ` em ${companyName}` : ""}.`,
      autoHealNotifiedWhatsapp: autoHealNotified,
      learnedRuleText,
    };
  }

  if (hasDisconnect) {
    return {
      rootCause: "queda_conexao",
      rootCauseLabel: "Instabilidade técnica / Queda de resposta do modelo",
      iaErrorDetail: run.errorMessage || "O modelo demorou ou caiu durante o processamento deste turno.",
      ...NOT_HEALED,
    };
  }

  // Se recusou porque faltou dado obrigatório que o vendedor não informou (ex.: cliente não identificado, valor da venda, próximo passo)
  if (toolRefused.length > 0 && !userFlaggedError) {
    return {
      rootCause: "pedido_incompleto_equipe",
      rootCauseLabel: "Pedido incompleto do vendedor (aguardando complemento)",
      teamIssueDetail:
        order.missing.length > 0
          ? `O vendedor enviou o relato sem informar: ${order.missing.join(", ")}. A IA perguntou para concluir.`
          : `Faltou dado obrigatório no relato (${toolRefused.map(formatRecordMark).join(", ")}).`,
      ...NOT_HEALED,
    };
  }

  if (hadProblem) {
    return {
      rootCause: "erro_ia",
      rootCauseLabel: "Falha da IA de Atendimento",
      iaErrorDetail:
        run.marcas
          .filter((m) => isProblemMark(m))
          .map(formatRecordMark)
          .join(" · ") || "A IA não concluiu a gravação esperada para o pedido do vendedor.",
      ...NOT_HEALED,
      learnedRuleText,
    };
  }

  if (order.grade === "vago" && run.gravou.length === 0) {
    return {
      rootCause: "pedido_incompleto_equipe",
      rootCauseLabel: "Aguardando complemento do vendedor",
      teamIssueDetail: order.feedback,
      ...NOT_HEALED,
    };
  }

  return {
    rootCause: "ok",
    rootCauseLabel: "Atendimento fluindo normalmente",
    ...NOT_HEALED,
  };
}
