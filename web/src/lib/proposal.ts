/**
 * Fachada de compatibilidade do módulo de Propostas.
 * Implementação modular dividida em `web/src/lib/proposals/*` (SM-2026-12-23-002 / Trilha 4).
 */
export {
  buildInitialProposalInput,
  defaultSellerEmail,
  fleetTitle,
  pdfSafeText,
  proposalPhone,
  type ProposalBudgetMeta,
  type ProposalClientData,
  type ProposalDocumentInput,
  type ProposalEquipmentFleet,
  type ProposalPdfAssets,
  type ProposalSellerData,
  type ProposalTerms,
} from "./proposals/model";
export { buildProposalPdfBytes } from "./proposals/pdf-builder";
