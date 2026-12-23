// Central de Atendimento IA (WhatsApp da equipe): fachada compatível modularizada em ./ia-sessions-modules/* (SM-2026-12-23-006).

export {
  DEFAULT_LEARNED_RULES,
  type AllowlistMember,
  type ConversationClosureState,
  type EvaluatorAuditReport,
  type ExternalCallerBlock,
  type IaMessageItem,
  type IaRunAudit,
  type IaRunStepAudit,
  type IaSessionBlock,
  type IaSessionsSummary,
  type InterventionLevel,
  type LearnedRule,
  type OrderQualityEvaluation,
  type OrderQualityExample,
  type PendingOwner,
  type RootCauseKind,
} from "./ia-sessions-modules/types";

export {
  analyzeRunWithEvaluator,
  evaluateSellerOrderQuality,
  isDisconnectionMark,
  isProblemMark,
} from "./ia-sessions-modules/evaluation";

export { classifySessionIntervention, summarizeIaSessions } from "./ia-sessions-modules/summary";

export { buildDemoExternalCallers, buildDemoIaSessions } from "./ia-sessions-modules/demo";
