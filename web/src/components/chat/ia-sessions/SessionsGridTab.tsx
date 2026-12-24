"use client";

import {
  AlertTriangle,
  Bot,
  Building2,
  ChevronRight,
  Clock,
  Sparkles,
} from "lucide-react";
import { Badge, Button, Card, Empty, Progress } from "@/components/ui/primitives";
import { InfoTip } from "@/components/ui/InfoTip";
import { fmtAgo } from "@/lib/dates";
import type { IaSessionBlock } from "@/lib/ia-sessions";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  STATUS_BADGE,
  SellerAvatar,
  SessionAlert,
  TOOL_LABELS,
  formatLatency,
  formatPct,
  formatPhone,
} from "./shared";

interface SessionsGridTabProps {
  totalSessions: number;
  filteredSessions: IaSessionBlock[];
  users: User[];
  busySessionId: string | null;
  onAutoEvaluate: (session: IaSessionBlock) => void;
  onSelectSession: (sessionId: string) => void;
}

export function SessionsGridTab({
  totalSessions,
  filteredSessions,
  users,
  busySessionId,
  onAutoEvaluate,
  onSelectSession,
}: SessionsGridTabProps) {
  return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
      {filteredSessions.length === 0 && (
        <Card className="lg:col-span-2">
          <Empty
            icon={<Bot size={20} />}
            title={totalSessions === 0 ? "Nenhum atendimento ainda" : "Nenhum atendimento neste filtro"}
            text={
              totalSessions === 0
                ? "As conversas da equipe com a IA aparecem aqui."
                : "Altere os filtros acima para visualizar os atendimentos da equipe."
            }
          />
        </Card>
      )}

      {filteredSessions.map((session) => {
        const statusMeta = STATUS_BADGE[session.intervention];
        const orderScore = session.sellerOrderScorePct;
        const autoHealedCount = session.autoHealedCount ?? 0;
        const companiesMentioned = session.companiesMentioned ?? [];
        const sellerUser = users.find((u) => u.id === session.sellerId);

        // Alerta curto e claro apenas quando há problema, pergunta pendente ou auto-correção
        const alertType =
          session.intervention === "intervencao"
            ? "erro_ia"
            : session.pendingOwner === "equipe"
              ? "aguardando_vendedor"
              : autoHealedCount > 0
                ? "auto_corrigido"
                : null;

        return (
          <Card
            key={session.id}
            className={cn(
              "flex flex-col justify-between p-4 transition hover:border-navy/35",
              session.intervention === "intervencao" && "border-brand/35",
            )}
          >
            <div className="space-y-3">
              {/* Linha 1: Vendedor + Telefone + Modelo + Status */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <SellerAvatar userId={sellerUser?.id} name={session.sellerName} size={38} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-ink">
                        {session.sellerName}
                      </span>
                      {session.modelLabel && <Badge tone="outline">{session.modelLabel}</Badge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                      <span>{formatPhone(session.phone)}</span>
                      <span>·</span>
                      <span>{fmtAgo(session.lastActivityAt)}</span>
                      <span>·</span>
                      <span>{session.messagesTotal} mensagens</span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  {autoHealedCount > 0 && (
                    <Badge tone="ai">Auto-corrigido ({autoHealedCount})</Badge>
                  )}
                </div>
              </div>

              {/* Alerta enxuto (só aparece quando teve problema, pendência do vendedor ou auto-correção) */}
              {alertType === "erro_ia" && (
                <SessionAlert tone="bg-brand-soft text-brand" icon={AlertTriangle} title="Alerta no atendimento:">
                  {session.evaluatorSummary?.iaErrorDetail ||
                    session.interventionReasons[0] ||
                    "Abra a conversa para ver o que aconteceu."}
                </SessionAlert>
              )}

              {alertType === "aguardando_vendedor" && (
                <SessionAlert tone="bg-warn-soft text-warn" icon={Clock} title={`Aguardando ${session.sellerShort}:`}>
                  {session.evaluatorSummary?.teamIssueDetail ||
                    session.interventionReasons[0] ||
                    "A última mensagem da IA ainda não teve resposta."}
                </SessionAlert>
              )}

              {alertType === "auto_corrigido" && (
                <SessionAlert tone="bg-ai-soft text-ai" icon={Sparkles} title="IA Avaliadora atuou:">
                  {session.evaluatorSummary?.autoHealSummary ||
                    "Um registro desta conversa foi corrigido no CRM."}
                </SessionAlert>
              )}

              {/* O que está sendo tratado neste atendimento (fonte clara e legível) */}
              <div className="rounded-[6px] border border-line bg-soft/45 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <span>O que estão tratando</span>
                  <span>{session.writesCount} gravado(s) no CRM</span>
                </div>
                <p className="mt-1 text-[13.5px] leading-snug font-medium text-ink">
                  {session.topicsSummary || session.lastQuestion || "Atendimento em andamento."}
                </p>
                {companiesMentioned.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {companiesMentioned.map((c) => (
                      <span
                        key={c.id ?? c.nome}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-white px-2 py-0.5 text-[11.5px] font-medium text-ink"
                      >
                        <Building2 size={12} className="text-navy-3" />
                        {c.nome}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Dados lado a lado: Desempenho da IA vs Qualidade do Pedido */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[6px] border border-line bg-white px-3 py-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1 font-medium text-muted">Desempenho da IA <InfoTip id="ia_acerto" /></span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatPct(session.iaScorePct)}
                    </span>
                  </div>
                  <Progress
                    value={session.iaScorePct ?? 0}
                    tone={
                      (session.iaScorePct ?? 0) >= 85
                        ? "green"
                        : (session.iaScorePct ?? 0) >= 65
                          ? "amber"
                          : "red"
                    }
                    className="mt-1.5"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                    <span>Resp. {formatLatency(session.avgLatencyMs)}</span>
                    <span className="inline-flex items-center gap-1">Fluidez {formatPct(session.fluencyScorePct)} <InfoTip id="ia_fluidez" /></span>
                  </div>
                </div>

                <div className="rounded-[6px] border border-line bg-white px-3 py-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1 font-medium text-muted">Qualidade do pedido <InfoTip id="ia_clareza" /></span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatPct(orderScore)}
                    </span>
                  </div>
                  <Progress
                    value={orderScore ?? 0}
                    tone={
                      (orderScore ?? 0) >= 80 ? "green" : (orderScore ?? 0) >= 60 ? "amber" : "red"
                    }
                    className="mt-1.5"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                    <span>
                      {session.audioCount} áudio(s) · {session.turnsPerClosure ?? "—"} turno/reg
                    </span>
                    <span>
                      {orderScore === undefined ? "Sem dados" : orderScore >= 80 ? "Completo" : "Faltou dado"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Rodapé do Bloco: clique abre a conversa completa e auditoria */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {session.lastGravou.slice(0, 3).map((g) => (
                  <Badge key={g} tone="green">
                    {TOOL_LABELS[g] ?? g}
                  </Badge>
                ))}
                {session.lastGravou.length === 0 && (
                  <span className="text-[12px] text-muted">
                    Clique para ler as {session.messages.length} mensagens da conversa
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {session.intervention === "intervencao" && (
                  <Button
                    variant="ai"
                    size="xs"
                    disabled={busySessionId === session.id}
                    onClick={() => onAutoEvaluate(session)}
                  >
                    <Sparkles size={13} />
                    {busySessionId === session.id ? "Corrigindo..." : "Auto-corrigir"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => onSelectSession(session.id)}
                >
                  Ver conversa ({session.messages.length})
                  <ChevronRight size={13} />
                </Button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
