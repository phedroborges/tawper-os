"use client";

import {
  Bot,
  Building2,
  CheckCircle2,
  MessagesSquare,
  Mic,
  Sparkles,
} from "lucide-react";
import { WhatsAppText } from "@/components/chat/WhatsAppText";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/dates";
import type { IaSessionBlock } from "@/lib/ia-sessions";
import { cn } from "@/lib/utils";
import { showMediaText } from "@/server/ai/whatsapp/photo";
import { STATUS_BADGE, TOOL_LABELS, formatClock, formatLatency, formatPhone } from "./shared";

interface SessionAuditModalProps {
  session: IaSessionBlock;
  busy: boolean;
  onClose: () => void;
  onOpenRaw: (phone: string) => void;
  onAutoEvaluate: (session: IaSessionBlock) => void;
  onResolveIntervention: (session: IaSessionBlock) => void;
}

export function SessionAuditModal({
  session,
  busy,
  onClose,
  onOpenRaw,
  onAutoEvaluate,
  onResolveIntervention,
}: SessionAuditModalProps) {
  return (
    <Modal
      size="xl"
      onClose={onClose}
      title={`Conversa e Auditoria — ${session.sellerName}`}
      kicker={`${formatPhone(session.phone)} · ${
        session.modelLabel ? `Modelo ${session.modelLabel}` : "Modelo não informado"
      } · ${session.messages.length} mensagens`}
      icon={<Bot size={18} />}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] text-muted">
            {session.topicsSummary}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenRaw(session.phone)}>
              <MessagesSquare size={14} /> Abrir conversa bruta
            </Button>
            <Button
              variant="ai"
              size="sm"
              disabled={busy}
              onClick={() => onAutoEvaluate(session)}
            >
              <Sparkles size={14} />
              {busy
                ? "Auditando e corrigindo..."
                : "Auto-corrigir com IA Avaliadora"}
            </Button>
            {session.intervention === "intervencao" && (
              <Button
                variant="success"
                size="sm"
                disabled={busy}
                onClick={() => onResolveIntervention(session)}
              >
                <CheckCircle2 size={14} /> Marcar como revisado
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Coluna Esquerda (7 cols): Conversa Completa no WhatsApp */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-ink">
              Conversa no WhatsApp ({session.messages.length} mensagens)
            </h3>
            <Badge tone={STATUS_BADGE[session.intervention].tone}>
              {STATUS_BADGE[session.intervention].label}
            </Badge>
          </div>

          <div className="max-h-[540px] space-y-2.5 overflow-y-auto rounded-[8px] border border-line bg-soft/50 p-4">
            {session.messages.map((m) => {
              const isInbound = m.direction === "in";
              return (
                <div
                  key={m.id}
                  className={cn(
                    "flex flex-col",
                    isInbound ? "items-start" : "items-end",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-[8px] border px-3.5 py-2.5 text-[13px] leading-relaxed",
                      isInbound
                        ? "border-line bg-white text-ink"
                        : m.fromEvaluator
                          ? "border-ok/30 bg-ok-soft text-ink"
                          : "border-ai/25 bg-ai-soft text-ink",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-medium text-muted">
                      <span className="inline-flex items-center gap-1">
                        {isInbound ? (
                          <>
                            <strong className="text-ink">
                              {session.sellerShort}
                            </strong>
                            {m.audio && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-navy-3">
                                <Mic size={10} /> Áudio
                              </span>
                            )}
                          </>
                        ) : m.fromEvaluator ? (
                          <strong className="text-ok">
                            IA Avaliadora (Auto-correção)
                          </strong>
                        ) : (
                          <strong className="text-ai">Agente IA Tawper</strong>
                        )}
                      </span>
                      <span>{formatClock(m.at)}</span>
                    </div>

                    <WhatsAppText text={showMediaText(m.body)} className="block text-ink" />

                    {m.gravou && m.gravou.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-line/60 pt-1.5">
                        {m.gravou.map((g) => (
                          <Badge key={g} tone="green">
                            {TOOL_LABELS[g] ?? g}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Coluna Direita (5 cols): Parecer da IA Avaliadora + Turnos & Ferramentas */}
        <div className="space-y-3 lg:col-span-5">
          <h3 className="text-[13.5px] font-semibold text-ink">
            Auditoria dos Turnos e Ferramentas ({session.runs.length})
          </h3>

          <div className="max-h-[540px] space-y-3 overflow-y-auto pr-1">
            {session.runs.map((run, idx) => {
              const isIncompleteTeamOrder =
                run.evaluator?.rootCause === "pedido_incompleto_equipe";
              const isIaError =
                run.evaluator?.rootCause === "erro_ia" && !run.evaluator?.autoHealed;

              return (
                <div
                  key={run.id}
                  className="space-y-2.5 rounded-[8px] border border-line bg-white p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Badge tone="navy">
                        Turno #{session.runs.length - idx}
                      </Badge>
                      <span className="text-[11.5px] text-muted">
                        {fmtDateTime(run.at)} · {formatLatency(run.latencyMs)}
                      </span>
                    </div>

                    {run.evaluator?.autoHealed ? (
                      <Badge tone="ai">Auto-corrigido</Badge>
                    ) : isIncompleteTeamOrder ? (
                      <Badge tone="amber">Pedido incompleto do vendedor</Badge>
                    ) : isIaError ? (
                      <Badge tone="red">Falha da IA</Badge>
                    ) : (
                      <Badge tone="green">Concluído</Badge>
                    )}
                  </div>

                  {run.companyName && (
                    <div className="flex items-center gap-1.5 text-[12px] font-medium text-navy-3">
                      <Building2 size={13} />
                      <span>Cliente: {run.companyName}</span>
                    </div>
                  )}

                  {run.orderQuality && (
                    <div className="rounded-[6px] bg-soft/60 px-2.5 py-1.5 text-[12px] text-ink">
                      <div className="flex items-center justify-between">
                        <span className="text-muted">Qualidade do pedido:</span>
                        <span className="font-semibold">
                          {run.orderQuality.score}% ({run.orderQuality.grade})
                        </span>
                      </div>
                      {run.orderQuality.missing.length > 0 && (
                        <p className="mt-0.5 text-[11.5px] text-warn">
                          Faltou: {run.orderQuality.missing.join(", ")}
                        </p>
                      )}
                    </div>
                  )}

                  {run.steps.length > 0 && (
                    <div className="space-y-1.5 border-t border-line pt-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Ferramentas executadas
                      </div>
                      {run.steps.map((step) => (
                        <div
                          key={`${run.id}-${step.stepNumber}`}
                          className="rounded-[6px] border border-line bg-soft/35 px-2.5 py-1.5 text-[12px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ink">
                              {step.toolName
                                ? TOOL_LABELS[step.toolName] ?? step.toolName
                                : step.kind === "model"
                                  ? "Análise do modelo"
                                  : step.kind}
                            </span>
                            <span className="text-[11px] text-ok">
                              {formatLatency(step.durationMs)}
                            </span>
                          </div>
                          {step.requestSummary && (
                            <p className="mt-0.5 text-[11.5px] text-muted">
                              Envio: {step.requestSummary}
                            </p>
                          )}
                          {step.responseSummary && (
                            <p className="text-[11.5px] text-ink/80">
                              Retorno: {step.responseSummary}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
